/**
 * Relay APK Standalone Engine & Native Android Bridge.
 *
 * When running inside the Android APK (`file:///android_asset/web/`):
 *  - Persists all state locally on the phone via localStorage (works 100% offline!).
 *  - Intercepts `/api/*` fetch() calls and EventSource so the exact verified Relay UI
 *    works identically without requiring a running PC or cloud backend.
 *  - Bridges device permission requests directly to real Android OS dialogs via
 *    window.RelayNative (Microphone, Camera, Notifications, Location).
 *  - Also supports connecting to any live remote Relay server URL anytime!
 */
(function () {
  const STORE_KEY = 'relay_apk_state_v1';
  const uid = (p = 'id') => `${p}_${Math.random().toString(16).slice(2, 10)}`;
  const nowIso = (min = 0) => new Date(Date.now() + min * 60000).toISOString();

  function createSeedState() {
    return {
      agent: {
        enabled: true,
        mode: 'autopilot',
        pausedAt: null,
        pausedReason: null,
        pausedSource: null,
        resumedAt: nowIso(-180),
        quietHours: { enabled: true, start: '23:00', end: '07:00', timezone: 'Asia/Kolkata' },
        dailyDigestTime: '09:00',
        maxActionsPerHour: 40,
        minConfidence: 0.78,
        actionsThisHour: 11,
        totalAutoActions: 248,
        haltedQueueCount: 0,
        brandVoice: 'Warm, concise, helpful, and direct.',
        lastHeartbeatAt: nowIso(),
      },
      settings: { aiProvider: 'local', demoMode: true, ownerName: 'Alex', digestChannels: ['telegram', 'web'] },
      adapters: {
        whatsapp: { id: 'whatsapp', configured: false, mode: 'local' },
        instagram: { id: 'instagram', configured: false, mode: 'local' },
        facebook: { id: 'facebook', configured: false, mode: 'local' },
        youtube: { id: 'youtube', configured: false, mode: 'local' },
        ytmusic: { id: 'ytmusic', configured: false, mode: 'local' },
        telegram: { id: 'telegram', configured: false, mode: 'local' },
      },
      env: { platforms: {} },
      platforms: [
        { id: 'whatsapp', name: 'WhatsApp Business', shortName: 'WhatsApp', handle: '+91 ··· 4821', status: 'demo', apiType: 'Meta Cloud API', caveat: 'Official API requires a WhatsApp Business number (1,000 free service replies/month, then per-message utility rate).', metrics: { followers: 1840, engagementRate: 68.4, unread: 2, sentToday: 14 } },
        { id: 'instagram', name: 'Instagram Creator', shortName: 'Instagram', handle: '@relay.studio', status: 'demo', apiType: 'Instagram Graph API', caveat: 'Requires Business or Creator account linked to a Meta App with approved permissions.', metrics: { followers: 14200, engagementRate: 5.8, unread: 2, sentToday: 6 } },
        { id: 'facebook', name: 'Facebook Page', shortName: 'Facebook', handle: 'Relay Studio Page', status: 'demo', apiType: 'Meta Graph API', caveat: 'Works with Facebook Pages only — personal profiles do not have an official automation API.', metrics: { followers: 6390, engagementRate: 3.9, unread: 1, sentToday: 4 } },
        { id: 'youtube', name: 'YouTube', shortName: 'YouTube', handle: 'Relay Studio', status: 'demo', apiType: 'YouTube Data API v3', caveat: 'Uses Google Cloud OAuth 2.0. Standard quota is 10,000 units/day.', metrics: { followers: 9850, engagementRate: 7.2, unread: 1, sentToday: 5 } },
        { id: 'ytmusic', name: 'YouTube Music', shortName: 'YT Music', handle: 'Relay Playlists', status: 'demo', apiType: 'YouTube Data API v3 + optional ytmusicapi', caveat: 'No official standalone YouTube Music API exists. Playlists sync via YouTube Data API v3.', metrics: { followers: 420, engagementRate: 11.4, unread: 0, sentToday: 2 } },
        { id: 'telegram', name: 'Telegram Bot', shortName: 'Telegram', handle: '@RelayControlBot', status: 'demo', apiType: 'Telegram Bot API', caveat: 'Fastest platform to connect live — create a bot via @BotFather and paste the token.', metrics: { followers: 3120, engagementRate: 24.6, unread: 1, sentToday: 9 } },
      ],
      inbox: [
        { id: 'msg_101', platform: 'whatsapp', type: 'dm', sender: 'Priya Nair', handle: '+91 ··· 9042', text: 'Hi! Are you hosting the live creator Q&A this Saturday? What time does it start in IST?', receivedAt: nowIso(-8), read: false, status: 'pending_approval', sentiment: 'positive', intent: 'schedule_inquiry', confidence: 0.91, suggestedReply: 'Hey Priya! Yes — we go live this Saturday at 7:30 PM IST on YouTube and Telegram. I can drop you a reminder link 15 minutes before we start.', replySent: null },
        { id: 'msg_102', platform: 'instagram', type: 'comment', sender: 'arjun.frames', handle: '@arjun.frames', postTitle: 'Morning desk setup reel', text: 'Love the mic setup! Which arm and headphones are those?', receivedAt: nowIso(-21), read: false, status: 'auto_replied', sentiment: 'positive', intent: 'gear_question', confidence: 0.94, suggestedReply: 'Thanks Arjun! It’s a dynamic broadcast mic with a low-profile desk stand and closed-back studio headphones.', replySent: 'Thanks Arjun! It’s a dynamic broadcast mic with a low-profile desk stand and closed-back studio headphones.', repliedAt: nowIso(-20) },
        { id: 'msg_103', platform: 'instagram', type: 'dm', sender: 'Meera Kapoor', handle: '@meerakapoor.co', text: 'Would love to collaborate on a short music curation series next month. Who handles sponsorships?', receivedAt: nowIso(-44), read: false, status: 'pending_approval', sentiment: 'positive', intent: 'collaboration', confidence: 0.84, suggestedReply: 'Hi Meera! Appreciate you reaching out — could you share a rough timeline and format? I’ll review personally and reply tomorrow.', replySent: null },
        { id: 'msg_104', platform: 'youtube', type: 'comment', sender: 'Devon Miles', handle: '@devonmiles', postTitle: 'Late-Night Focus Beats Vol. 4', text: 'Can you add track #3 to your YouTube Music focus playlist too?', receivedAt: nowIso(-65), read: false, status: 'auto_replied', sentiment: 'positive', intent: 'playlist_request', confidence: 0.89, suggestedReply: 'Queued track #3 for Evening Focus on YouTube Music!', replySent: 'Queued track #3 for Evening Focus on YouTube Music!', repliedAt: nowIso(-64) },
        { id: 'msg_105', platform: 'facebook', type: 'comment', sender: 'Rohan Sharma', handle: 'Rohan Sharma', postTitle: 'Weekend livestream announcement', text: 'FREE crypto signals click here bit.ly/scam-link', receivedAt: nowIso(-92), read: true, status: 'moderated', sentiment: 'negative', intent: 'spam', confidence: 0.99, moderationAction: 'Auto-hidden spam comment' },
      ],
      posts: [
        { id: 'post_201', title: 'Sunday Morning Creator Desk Routine', caption: 'Quiet mornings make the best work. Testing a leaner audio chain today — one mic, zero clutter, and two hours of uninterrupted recording.', mediaUrl: 'assets/creator-desk.jpg', mediaType: 'image', platforms: ['instagram', 'facebook', 'telegram', 'whatsapp'], status: 'scheduled', scheduledFor: nowIso(180), createdAt: nowIso(-240), variants: { instagram: 'Quiet mornings make the best work. One mic, zero clutter, deep focus. #CreatorSetup', facebook: 'Today we stripped the desk back to essentials — one dynamic mic, studio headphones, and warm espresso.', telegram: '🎙 Studio note: Full gear list & signal chain drops tonight.', whatsapp: 'Quick peek at this morning’s recording setup before Saturday’s 7:30 PM IST Q&A!' } },
        { id: 'post_202', title: 'Evening Focus Vol. 5 — Rain & Rhodes', caption: 'New 45-minute instrumental session is live on YouTube and synced to YouTube Music.', mediaUrl: 'assets/playlist-focus.jpg', mediaType: 'image', platforms: ['youtube', 'ytmusic', 'instagram', 'telegram'], status: 'published', scheduledFor: nowIso(-720), publishedAt: nowIso(-718), createdAt: nowIso(-900), variants: { youtube: 'Evening Focus Vol. 5 — Rain & Rhodes (45-Min Mix)', ytmusic: 'Synced 12 tracks to Evening Focus playlist.', instagram: 'Rain on the window, Rhodes keys, 45 min of focus.', telegram: '🎧 New mix live: Evening Focus Vol. 5.' } },
      ],
      rules: [
        { id: 'rule_wa_faq', name: 'WhatsApp FAQ Auto-Responder', enabled: true, platforms: ['whatsapp'], eventType: 'dm', keywords: ['time', 'when', 'link', 'playlist', 'schedule', 'ist', 'live'], action: 'auto_reply', replyTemplate: 'Auto-draft contextual answer with IST timings & links.', minConfidence: 0.82, maxPerHour: 15, hitsToday: 9 },
        { id: 'rule_ig_comments', name: 'Instagram Gear Replies', enabled: true, platforms: ['instagram'], eventType: 'comment', keywords: ['mic', 'gear', 'setup', 'headphones', 'camera'], action: 'auto_reply', replyTemplate: 'Thank commenter and share concise gear list.', minConfidence: 0.85, maxPerHour: 12, hitsToday: 6 },
        { id: 'rule_spam_shield', name: 'Spam & Scam Shield', enabled: true, platforms: ['instagram', 'facebook', 'youtube'], eventType: 'comment', keywords: ['crypto', 'bit.ly', 'free money', 'scam'], action: 'moderate_hide', replyTemplate: 'Hide spam comment silently and log audit entry.', minConfidence: 0.75, maxPerHour: 50, hitsToday: 4 },
        { id: 'rule_yt_playlist', name: 'YouTube Music Request Queue', enabled: true, platforms: ['youtube', 'telegram'], eventType: 'comment', keywords: ['playlist', 'add track', 'yt music', 'song'], action: 'auto_reply', replyTemplate: 'Queue matching track into Evening Focus playlist.', minConfidence: 0.8, maxPerHour: 10, hitsToday: 3 },
        { id: 'rule_collab_hold', name: 'Hold Sponsorship Deals', enabled: true, platforms: ['instagram', 'facebook', 'whatsapp', 'telegram'], eventType: 'dm', keywords: ['sponsor', 'collab', 'brand deal', 'budget', 'paid'], action: 'draft_for_approval', replyTemplate: 'Never auto-commit pricing. Hold for owner approval.', minConfidence: 0.7, maxPerHour: 10, hitsToday: 1 },
      ],
      playlists: [
        { id: 'pl_focus', title: 'Evening Focus · Rain & Rhodes', description: 'Warm lo-fi beats and rain textures synced across YouTube & YT Music.', coverUrl: 'assets/playlist-focus.jpg', visibility: 'public', source: 'YouTube Data API v3', autoSync: true, tracks: [
          { id: 'trk_1', title: 'Midnight Windowpane', artist: 'Kora Tape', duration: '3:14', addedBy: 'manual' },
          { id: 'trk_2', title: 'Station 04 (Rain Edit)', artist: 'Milo Park', duration: '3:52', addedBy: 'agent' },
        ]},
        { id: 'pl_studio', title: 'Morning Studio Warmup', description: 'Upbeat acoustic instrumentals for early creator sessions.', coverUrl: 'assets/creator-desk.jpg', visibility: 'unlisted', source: 'YouTube Data API v3', autoSync: true, tracks: [
          { id: 'trk_3', title: 'First Light Coffee', artist: 'Rina Sato', duration: '2:56', addedBy: 'manual' },
        ]},
      ],
      permissions: [
        { key: 'device.microphone', category: 'device', label: 'Microphone (Voice Commands)', description: 'Real Android OS prompt when you allow voice commands. Never records in background.', status: 'prompt', risk: 'medium', browserApi: 'android.permission.RECORD_AUDIO' },
        { key: 'device.notifications', category: 'device', label: 'Push Notifications', description: 'Real Android notification alerts for sponsorship DMs and daily digests.', status: 'prompt', risk: 'low', browserApi: 'android.permission.POST_NOTIFICATIONS' },
        { key: 'device.camera', category: 'device', label: 'Camera & Media Upload', description: 'Opens phone camera or gallery for Content Studio uploads.', status: 'prompt', risk: 'medium', browserApi: 'android.permission.CAMERA' },
        { key: 'device.clipboard', category: 'device', label: 'Clipboard Read', description: 'One-tap paste into the agent composer when requested.', status: 'prompt', risk: 'low', browserApi: 'ClipboardManager' },
        { key: 'device.geolocation', category: 'device', label: 'Location (Timezone)', description: 'Optional timezone lookup for scheduling & quiet hours.', status: 'denied', risk: 'medium', browserApi: 'android.permission.ACCESS_COARSE_LOCATION' },
        { key: 'scope.auto_reply', category: 'agent', label: 'Send Auto-Replies on DMs & Comments', description: 'Allows autopilot rules above confidence threshold to reply.', status: 'granted', risk: 'high' },
        { key: 'scope.publish_posts', category: 'agent', label: 'Publish & Cross-Post Content', description: 'Allows scheduled Content Studio posts to publish.', status: 'granted', risk: 'high' },
        { key: 'scope.moderate_spam', category: 'agent', label: 'Hide Spam Comments Automatically', description: 'Hides high-confidence phishing/scam comments.', status: 'granted', risk: 'medium' },
        { key: 'scope.playlist_edit', category: 'agent', label: 'Add Tracks to Playlists', description: 'Appends requested songs to Auto-Sync playlists.', status: 'granted', risk: 'low' },
        { key: 'scope.commit_deals', category: 'agent', label: 'Negotiate Pricing or Sponsorships', description: 'Kept OFF by default so Relay never commits deals.', status: 'denied', risk: 'high' },
      ],
      chat: [
        { id: 'chat_1', role: 'assistant', text: 'Welcome to **Relay**! You are running standalone mode across WhatsApp, Instagram, Facebook, YouTube, YouTube Music, and Telegram (saved safely in your browser).\n\nTap the red **Turn Off Agent** Kill Switch anytime to halt all autopilot instantly, allow microphone/camera/notifications below, or ask me for your daily digest.', timestamp: nowIso(-10), meta: { action: 'greeting' } },
      ],
      analytics: {
        days: [
          { day: 'Mon', replies: 24, posts: 2, moderated: 3 },
          { day: 'Tue', replies: 31, posts: 1, moderated: 5 },
          { day: 'Wed', replies: 28, posts: 3, moderated: 2 },
          { day: 'Thu', replies: 35, posts: 2, moderated: 4 },
          { day: 'Fri', replies: 42, posts: 2, moderated: 6 },
          { day: 'Sat', replies: 49, posts: 3, moderated: 3 },
          { day: 'Sun', replies: 39, posts: 2, moderated: 4 },
        ],
        avgResponseSeconds: 4.2,
        autopilotResolutionPct: 78,
        hoursSavedWeek: 9.4,
      },
      audit: [
        { id: 'aud_1', at: nowIso(-20), actor: 'autopilot', platform: 'instagram', action: 'Auto-replied to @arjun.frames on "Morning desk setup reel"', level: 'info' },
        { id: 'aud_2', at: nowIso(-44), actor: 'autopilot', platform: 'instagram', action: 'Held sponsorship DM from @meerakapoor.co for approval', level: 'warn' },
        { id: 'aud_3', at: nowIso(-92), actor: 'autopilot', platform: 'facebook', action: 'Auto-hidden spam comment by Rohan Sharma', level: 'warn' },
      ],
    };
  }

  let state;
  try {
    state = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') || createSeedState();
  } catch {
    state = createSeedState();
  }
  const save = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {}
  };
  const audit = (actor, platform, action, level = 'info') => {
    state.audit.unshift({ id: uid('aud'), at: nowIso(), actor, platform, action, level });
    if (state.audit.length > 100) state.audit.length = 100;
  };
  const jsonResp = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  function repurpose(title, caption, platforms) {
    const out = {};
    for (const p of platforms) {
      if (p === 'instagram') out[p] = `${caption}\n\n#CreatorWorkflow #RelayStudio`;
      else if (p === 'telegram') out[p] = `✦ ${title}\n\n${caption}`;
      else if (p === 'whatsapp') out[p] = `Hey! ${title} — ${caption.slice(0, 120)}`;
      else out[p] = `${title}\n\n${caption}`;
    }
    return out;
  }

  // Real Android native permission callback hook
  window.__relayNativePermissionResult = function (permKey, granted) {
    const p = state.permissions.find((x) => x.key === permKey);
    if (p) {
      p.status = granted ? 'granted' : 'denied';
      p.updatedAt = nowIso();
      audit('android-os', 'permissions', `${granted ? 'Granted' : 'Denied'} ${p.label}`, granted ? 'info' : 'warn');
      save();
      if (granted && permKey === 'device.notifications' && window.RelayNative?.showNotification) {
        window.RelayNative.showNotification('Relay Connected', 'Android notifications enabled for approvals and Kill Switch alerts.');
      }
      window.dispatchEvent(new CustomEvent('relay-state-changed'));
    }
  };

  // Override native EventSource so local APK doesn't spam connection errors
  const OrigEventSource = window.EventSource;
  window.EventSource = function (url) {
    if (String(url).startsWith('/api/')) {
      return { onmessage: null, onerror: null, close() {} };
    }
    return new OrigEventSource(url);
  };

  // Intercept /api/* fetch calls for standalone on-device operation

  // ── Live Local Credentials (stored ONLY on your device in localStorage) ─────
  const CFG_KEY = 'relay_live_cfg_v1';
  function loadCfg() {
    try { return JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}; } catch { return {}; }
  }
  function saveCfg(next) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch {}
  }
  function maskedCfg() {
    const c = loadCfg();
    return {
      serverUrl: c.serverUrl || '',
      hasAdminToken: Boolean(c.adminToken),
      hasTelegramToken: Boolean(c.telegramToken),
      telegramChatId: c.telegramChatId || '',
      telegramBotUsername: c.telegramBotUsername || '',
      hasGeminiKey: Boolean(c.geminiKey),
      geminiModel: c.geminiModel || 'gemini-2.5-flash',
    };
  }
  async function tgLiveSend(text) {
    const c = loadCfg();
    if (!c.telegramToken || !c.telegramChatId) return null;
    const res = await origFetch(`https://api.telegram.org/bot${c.telegramToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: c.telegramChatId, text }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.description || `Telegram HTTP ${res.status}`);
    return data.result;
  }
  async function geminiLiveChat(userText) {
    const c = loadCfg();
    if (!c.geminiKey) return null;
    const model = c.geminiModel || 'gemini-2.5-flash';
    const sys = `You are Relay, a concise helpful personal social media autopilot assistant. Live status: enabled=${state.agent.enabled}, mode=${state.agent.mode}, pendingInbox=${state.inbox.filter((m) => m.status === 'pending_approval').length}, playlists=${state.playlists.length}.`;
    const res = await origFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(c.geminiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `${sys}\n\nUser: ${userText}` }] }] }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Gemini HTTP ${res.status}`);
    return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = typeof input === 'string' ? input : input.url;
    if (!url.startsWith('/api/')) return origFetch(input, init);

    const cfgNow = loadCfg();
    // Always handle local connection-management routes locally
    if (url === '/api/connections' && (init.method || 'GET').toUpperCase() === 'GET') {
      return jsonResp({ ok: true, connections: maskedCfg() });
    }
    if (url === '/api/connections' && (init.method || 'GET').toUpperCase() === 'POST') {
      const b = init.body ? JSON.parse(init.body) : {};
      const cur = loadCfg();
      if (typeof b.serverUrl === 'string') cur.serverUrl = b.serverUrl.trim().replace(/\/$/, '');
      if (typeof b.adminToken === 'string' && b.adminToken.trim()) cur.adminToken = b.adminToken.trim();
      if (typeof b.telegramToken === 'string' && b.telegramToken.trim()) cur.telegramToken = b.telegramToken.trim();
      if (typeof b.telegramChatId === 'string') cur.telegramChatId = b.telegramChatId.trim();
      if (typeof b.geminiKey === 'string' && b.geminiKey.trim()) cur.geminiKey = b.geminiKey.trim();
      if (typeof b.geminiModel === 'string' && b.geminiModel.trim()) cur.geminiModel = b.geminiModel.trim();
      saveCfg(cur);
      return jsonResp({ ok: true, connections: maskedCfg() });
    }
    if (url === '/api/connections/clear' && (init.method || 'GET').toUpperCase() === 'POST') {
      saveCfg({});
      return jsonResp({ ok: true, connections: maskedCfg() });
    }
    if (url === '/api/connections/telegram/test' && (init.method || 'GET').toUpperCase() === 'POST') {
      try {
        const b = init.body ? JSON.parse(init.body) : {};
        const cur = loadCfg();
        const tok = (b.telegramToken || cur.telegramToken || '').trim();
        const cid = (b.telegramChatId || cur.telegramChatId || '').trim();
        if (!tok) return jsonResp({ error: 'Paste your Telegram Bot Token from @BotFather first.' }, 400);
        const r = await origFetch(`https://api.telegram.org/bot${tok}/getMe`);
        const d = await r.json();
        if (!r.ok || !d.ok) return jsonResp({ error: d.description || 'Invalid Telegram bot token.' }, 400);
        cur.telegramToken = tok;
        cur.telegramBotUsername = '@' + (d.result.username || 'bot');
        if (cid) cur.telegramChatId = cid;
        saveCfg(cur);
        // Send a quick confirmation message if Chat ID is provided
        if (cid) {
          await origFetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ chat_id: cid, text: `Relay connected live! Bot: ${cur.telegramBotUsername}.` }),
          }).catch(() => {});
        }
        return jsonResp({ ok: true, bot: cur.telegramBotUsername, connections: maskedCfg() });
      } catch (e) {
        return jsonResp({ error: e.message || 'Could not reach api.telegram.org' }, 500);
      }
    }
    if (url === '/api/connections/telegram/sync' && (init.method || 'GET').toUpperCase() === 'POST') {
      try {
        const cur = loadCfg();
        if (!cur.telegramToken) return jsonResp({ error: 'Connect Telegram Bot Token first.' }, 400);
        const r = await origFetch(`https://api.telegram.org/bot${cur.telegramToken}/getUpdates?limit=20`);
        const d = await r.json();
        if (!r.ok || !d.ok) return jsonResp({ error: d.description || 'Failed to read Telegram updates.' }, 400);
        let added = 0;
        let detectedChatId = cur.telegramChatId || '';
        for (const u of d.result || []) {
          const m = u.message || u.channel_post;
          if (!m || !m.text) continue;
          const id = 'tg_' + m.message_id;
          if (!detectedChatId && m.chat?.id) detectedChatId = String(m.chat.id);
          if (!state.inbox.some((x) => x.id === id)) {
            state.inbox.unshift({
              id,
              platform: 'telegram',
              type: 'dm',
              sender: m.from?.first_name || m.chat?.title || 'Telegram User',
              handle: m.from?.username ? '@' + m.from.username : String(m.chat?.id || ''),
              chatId: String(m.chat?.id || ''),
              text: m.text,
              receivedAt: new Date((m.date || Date.now() / 1000) * 1000).toISOString(),
              read: false,
              status: 'pending_approval',
              intent: 'live_telegram',
              confidence: 1,
              suggestedReply: '',
              replySent: null,
            });
            added += 1;
          }
        }
        if (detectedChatId && !cur.telegramChatId) {
          cur.telegramChatId = detectedChatId;
          saveCfg(cur);
        }
        save();
        return jsonResp({ ok: true, added, detectedChatId, connections: maskedCfg() });
      } catch (e) {
        return jsonResp({ error: e.message || 'Telegram sync failed.' }, 500);
      }
    }
    if (url === '/api/connections/gemini/test' && (init.method || 'GET').toUpperCase() === 'POST') {
      try {
        const b = init.body ? JSON.parse(init.body) : {};
        const cur = loadCfg();
        const key = (b.geminiKey || cur.geminiKey || '').trim();
        if (!key) return jsonResp({ error: 'Paste your Gemini API key first.' }, 400);
        cur.geminiKey = key;
        if (b.geminiModel) cur.geminiModel = b.geminiModel;
        saveCfg(cur);
        const reply = await geminiLiveChat('Reply with exactly: Connected.');
        return jsonResp({ ok: true, reply, connections: maskedCfg() });
      } catch (e) {
        return jsonResp({ error: e.message || 'Gemini API key check failed.' }, 400);
      }
    }
    if (url === '/api/connections/server/test' && (init.method || 'GET').toUpperCase() === 'POST') {
      try {
        const b = init.body ? JSON.parse(init.body) : {};
        const srv = String(b.serverUrl || '').trim().replace(/\/$/, '');
        if (!srv) return jsonResp({ error: 'Enter your backend HTTPS URL first.' }, 400);
        const r = await origFetch(`${srv}/api/health`);
        if (!r.ok) return jsonResp({ error: `Server returned HTTP ${r.status}` }, 400);
        const d = await r.json();
        const cur = loadCfg();
        cur.serverUrl = srv;
        if (b.adminToken) cur.adminToken = b.adminToken.trim();
        saveCfg(cur);
        return jsonResp({ ok: true, health: d, connections: maskedCfg() });
      } catch (e) {
        return jsonResp({ error: e.message || 'Could not reach backend server URL.' }, 500);
      }
    }

    // If a live remote backend URL is connected, forward ALL normal API calls to it!
    if (cfgNow.serverUrl) {
      const hdrs = { ...(init.headers || {}) };
      if (cfgNow.adminToken) hdrs['x-relay-token'] = cfgNow.adminToken;
      return origFetch(`${cfgNow.serverUrl}${url}`, { ...init, headers: hdrs });
    }

    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : {};

    // GET /api/state
    if (url === '/api/state' && method === 'GET') {
      // Sync live Android OS permission states if native bridge available
      if (window.RelayNative?.getPermissionStatus) {
        for (const p of state.permissions.filter((x) => x.category === 'device')) {
          const nativeState = window.RelayNative.getPermissionStatus(p.key);
          if (nativeState === 'granted' || nativeState === 'denied') p.status = nativeState;
        }
      }
      const cLive = loadCfg();
      const tgLive = Boolean(cLive.telegramToken);
      state.adapters.telegram = { id: 'telegram', configured: tgLive, mode: tgLive ? 'live' : 'local' };
      const tgP = state.platforms.find((x) => x.id === 'telegram');
      if (tgP) {
        tgP.status = tgLive ? 'live' : 'demo';
        if (cLive.telegramBotUsername) tgP.handle = cLive.telegramBotUsername;
      }
      state.env = { platforms: { telegram: tgLive }, hasGeminiKey: Boolean(cLive.geminiKey), serverUrl: cLive.serverUrl || '' };
      state.liveConnections = maskedCfg();
      return jsonResp(state);
    }

    // Kill Switch
    if (url === '/api/agent/kill-switch' && method === 'POST') {
      const next = Boolean(body.enabled);
      state.agent.enabled = next;
      if (!next) {
        const count = state.rules.filter((r) => r.enabled).length + state.posts.filter((p) => p.status === 'scheduled').length;
        state.agent.pausedAt = nowIso();
        state.agent.pausedReason = body.reason || 'One-tap kill switch';
        state.agent.pausedSource = 'web';
        state.agent.haltedQueueCount = count;
        audit('web', 'system', `KILL SWITCH ENGAGED — Halted ${count} active rules & scheduled posts.`, 'critical');
        if (window.RelayNative?.showNotification) {
          window.RelayNative.showNotification('Relay PAUSED', `Kill switch engaged. Halted ${count} rules & queued posts.`);
        }
        tgLiveSend(`⛔ Relay PAUSED — Kill switch engaged. Halted ${count} rules & queued posts.`).catch(() => {});
      } else {
        state.agent.resumedAt = nowIso();
        state.agent.haltedQueueCount = 0;
        audit('web', 'system', 'Agent resumed.', 'info');
      }
      save();
      return jsonResp({ ok: true, agent: state.agent });
    }

    // Settings
    if (url === '/api/agent/settings' && method === 'PATCH') {
      Object.assign(state.agent, body);
      save();
      return jsonResp({ ok: true, agent: state.agent });
    }

    // Simulate incoming
    if (url === '/api/simulate/incoming' && method === 'POST') {
      const txt = String(body.text || '');
      const lower = txt.toLowerCase();
      let status = 'pending_approval';
      let replySent = null;
      const suggestedReply = `Hey ${(body.sender || 'there').split(' ')[0]}! We go live Saturday at 7:30 PM IST on YouTube & Telegram.`;
      if (!state.agent.enabled) {
        status = 'paused_by_killswitch';
      } else if (/crypto|bit\.ly|scam/.test(lower)) {
        status = 'moderated';
      } else if (/time|ist|mic|gear|playlist|song/.test(lower) && state.agent.mode !== 'approve') {
        status = 'auto_replied';
        replySent = suggestedReply;
      }
      const msg = { id: uid('msg'), platform: body.platform || 'whatsapp', type: body.type || 'dm', sender: body.sender || 'Test User', handle: '@test', text: txt, receivedAt: nowIso(), read: status === 'moderated', status, intent: 'simulated', confidence: 0.92, suggestedReply, replySent, repliedAt: replySent ? nowIso() : null };
      state.inbox.unshift(msg);
      audit('simulator', msg.platform, `Incoming ${msg.type} from ${msg.sender} → ${status.toUpperCase()}`, status === 'paused_by_killswitch' ? 'warn' : 'info');
      save();
      return jsonResp({ ok: true, message: msg });
    }

    // Inbox actions
    const inboxM = url.match(/^\/api\/inbox\/([^/]+)\/(reply|approve|dismiss|read)$/);
    if (inboxM && method === 'POST') {
      const m = state.inbox.find((x) => x.id === inboxM[1]);
      if (!m) return jsonResp({ error: 'Not found' }, 404);
      if (inboxM[2] === 'dismiss') m.status = 'dismissed';
      else if (inboxM[2] !== 'read') {
        m.replySent = body.text || m.suggestedReply || 'Sent from Relay';
        m.status = 'replied';
        m.repliedAt = nowIso();
        if (m.platform === 'telegram' && loadCfg().telegramToken) {
          const cid = m.chatId || loadCfg().telegramChatId;
          if (cid) {
            await origFetch(`https://api.telegram.org/bot${loadCfg().telegramToken}/sendMessage`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ chat_id: cid, text: m.replySent }),
            }).catch(() => {});
          }
        }
      }
      m.read = true;
      save();
      return jsonResp({ ok: true, message: m });
    }

    // Posts
    if (url === '/api/posts' && method === 'POST') {
      const platforms = body.platforms || ['instagram', 'telegram'];
      const post = { id: uid('post'), title: body.title, caption: body.caption, mediaUrl: body.mediaUrl || 'assets/creator-desk.jpg', platforms, status: body.status || 'draft', scheduledFor: nowIso(180), createdAt: nowIso(), variants: repurpose(body.title, body.caption, platforms) };
      state.posts.unshift(post);
      audit('web', 'system', `Created post "${post.title}"`, 'info');
      save();
      return jsonResp({ ok: true, post }, 201);
    }
    const postM = url.match(/^\/api\/posts\/([^/]+)\/(publish|repurpose|delete)$/);
    if (postM && method === 'POST') {
      const idx = state.posts.findIndex((p) => p.id === postM[1]);
      if (idx === -1) return jsonResp({ error: 'Not found' }, 404);
      if (postM[2] === 'delete') state.posts.splice(idx, 1);
      else if (postM[2] === 'repurpose') state.posts[idx].variants = repurpose(state.posts[idx].title, state.posts[idx].caption, state.posts[idx].platforms);
      else if (!state.agent.enabled) return jsonResp({ error: 'Kill Switch is OFF. Resume the agent before publishing.' }, 409);
      else {
        const post = state.posts[idx];
        post.status = 'published';
        post.publishedAt = nowIso();
        if (post.platforms.includes('telegram') && loadCfg().telegramToken && loadCfg().telegramChatId) {
          await tgLiveSend(post.variants?.telegram || post.caption).catch(() => {});
        }
      }
      save();
      return jsonResp({ ok: true });
    }

    // Upload image locally as dataUrl
    if (url === '/api/upload' && method === 'POST') {
      return jsonResp({ ok: true, url: body.dataUrl }, 201);
    }

    // Rules
    if (url === '/api/rules' && method === 'POST') {
      const rule = { id: uid('rule'), name: body.name, enabled: true, platforms: body.platforms || ['whatsapp'], eventType: body.eventType || 'dm', keywords: String(body.keywords || '').split(',').map((k) => k.trim()).filter(Boolean), action: body.action || 'auto_reply', replyTemplate: 'Auto-handle matched messages.', hitsToday: 0 };
      state.rules.unshift(rule);
      save();
      return jsonResp({ ok: true, rule }, 201);
    }
    const ruleM = url.match(/^\/api\/rules\/([^/]+)$/);
    if (ruleM && method === 'PATCH') {
      const r = state.rules.find((x) => x.id === ruleM[1]);
      if (r && typeof body.enabled === 'boolean') r.enabled = body.enabled;
      save();
      return jsonResp({ ok: true, rule: r });
    }
    if (ruleM && method === 'DELETE') {
      state.rules = state.rules.filter((x) => x.id !== ruleM[1]);
      save();
      return jsonResp({ ok: true });
    }

    // Playlists
    if (url === '/api/playlists' && method === 'POST') {
      const pl = { id: uid('pl'), title: body.title, description: body.description || 'Synced via YouTube Data API v3', coverUrl: 'assets/playlist-focus.jpg', visibility: 'public', source: 'YouTube Data API v3', autoSync: true, tracks: [] };
      state.playlists.unshift(pl);
      save();
      return jsonResp({ ok: true, playlist: pl }, 201);
    }
    const trkAdd = url.match(/^\/api\/playlists\/([^/]+)\/tracks$/);
    if (trkAdd && method === 'POST') {
      const pl = state.playlists.find((x) => x.id === trkAdd[1]);
      if (pl) pl.tracks.push({ id: uid('trk'), title: body.title, artist: body.artist || 'Unknown', duration: '3:15', addedBy: 'owner' });
      save();
      return jsonResp({ ok: true }, 201);
    }
    const trkDel = url.match(/^\/api\/playlists\/([^/]+)\/tracks\/([^/]+)$/);
    if (trkDel && method === 'DELETE') {
      const pl = state.playlists.find((x) => x.id === trkDel[1]);
      if (pl) pl.tracks = pl.tracks.filter((t) => t.id !== trkDel[2]);
      save();
      return jsonResp({ ok: true });
    }

    // Permissions (calls real Android OS dialog!)
    const permM = url.match(/^\/api\/permissions\/(.+)$/);
    if (permM && method === 'PATCH') {
      const key = decodeURIComponent(permM[1]);
      const p = state.permissions.find((x) => x.key === key);
      if (p) {
        if (p.category === 'device' && body.status === 'granted' && window.RelayNative?.requestPermission) {
          window.RelayNative.requestPermission(key);
        } else {
          p.status = body.status;
          p.updatedAt = nowIso();
          audit('owner', 'permissions', `${body.status === 'granted' ? 'Granted' : 'Revoked'} ${p.label}`, body.status === 'granted' ? 'info' : 'warn');
          save();
        }
      }
      return jsonResp({ ok: true, permission: p });
    }

    // Chatbot
    if (url === '/api/chat' && method === 'POST') {
      const text = String(body.text || '').trim();
      const lower = text.toLowerCase();
      state.chat.push({ id: uid('chat'), role: 'user', text, source: 'web', timestamp: nowIso() });
      let reply = '';
      let meta = {};
      if (/(turn off|stop|kill|pause).*agent|\/stop/.test(lower)) {
        state.agent.enabled = false;
        state.agent.haltedQueueCount = state.rules.filter((r) => r.enabled).length;
        state.agent.pausedAt = nowIso();
        state.agent.pausedReason = `Chat command: ${text}`;
        reply = `Done — Relay is now **OFF**. Halted ${state.agent.haltedQueueCount} active rules & queued posts across all 6 platforms.`;
        meta = { action: 'kill_switch_off' };
      } else if (/(turn on|resume|start).*agent|\/resume/.test(lower)) {
        state.agent.enabled = true;
        state.agent.haltedQueueCount = 0;
        reply = 'Relay is **back online** and armed in Autopilot mode.';
        meta = { action: 'kill_switch_on' };
      } else if (/digest|status|summary/.test(lower)) {
        const pending = state.inbox.filter((m) => m.status === 'pending_approval').length;
        reply = `**Daily Relay Digest**\n• Status: ${state.agent.enabled ? 'ACTIVE (Autopilot)' : 'PAUSED'}\n• Inbox: ${pending} awaiting approval\n• Playlists: ${state.playlists.length} synced\n• Autopilot rate: ${state.analytics.autopilotResolutionPct}%`;
      } else if (/mic|camera|location|notification|permission/.test(lower)) {
        const key = lower.includes('mic') ? 'device.microphone' : lower.includes('camera') ? 'device.camera' : lower.includes('loc') ? 'device.geolocation' : 'device.notifications';
        const p = state.permissions.find((x) => x.key === key);
        reply = `Tap **Allow** below to trigger your device’s real permission prompt for **${p.label}**.`;
        meta = { action: 'permission_prompt', permissionKey: key };
      } else if (/draft|post/.test(lower)) {
        const title = text.replace(/^(draft|create|write)\s+(a\s+)?post\s*(about)?\s*/i, '').trim() || 'Mobile Draft';
        const post = { id: uid('post'), title, caption: `${title} — drafted directly from Relay.`, mediaUrl: 'assets/creator-desk.jpg', platforms: ['instagram', 'telegram', 'whatsapp'], status: 'draft', scheduledFor: nowIso(120), variants: repurpose(title, `${title} — drafted from Relay.`, ['instagram', 'telegram', 'whatsapp']) };
        state.posts.unshift(post);
        reply = `Created draft **"${title}"** inside Content Studio!`;
      } else if (/playlist|add .* to/.test(lower)) {
        const pl = state.playlists[0];
        pl.tracks.push({ id: uid('trk'), title: text.replace(/^(add|queue)\s+/i, '').split(/\s+to\s+/i)[0] || 'New Track', artist: 'Relay Chat', duration: '3:20', addedBy: 'agent' });
        reply = `Added track to **${pl.title}** (YouTube & YT Music bridge).`;
      } else {
        if (loadCfg().geminiKey) {
          try {
            reply = (await geminiLiveChat(text)) || 'No reply from Gemini.';
          } catch (e) {
            reply = `Gemini error: ${e.message}`;
          }
        } else {
          reply = 'Got it! Try: *"Daily digest"*, *"Draft a post about my studio"*, *"Add Rainy Keys to my Focus playlist"*, *"Request microphone permission"*, or *"Turn off agent"*.\n\nTip: Add your **Gemini API key** in **Permissions & Safety → Connect Real Accounts** for full AI chat!';
        }
      }
      const assistantMsg = { id: uid('chat'), role: 'assistant', text: reply, meta, timestamp: nowIso() };
      state.chat.push(assistantMsg);
      save();
      return jsonResp({ ok: true, assistantMsg, agent: state.agent });
    }

    if (url === '/api/demo/reset' && method === 'POST') {
      state = createSeedState();
      save();
      return jsonResp({ ok: true });
    }

    return jsonResp({ ok: true });
  };
})();
