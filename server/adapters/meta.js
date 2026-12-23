/**
 * Meta Graph API adapters for:
 *  - WhatsApp Business Cloud API
 *  - Instagram Business/Creator Graph API (2-step container publish)
 *  - Facebook Page Graph API
 */
const apiVersion = () => process.env.META_API_VERSION || 'v21.0';

export const whatsappAdapter = {
  id: 'whatsapp',
  name: 'WhatsApp Cloud API',

  isConfigured() {
    return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  },

  async sendReply({ to, text }) {
    if (!this.isConfigured() || !to) {
      return { ok: true, mode: 'demo', messageId: `wa_demo_${Date.now()}` };
    }
    const url = `https://graph.facebook.com/${apiVersion()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `WhatsApp Cloud API error (${res.status})`);
    return { ok: true, mode: 'live', messageId: data.messages?.[0]?.id };
  },

  async publishPost({ caption }) {
    return { ok: true, mode: this.isConfigured() ? 'live_queued_template' : 'demo', note: 'Broadcasts require approved WhatsApp message templates outside the 24-hour customer service window.', caption };
  },
};

export const instagramAdapter = {
  id: 'instagram',
  name: 'Instagram Graph API',

  isConfigured() {
    return Boolean(process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_IG_USER_ID);
  },

  async sendReply({ commentId, recipientId, text }) {
    if (!this.isConfigured()) {
      return { ok: true, mode: 'demo', messageId: `ig_demo_${Date.now()}` };
    }
    const token = process.env.INSTAGRAM_ACCESS_TOKEN;
    if (commentId) {
      const url = `https://graph.facebook.com/${apiVersion()}/${commentId}/replies`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || `Instagram comment reply failed (${res.status})`);
      return { ok: true, mode: 'live', messageId: data.id };
    }
    const url = `https://graph.facebook.com/${apiVersion()}/${process.env.INSTAGRAM_IG_USER_ID}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Instagram DM failed (${res.status})`);
    return { ok: true, mode: 'live', messageId: data.message_id };
  },

  async publishPost({ caption, mediaUrl }) {
    if (!this.isConfigured()) {
      return { ok: true, mode: 'demo', postId: `ig_post_demo_${Date.now()}` };
    }
    // Official 2-step Instagram Graph API container publishing flow
    const igUserId = process.env.INSTAGRAM_IG_USER_ID;
    const token = process.env.INSTAGRAM_ACCESS_TOKEN;
    const createRes = await fetch(`https://graph.facebook.com/${apiVersion()}/${igUserId}/media`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ image_url: mediaUrl, caption }),
    });
    const container = await createRes.json();
    if (!createRes.ok) throw new Error(container.error?.message || 'IG container creation failed');

    const publishRes = await fetch(`https://graph.facebook.com/${apiVersion()}/${igUserId}/media_publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ creation_id: container.id }),
    });
    const published = await publishRes.json();
    if (!publishRes.ok) throw new Error(published.error?.message || 'IG publish failed');
    return { ok: true, mode: 'live', postId: published.id };
  },

  async hideComment({ commentId }) {
    if (!this.isConfigured() || !commentId) {
      return { ok: true, mode: 'demo', hidden: true };
    }
    const res = await fetch(`https://graph.facebook.com/${apiVersion()}/${commentId}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.INSTAGRAM_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ hide: true }),
    });
    return { ok: res.ok, mode: 'live', hidden: res.ok };
  },
};

export const facebookAdapter = {
  id: 'facebook',
  name: 'Facebook Page Graph API',

  isConfigured() {
    return Boolean(process.env.FACEBOOK_PAGE_ACCESS_TOKEN && process.env.FACEBOOK_PAGE_ID);
  },

  async sendReply({ commentId, text }) {
    if (!this.isConfigured() || !commentId) {
      return { ok: true, mode: 'demo', messageId: `fb_demo_${Date.now()}` };
    }
    const res = await fetch(`https://graph.facebook.com/${apiVersion()}/${commentId}/comments`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.FACEBOOK_PAGE_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Facebook reply failed (${res.status})`);
    return { ok: true, mode: 'live', messageId: data.id };
  },

  async publishPost({ caption }) {
    if (!this.isConfigured()) {
      return { ok: true, mode: 'demo', postId: `fb_post_demo_${Date.now()}` };
    }
    const res = await fetch(`https://graph.facebook.com/${apiVersion()}/${process.env.FACEBOOK_PAGE_ID}/feed`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.FACEBOOK_PAGE_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ message: caption }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Facebook publish failed (${res.status})`);
    return { ok: true, mode: 'live', postId: data.id };
  },

  async hideComment({ commentId }) {
    if (!this.isConfigured() || !commentId) {
      return { ok: true, mode: 'demo', hidden: true };
    }
    const res = await fetch(`https://graph.facebook.com/${apiVersion()}/${commentId}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.FACEBOOK_PAGE_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ is_hidden: true }),
    });
    return { ok: res.ok, mode: 'live', hidden: res.ok };
  },
};
