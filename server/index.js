import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, getEnvSummary, ROOT_DIR } from './env.js';
import { getState, loadState, saveState, resetState, logAudit, uid } from './store.js';
import { adapters, getAdapterStatuses } from './adapters/index.js';
import {
  subscribeEvents,
  broadcastEvent,
  setKillSwitch,
  processIncomingEvent,
  repurposeCaption,
  handleChatMessage,
} from './engine.js';

loadEnv();
loadState();

const PORT = Number(process.env.PORT || 3000);
const WEB_DIR = path.join(ROOT_DIR, 'web');
const UPLOAD_DIR = path.join(ROOT_DIR, 'data', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type,x-relay-token',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 12_000_000) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function isAuthorized(req) {
  const adminToken = process.env.RELAY_ADMIN_TOKEN;
  if (!adminToken) return true;
  if (req.method === 'GET') return true;
  return req.headers['x-relay-token'] === adminToken;
}

function serveStatic(res, reqPath) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
  if (cleanPath.startsWith('/uploads/')) {
    const filePath = path.resolve(UPLOAD_DIR, '.' + cleanPath.replace('/uploads', ''));
    if (!filePath.startsWith(UPLOAD_DIR) || !fs.existsSync(filePath)) {
      return sendJson(res, 404, { error: 'Not found' });
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  let filePath = path.resolve(WEB_DIR, '.' + cleanPath);
  if (!filePath.startsWith(WEB_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(WEB_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': ext === '.html' || cleanPath === '/sw.js' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = urlObj.pathname;
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type,x-relay-token',
    });
    return res.end();
  }

  if (p.startsWith('/api/') && !isAuthorized(req)) {
    return sendJson(res, 401, { error: 'Unauthorized: missing or invalid x-relay-token header' });
  }

  try {
    // ── Server-Sent Events (live Kill Switch & state sync across tabs/devices)
    if (p === '/api/events' && method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
        'access-control-allow-origin': '*',
      });
      res.write(`data: ${JSON.stringify({ event: 'connected', payload: { enabled: getState().agent.enabled } })}\n\n`);
      const unsub = subscribeEvents((msg) => {
        res.write(`data: ${JSON.stringify(msg)}\n\n`);
      });
      const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
      req.on('close', () => {
        clearInterval(ping);
        unsub();
      });
      return;
    }

    // ── Full Snapshot
    if (p === '/api/state' && method === 'GET') {
      const s = getState();
      return sendJson(res, 200, {
        ...s,
        adapters: getAdapterStatuses(),
        env: getEnvSummary(),
      });
    }

    // ── Master Kill Switch
    if (p === '/api/agent/kill-switch' && method === 'POST') {
      const body = await readBody(req);
      const agent = setKillSwitch(Boolean(body.enabled), {
        reason: body.reason,
        source: body.source || 'web',
      });
      return sendJson(res, 200, { ok: true, agent });
    }

    if (p === '/api/agent/settings' && method === 'PATCH') {
      const body = await readBody(req);
      const s = getState();
      if (['autopilot', 'hybrid', 'approve'].includes(body.mode)) s.agent.mode = body.mode;
      if (typeof body.minConfidence === 'number') s.agent.minConfidence = Math.min(1, Math.max(0.5, body.minConfidence));
      if (typeof body.maxActionsPerHour === 'number') s.agent.maxActionsPerHour = Math.max(1, Math.min(500, body.maxActionsPerHour));
      if (typeof body.brandVoice === 'string') s.agent.brandVoice = body.brandVoice;
      if (body.quietHours) s.agent.quietHours = { ...s.agent.quietHours, ...body.quietHours };
      logAudit({ actor: 'owner', platform: 'system', action: `Updated agent settings (mode: ${s.agent.mode})`, level: 'info' });
      saveState();
      broadcastEvent('settings_updated', { agent: s.agent });
      return sendJson(res, 200, { ok: true, agent: s.agent });
    }

    // ── Simulator (test autopilot & kill switch live)
    if (p === '/api/simulate/incoming' && method === 'POST') {
      const body = await readBody(req);
      const msg = await processIncomingEvent({
        platform: body.platform || 'whatsapp',
        type: body.type || 'dm',
        sender: body.sender || 'Sanya Verma',
        handle: body.handle || '+91 ··· 7320',
        text: body.text || 'Hey! What time does the Saturday Q&A start in IST?',
        postTitle: body.postTitle || null,
      });
      return sendJson(res, 200, { ok: true, message: msg });
    }

    // ── Inbox
    const inboxMatch = p.match(/^\/api\/inbox\/([^/]+)\/(reply|approve|dismiss|read)$/);
    if (inboxMatch && method === 'POST') {
      const [, id, action] = inboxMatch;
      const body = await readBody(req);
      const s = getState();
      const msg = s.inbox.find((m) => m.id === id);
      if (!msg) return sendJson(res, 404, { error: 'Message not found' });

      if (action === 'read') {
        msg.read = true;
      } else if (action === 'dismiss') {
        msg.status = 'dismissed';
        msg.read = true;
        logAudit({ actor: 'owner', platform: msg.platform, action: `Dismissed ${msg.type} from ${msg.sender}`, level: 'info' });
      } else {
        const text = (body.text || msg.suggestedReply || '').trim();
        if (!text) return sendJson(res, 400, { error: 'Reply text is required' });
        const adapter = adapters[msg.platform];
        if (adapter?.sendReply) await adapter.sendReply({ to: msg.handle, text });
        if (msg.platform === 'telegram' && adapter?.sendMessage) await adapter.sendMessage({ text });
        msg.replySent = text;
        msg.status = 'replied';
        msg.repliedAt = new Date().toISOString();
        msg.read = true;
        const platObj = s.platforms.find((pl) => pl.id === msg.platform);
        if (platObj) platObj.metrics.sentToday += 1;
        logAudit({ actor: 'owner', platform: msg.platform, action: `Sent reply to ${msg.sender}: "${text.slice(0, 64)}..."`, level: 'info' });
      }
      const pl = s.platforms.find((x) => x.id === msg.platform);
      if (pl) pl.metrics.unread = s.inbox.filter((m) => m.platform === msg.platform && !m.read).length;
      saveState();
      broadcastEvent('inbox_updated', { message: msg });
      return sendJson(res, 200, { ok: true, message: msg });
    }

    // ── Content Studio & Cross-Posting
    if (p === '/api/posts' && method === 'POST') {
      const body = await readBody(req);
      const s = getState();
      const platforms = Array.isArray(body.platforms) && body.platforms.length ? body.platforms : ['instagram', 'telegram'];
      const title = String(body.title || 'Untitled Post').trim();
      const caption = String(body.caption || '').trim();
      const post = {
        id: uid('post'),
        title,
        caption,
        mediaUrl: body.mediaUrl || '/assets/creator-desk.jpg',
        mediaType: body.mediaType || 'image',
        platforms,
        status: body.status || 'draft',
        scheduledFor: body.scheduledFor || new Date(Date.now() + 3600_000 * 3).toISOString(),
        createdAt: new Date().toISOString(),
        variants: body.variants || repurposeCaption(title, caption, platforms),
      };
      s.posts.unshift(post);
      logAudit({ actor: 'owner', platform: 'system', action: `Created ${post.status} post "${title}" for ${platforms.join(', ')}`, level: 'info' });
      saveState();
      broadcastEvent('posts_updated', { post });
      return sendJson(res, 201, { ok: true, post });
    }

    const postAction = p.match(/^\/api\/posts\/([^/]+)\/(publish|repurpose|delete)$/);
    if (postAction && method === 'POST') {
      const [, id, action] = postAction;
      const s = getState();
      const idx = s.posts.findIndex((x) => x.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Post not found' });
      const post = s.posts[idx];

      if (action === 'delete') {
        s.posts.splice(idx, 1);
        saveState();
        broadcastEvent('posts_updated', {});
        return sendJson(res, 200, { ok: true });
      }
      if (action === 'repurpose') {
        post.variants = repurposeCaption(post.title, post.caption, post.platforms);
        saveState();
        return sendJson(res, 200, { ok: true, post });
      }
      if (action === 'publish') {
        if (!s.agent.enabled) {
          return sendJson(res, 409, { error: 'Kill Switch is OFF. Resume the agent before publishing.' });
        }
        const results = {};
        for (const pid of post.platforms) {
          const adapter = adapters[pid];
          if (adapter?.publishPost) {
            results[pid] = await adapter.publishPost({
              caption: post.variants?.[pid] || post.caption,
              mediaUrl: post.mediaUrl,
            });
          }
          const pl = s.platforms.find((x) => x.id === pid);
          if (pl) pl.metrics.sentToday += 1;
        }
        post.status = 'published';
        post.publishedAt = new Date().toISOString();
        post.publishResults = results;
        logAudit({ actor: 'owner', platform: 'system', action: `Published "${post.title}" across ${post.platforms.join(', ')}`, level: 'info' });
        saveState();
        broadcastEvent('posts_updated', { post });
        return sendJson(res, 200, { ok: true, post, results });
      }
    }

    // ── Local Media Upload (Camera / Gallery)
    if (p === '/api/upload' && method === 'POST') {
      const body = await readBody(req);
      const match = String(body.dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
      if (!match) return sendJson(res, 400, { error: 'Expected base64 image dataUrl (png/jpeg/webp).' });
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const fileName = `${uid('media')}.${ext}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, fileName), Buffer.from(match[2], 'base64'));
      return sendJson(res, 201, { ok: true, url: `/uploads/${fileName}` });
    }

    // ── Autopilot Rules
    if (p === '/api/rules' && method === 'POST') {
      const body = await readBody(req);
      const s = getState();
      const keywords = Array.isArray(body.keywords)
        ? body.keywords
        : String(body.keywords || '')
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean);
      const rule = {
        id: uid('rule'),
        name: String(body.name || 'New Autopilot Rule').trim(),
        enabled: true,
        platforms: Array.isArray(body.platforms) && body.platforms.length ? body.platforms : ['whatsapp'],
        eventType: body.eventType || 'dm',
        keywords: keywords.length ? keywords : ['hello'],
        action: body.action || 'auto_reply',
        replyTemplate: String(body.replyTemplate || 'Draft concise helpful answer matching brand voice.'),
        minConfidence: Number(body.minConfidence ?? 0.8),
        maxPerHour: Number(body.maxPerHour ?? 15),
        hitsToday: 0,
        lastTriggeredAt: null,
      };
      s.rules.unshift(rule);
      logAudit({ actor: 'owner', platform: 'system', action: `Created autopilot rule "${rule.name}"`, level: 'info' });
      saveState();
      return sendJson(res, 201, { ok: true, rule });
    }

    const ruleMatch = p.match(/^\/api\/rules\/([^/]+)$/);
    if (ruleMatch && method === 'PATCH') {
      const body = await readBody(req);
      const s = getState();
      const rule = s.rules.find((r) => r.id === ruleMatch[1]);
      if (!rule) return sendJson(res, 404, { error: 'Rule not found' });
      if (typeof body.enabled === 'boolean') rule.enabled = body.enabled;
      if (typeof body.name === 'string') rule.name = body.name;
      if (typeof body.action === 'string') rule.action = body.action;
      logAudit({ actor: 'owner', platform: 'system', action: `${rule.enabled ? 'Enabled' : 'Disabled'} rule "${rule.name}"`, level: 'info' });
      saveState();
      return sendJson(res, 200, { ok: true, rule });
    }

    if (ruleMatch && method === 'DELETE') {
      const s = getState();
      s.rules = s.rules.filter((r) => r.id !== ruleMatch[1]);
      saveState();
      return sendJson(res, 200, { ok: true });
    }

    // ── Playlists (YouTube & YouTube Music Bridge)
    if (p === '/api/playlists' && method === 'POST') {
      const body = await readBody(req);
      const s = getState();
      const pl = {
        id: uid('pl'),
        title: String(body.title || 'New Playlist').trim(),
        description: String(body.description || 'Curated by Relay across YouTube & YouTube Music.').trim(),
        coverUrl: '/assets/playlist-focus.jpg',
        visibility: body.visibility || 'public',
        source: 'YouTube Data API v3',
        autoSync: true,
        moodTags: ['curated'],
        tracks: [],
      };
      s.playlists.unshift(pl);
      logAudit({ actor: 'owner', platform: 'ytmusic', action: `Created playlist "${pl.title}"`, level: 'info' });
      saveState();
      return sendJson(res, 201, { ok: true, playlist: pl });
    }

    const trackAddMatch = p.match(/^\/api\/playlists\/([^/]+)\/tracks$/);
    if (trackAddMatch && method === 'POST') {
      const body = await readBody(req);
      const s = getState();
      const pl = s.playlists.find((x) => x.id === trackAddMatch[1]);
      if (!pl) return sendJson(res, 404, { error: 'Playlist not found' });
      const track = {
        id: uid('trk'),
        title: String(body.title || 'Untitled Track').trim(),
        artist: String(body.artist || 'Unknown Artist').trim(),
        duration: body.duration || '3:15',
        addedBy: body.addedBy || 'owner',
      };
      pl.tracks.push(track);
      await adapters.ytmusic.addTrack({ playlistId: pl.id, title: track.title, artist: track.artist });
      logAudit({ actor: 'owner', platform: 'ytmusic', action: `Added "${track.title}" to "${pl.title}"`, level: 'info' });
      saveState();
      return sendJson(res, 201, { ok: true, track, playlist: pl });
    }

    const trackDelMatch = p.match(/^\/api\/playlists\/([^/]+)\/tracks\/([^/]+)$/);
    if (trackDelMatch && method === 'DELETE') {
      const s = getState();
      const pl = s.playlists.find((x) => x.id === trackDelMatch[1]);
      if (!pl) return sendJson(res, 404, { error: 'Playlist not found' });
      pl.tracks = pl.tracks.filter((t) => t.id !== trackDelMatch[2]);
      saveState();
      return sendJson(res, 200, { ok: true, playlist: pl });
    }

    // ── Permissions Center (device + agent scopes)
    const permMatch = p.match(/^\/api\/permissions\/(.+)$/);
    if (permMatch && method === 'PATCH') {
      const key = decodeURIComponent(permMatch[1]);
      const body = await readBody(req);
      const s = getState();
      const perm = s.permissions.find((x) => x.key === key);
      if (!perm) return sendJson(res, 404, { error: 'Permission not found' });
      if (!['granted', 'denied', 'prompt'].includes(body.status)) {
        return sendJson(res, 400, { error: 'Invalid status' });
      }
      perm.status = body.status;
      perm.updatedAt = new Date().toISOString();
      logAudit({
        actor: 'owner',
        platform: 'permissions',
        action: `${perm.status === 'granted' ? 'Granted' : 'Revoked'} permission: ${perm.label}`,
        level: perm.status === 'granted' ? 'info' : 'warn',
      });
      saveState();
      broadcastEvent('permissions_updated', { permission: perm });
      return sendJson(res, 200, { ok: true, permission: perm });
    }

    // ── Personal Chatbot
    if (p === '/api/chat' && method === 'POST') {
      const body = await readBody(req);
      if (!body.text || !String(body.text).trim()) {
        return sendJson(res, 400, { error: 'Message text is required' });
      }
      const result = await handleChatMessage(body.text, body.source || 'web');
      return sendJson(res, 200, { ok: true, ...result });
    }

    // ── Reset Demo Data
    if (p === '/api/demo/reset' && method === 'POST') {
      const next = resetState();
      broadcastEvent('reset', { agent: next.agent });
      return sendJson(res, 200, { ok: true });
    }

    // ── Webhooks (Meta Graph API + Telegram Bot API)
    if (p === '/api/webhooks/meta' && method === 'GET') {
      const mode = urlObj.searchParams.get('hub.mode');
      const token = urlObj.searchParams.get('hub.verify_token');
      const challenge = urlObj.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && token === (process.env.META_WEBHOOK_VERIFY_TOKEN || 'relay-verify-change-me')) {
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end(challenge || '');
      }
      return sendJson(res, 403, { error: 'Webhook verification failed' });
    }

    if (p === '/api/webhooks/meta' && method === 'POST') {
      const body = await readBody(req);
      // Forward WhatsApp Cloud API inbound text if present
      const waMsg = body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
      if (waMsg?.text?.body) {
        await processIncomingEvent({
          platform: 'whatsapp',
          type: 'dm',
          sender: body.entry[0].changes[0].value.contacts?.[0]?.profile?.name || waMsg.from,
          handle: waMsg.from,
          text: waMsg.text.body,
        });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (p === '/api/webhooks/telegram' && method === 'POST') {
      const body = await readBody(req);
      const tgText = body.message?.text;
      if (tgText) {
        const result = await handleChatMessage(tgText, 'telegram');
        await adapters.telegram.sendMessage({
          chatId: body.message.chat?.id,
          text: result.assistantMsg.text.replace(/\*\*/g, ''),
        });
      }
      return sendJson(res, 200, { ok: true });
    }

    // ── Health
    if (p === '/api/health' && method === 'GET') {
      const s = getState();
      return sendJson(res, 200, { ok: true, enabled: s.agent.enabled, uptime: process.uptime() });
    }

    if (p.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    return serveStatic(res, p);
  } catch (err) {
    console.error('[server] Error handling', method, p, err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Relay Social Agent running at http://localhost:${PORT}`);
  console.log(`  Mode: ${getEnvSummary().platforms.telegram ? 'Live + Demo hybrid' : 'Demo Simulation (ready for API keys in .env)'}\n`);
});
