/**
 * Standalone Telegram Bot Controller for Relay.
 *
 * Usage:
 *   TELEGRAM_BOT_TOKEN=123:abc RELAY_SERVER_URL=http://localhost:3000 npm run bot
 *
 * Features:
 *   - /stop    -> Immediately triggers the global Kill Switch across ALL 6 platforms
 *   - /resume  -> Re-arms the Relay autopilot engine
 *   - /status  -> Live daily digest & rule metrics
 *   - Any text -> Routed straight into Relay's personal chatbot & action engine
 */
import { loadEnv } from '../server/env.js';

loadEnv();

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ALLOWED_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
const SERVER_URL = (process.env.RELAY_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN_TOKEN = process.env.RELAY_ADMIN_TOKEN || '';

if (!BOT_TOKEN) {
  console.log('\n[telegram-bot] TELEGRAM_BOT_TOKEN is not set in .env.');
  console.log('Create a bot via @BotFather, add TELEGRAM_BOT_TOKEN to .env, then run: npm run bot\n');
  process.exit(0);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;
let offset = 0;

const headers = () => ({
  'content-type': 'application/json',
  ...(ADMIN_TOKEN ? { 'x-relay-token': ADMIN_TOKEN } : {}),
});

async function tgCall(method, body) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

function controlKeyboard(isEnabled) {
  return {
    inline_keyboard: [
      [
        isEnabled
          ? { text: '⛔ Turn Off Agent (Kill Switch)', callback_data: 'ks_off' }
          : { text: '✅ Resume Agent', callback_data: 'ks_on' },
        { text: '📊 Digest', callback_data: 'cmd_digest' },
      ],
    ],
  };
}

async function handleText(chatId, text) {
  const lower = text.trim().toLowerCase();

  if (lower === '/start') {
    const stateRes = await fetch(`${SERVER_URL}/api/state`);
    const state = await stateRes.json();
    return tgCall('sendMessage', {
      chat_id: chatId,
      text: `Relay Bot connected.\n\nStatus: ${state.agent.enabled ? 'ARMED (Autopilot)' : 'PAUSED (Kill Switch ON)'}\nCommands: /stop, /resume, /status, /digest — or chat naturally.`,
      reply_markup: controlKeyboard(state.agent.enabled),
    });
  }

  if (lower === '/stop') {
    const res = await fetch(`${SERVER_URL}/api/agent/kill-switch`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ enabled: false, reason: 'Telegram /stop command', source: 'telegram' }),
    });
    const data = await res.json();
    return tgCall('sendMessage', {
      chat_id: chatId,
      text: `⛔ KILL SWITCH ENGAGED.\nHalted ${data.agent.haltedQueueCount} active rules & scheduled posts across all 6 platforms.`,
      reply_markup: controlKeyboard(false),
    });
  }

  if (lower === '/resume') {
    await fetch(`${SERVER_URL}/api/agent/kill-switch`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ enabled: true, source: 'telegram' }),
    });
    return tgCall('sendMessage', {
      chat_id: chatId,
      text: '✅ Relay resumed and armed in Autopilot mode.',
      reply_markup: controlKeyboard(true),
    });
  }

  // Forward all other commands & natural language to Relay's personal chatbot
  const res = await fetch(`${SERVER_URL}/api/chat`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ text, source: 'telegram' }),
  });
  const data = await res.json();
  return tgCall('sendMessage', {
    chat_id: chatId,
    text: (data.assistantMsg?.text || 'Done.').replace(/\*\*/g, ''),
    reply_markup: controlKeyboard(Boolean(data.agent?.enabled)),
  });
}

async function poll() {
  console.log(`[telegram-bot] Listening for updates and syncing with ${SERVER_URL}…`);
  while (true) {
    try {
      const updates = await tgCall('getUpdates', { offset, timeout: 25 });
      for (const u of updates.result || []) {
        offset = u.update_id + 1;
        if (u.callback_query) {
          const cb = u.callback_query;
          const chatId = String(cb.message.chat.id);
          if (ALLOWED_CHAT_ID && chatId !== String(ALLOWED_CHAT_ID)) continue;
          await tgCall('answerCallbackQuery', { callback_query_id: cb.id });
          if (cb.data === 'ks_off') await handleText(chatId, '/stop');
          else if (cb.data === 'ks_on') await handleText(chatId, '/resume');
          else if (cb.data === 'cmd_digest') await handleText(chatId, '/digest');
        } else if (u.message?.text) {
          const chatId = String(u.message.chat.id);
          if (ALLOWED_CHAT_ID && chatId !== String(ALLOWED_CHAT_ID)) continue;
          await handleText(chatId, u.message.text);
        }
      }
    } catch (err) {
      console.error('[telegram-bot] Poll error:', err.message);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

poll();
