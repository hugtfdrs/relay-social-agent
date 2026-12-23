/**
 * Telegram Bot API adapter.
 * Uses TELEGRAM_BOT_TOKEN from env when present; otherwise runs safely in demo mode.
 */
export const telegramAdapter = {
  id: 'telegram',
  name: 'Telegram Bot API',

  isConfigured() {
    return Boolean(process.env.TELEGRAM_BOT_TOKEN);
  },

  async sendMessage({ chatId, text, replyMarkup }) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const targetChat = chatId || process.env.TELEGRAM_CHAT_ID;
    if (!token || !targetChat) {
      return { ok: true, mode: 'demo', messageId: `tg_demo_${Date.now()}` };
    }
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const body = {
      chat_id: targetChat,
      text,
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.description || `Telegram API error (${res.status})`);
    }
    return { ok: true, mode: 'live', messageId: data.result.message_id };
  },

  async publishPost({ caption, mediaUrl, channelId }) {
    return this.sendMessage({
      chatId: channelId || process.env.TELEGRAM_CHAT_ID,
      text: mediaUrl ? `${caption}\n\n${mediaUrl}` : caption,
    });
  },
};
