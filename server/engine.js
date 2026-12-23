import { getState, saveState, logAudit, uid } from './store.js';
import { adapters } from './adapters/index.js';

const listeners = new Set();

export function subscribeEvents(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function broadcastEvent(event, payload) {
  const data = { event, payload, at: new Date().toISOString() };
  for (const fn of listeners) {
    try {
      fn(data);
    } catch {
      listeners.delete(fn);
    }
  }
}

export function hasPermission(key) {
  const s = getState();
  const perm = s.permissions.find((p) => p.key === key);
  return perm ? perm.status === 'granted' : false;
}

/**
 * Hard Kill Switch gate. Every autonomous action MUST call this before executing.
 */
export function setKillSwitch(enabled, { reason = null, source = 'web' } = {}) {
  const s = getState();
  const next = Boolean(enabled);
  const wasEnabled = s.agent.enabled;
  s.agent.enabled = next;
  s.agent.lastHeartbeatAt = new Date().toISOString();

  if (!next) {
    const activeRulesCount = s.rules.filter((r) => r.enabled).length;
    const queuedPostsCount = s.posts.filter((p) => p.status === 'scheduled').length;
    s.agent.pausedAt = new Date().toISOString();
    s.agent.pausedReason = reason || 'Manual kill switch activated';
    s.agent.pausedSource = source;
    s.agent.haltedQueueCount = activeRulesCount + queuedPostsCount;

    logAudit({
      actor: source,
      platform: 'system',
      action: `KILL SWITCH ENGAGED — All autopilot halted (${activeRulesCount} rules paused, ${queuedPostsCount} scheduled posts frozen). Reason: ${s.agent.pausedReason}`,
      level: 'critical',
    });
  } else {
    s.agent.resumedAt = new Date().toISOString();
    s.agent.pausedReason = null;
    s.agent.pausedSource = null;
    s.agent.haltedQueueCount = 0;

    if (!wasEnabled) {
      logAudit({
        actor: source,
        platform: 'system',
        action: 'Agent resumed — Autopilot rules are armed again.',
        level: 'info',
      });
    }
  }

  saveState();
  broadcastEvent('kill_switch', { agent: s.agent });
  return s.agent;
}

function generateSmartReply(message) {
  const t = message.text.toLowerCase();
  const firstName = message.sender.split(/[\s.@]+/)[0] || 'there';

  if (t.includes('time') || t.includes('ist') || t.includes('when') || t.includes('live')) {
    return `Hey ${firstName}! We go live this Saturday at 7:30 PM IST on YouTube and drop the link in Telegram 15 minutes before. Want me to remind you?`;
  }
  if (t.includes('playlist') || t.includes('song') || t.includes('track') || t.includes('music')) {
    return `Got it, ${firstName}! I’ve queued that vibe for our "Evening Focus · Rain & Rhodes" playlist on YouTube Music — check back shortly!`;
  }
  if (t.includes('mic') || t.includes('gear') || t.includes('setup') || t.includes('headphone')) {
    return `Thanks ${firstName}! It’s a dynamic broadcast mic with a compact boom stand and closed-back studio headphones. Full gear checklist is pinned in our Telegram channel.`;
  }
  if (t.includes('sponsor') || t.includes('collab') || t.includes('brand') || t.includes('deal') || t.includes('budget')) {
    return `Hi ${firstName}! Thanks for reaching out about collaborating. Could you share the brief and timeline? I’ve flagged this for a personal review and will follow up shortly.`;
  }
  if (t.includes('replay') || t.includes('recording')) {
    return `Yes ${firstName}! The full replay stays up on YouTube right after the stream, and timestamped chapters post automatically to Telegram.`;
  }
  return `Thanks for reaching out, ${firstName}! I’ve logged your message and I’ll make sure you get the full answer shortly.`;
}

function classifyMessage(text) {
  const t = text.toLowerCase();
  if (/crypto|bit\.ly|free money|guaranteed profit|telegram signal|scam/.test(t)) {
    return { sentiment: 'negative', intent: 'spam', confidence: 0.98 };
  }
  if (/sponsor|collab|brand deal|budget|paid partnership/.test(t)) {
    return { sentiment: 'positive', intent: 'collaboration', confidence: 0.9 };
  }
  if (/playlist|add track|yt music|youtube music|song/.test(t)) {
    return { sentiment: 'positive', intent: 'playlist_request', confidence: 0.89 };
  }
  if (/time|ist|when|live|schedule|replay/.test(t)) {
    return { sentiment: 'neutral', intent: 'schedule_inquiry', confidence: 0.92 };
  }
  if (/mic|gear|setup|headphones|camera/.test(t)) {
    return { sentiment: 'positive', intent: 'gear_question', confidence: 0.93 };
  }
  return { sentiment: 'neutral', intent: 'general', confidence: 0.74 };
}

/**
 * Evaluates an incoming DM or comment through the Kill Switch, permissions, and autopilot rules.
 */
export async function processIncomingEvent({ platform, type = 'dm', sender, handle, text, postTitle = null }) {
  const s = getState();
  const classification = classifyMessage(text);
  const suggestedReply = classification.intent === 'spam' ? '' : generateSmartReply({ sender, text });

  const msg = {
    id: uid('msg'),
    platform,
    type,
    sender: sender || 'New Contact',
    handle: handle || sender || '@user',
    postTitle,
    text,
    receivedAt: new Date().toISOString(),
    read: false,
    status: 'pending_approval',
    sentiment: classification.sentiment,
    intent: classification.intent,
    confidence: classification.confidence,
    matchedRuleId: null,
    suggestedReply,
    replySent: null,
  };

  // Hard Gate 1: Master Kill Switch
  if (!s.agent.enabled) {
    msg.status = 'paused_by_killswitch';
    msg.moderationAction = 'Queued — global Kill Switch is OFF';
    s.inbox.unshift(msg);
    logAudit({
      actor: 'killswitch',
      platform,
      action: `Incoming ${type} from ${msg.sender} held (Agent is OFF).`,
      level: 'warn',
    });
    saveState();
    broadcastEvent('inbox_updated', { message: msg });
    return msg;
  }

  // Match first active rule
  const lower = text.toLowerCase();
  const rule = s.rules.find((r) => {
    if (!r.enabled) return false;
    if (!r.platforms.includes(platform)) return false;
    if (r.eventType !== type && r.eventType !== 'all') return false;
    return r.keywords.some((kw) => lower.includes(kw.toLowerCase()));
  });

  if (rule) {
    msg.matchedRuleId = rule.id;
    rule.hitsToday += 1;
    rule.lastTriggeredAt = new Date().toISOString();

    if (rule.action === 'moderate_hide' && hasPermission('scope.moderate_spam')) {
      const adapter = adapters[platform];
      if (adapter?.hideComment) await adapter.hideComment({ commentId: null });
      msg.status = 'moderated';
      msg.moderationAction = `Auto-hidden by "${rule.name}"`;
      msg.read = true;
      s.agent.totalAutoActions += 1;
      s.agent.actionsThisHour += 1;
      logAudit({
        actor: 'autopilot',
        platform,
        action: `Auto-hidden spam ${type} from ${msg.sender}`,
        rule: rule.name,
        level: 'warn',
      });
    } else if (
      rule.action === 'auto_reply' &&
      s.agent.mode !== 'approve' &&
      hasPermission('scope.auto_reply') &&
      msg.confidence >= Math.max(rule.minConfidence, s.agent.minConfidence) &&
      s.agent.actionsThisHour < s.agent.maxActionsPerHour
    ) {
      const adapter = adapters[platform];
      if (adapter?.sendReply) await adapter.sendReply({ to: handle, text: suggestedReply });
      if (adapter?.sendMessage && platform === 'telegram') await adapter.sendMessage({ text: suggestedReply });

      msg.status = 'auto_replied';
      msg.replySent = suggestedReply;
      msg.repliedAt = new Date().toISOString();
      s.agent.totalAutoActions += 1;
      s.agent.actionsThisHour += 1;

      const platObj = s.platforms.find((p) => p.id === platform);
      if (platObj) platObj.metrics.sentToday += 1;

      // Also auto-add song cue if YT Music request rule matched and permitted
      if (rule.id === 'rule_yt_playlist' && hasPermission('scope.playlist_edit')) {
        const focusPl = s.playlists.find((p) => p.autoSync);
        if (focusPl) {
          focusPl.tracks.push({
            id: uid('trk'),
            title: `Listener Request (${sender})`,
            artist: 'Queued via YT Music Bridge',
            duration: '3:18',
            addedBy: 'agent',
          });
        }
      }

      logAudit({
        actor: 'autopilot',
        platform,
        action: `Auto-replied to ${msg.sender}: "${suggestedReply.slice(0, 72)}..."`,
        rule: rule.name,
        level: 'info',
      });
    } else {
      msg.status = 'pending_approval';
      logAudit({
        actor: 'autopilot',
        platform,
        action: `Held ${type} from ${msg.sender} for approval (${rule.name})`,
        rule: rule.name,
        level: 'info',
      });
    }
  } else {
    msg.status = 'pending_approval';
    logAudit({
      actor: 'inbox',
      platform,
      action: `New ${type} from ${msg.sender} awaiting reply`,
      level: 'info',
    });
  }

  // Update unread metric
  const p = s.platforms.find((item) => item.id === platform);
  if (p) p.metrics.unread = s.inbox.filter((m) => m.platform === platform && !m.read).length;

  s.inbox.unshift(msg);
  saveState();
  broadcastEvent('inbox_updated', { message: msg });
  return msg;
}

/**
 * Generates platform-tailored copy variants for Content Studio repurposing.
 */
export function repurposeCaption(title, caption, platforms) {
  const base = caption.trim();
  const cleanTitle = title.trim() || 'New update';
  const variants = {};

  for (const pid of platforms) {
    switch (pid) {
      case 'instagram':
        variants.instagram = `${base}\n\nSave this for later & drop your thoughts below. #CreatorWorkflow #RelayStudio #DailySetup`;
        break;
      case 'facebook':
        variants.facebook = `${cleanTitle}\n\n${base}\n\nWe’d love to hear how you handle this in your own routine — reply in the comments!`;
        break;
      case 'youtube':
        variants.youtube = `${cleanTitle} (Shorts)\n\n${base}\n\nChapters & links in the pinned comment.`;
        break;
      case 'ytmusic':
        variants.ytmusic = `Synced mood note for "${cleanTitle}": ${base.slice(0, 120)}${base.length > 120 ? '…' : ''}`;
        break;
      case 'telegram':
        variants.telegram = `✦ ${cleanTitle}\n\n${base}\n\nReply /status to check autopilot or /stop to pause Relay instantly.`;
        break;
      case 'whatsapp':
        variants.whatsapp = `Hey! Quick update — ${cleanTitle}. ${base.slice(0, 140)}${base.length > 140 ? '…' : ''} Reply if you’d like the link.`;
        break;
      default:
        variants[pid] = base;
    }
  }
  return variants;
}

/**
 * Optional external LLM call (Gemini / OpenAI) for the personal chatbot.
 */
async function callExternalLLM(userText, contextSummary) {
  const provider = process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : process.env.OPENAI_API_KEY ? 'openai' : 'local');
  const systemPrompt = `You are Relay, a concise, helpful personal social media autopilot assistant managing WhatsApp Business, Instagram, Facebook Page, YouTube, YouTube Music, and Telegram. Never claim to bypass device OS permissions. Current live snapshot:\n${contextSummary}`;

  if (provider === 'gemini' && process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\nUser: ${userText}` }] }],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
    }
    const errText = await res.text().catch(() => '');
    console.warn(`[gemini] API returned HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (provider === 'openai' && process.env.OPENAI_API_KEY) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userText },
        ],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.choices?.[0]?.message?.content || null;
    }
  }
  return null;
}

/**
 * Handles natural-language conversation & tool actions for the Personal Chatbot
 * across Web PWA, Telegram Bot, and Expo Mobile app.
 */
export async function handleChatMessage(rawText, source = 'web') {
  const s = getState();
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();

  const userMsg = {
    id: uid('chat'),
    role: 'user',
    text,
    source,
    timestamp: new Date().toISOString(),
  };
  s.chat.push(userMsg);

  let replyText = '';
  let meta = {};

  // 1. Kill Switch OFF
  if (/(turn off|shut down|stop|kill|pause|disable)\s+(the\s+)?(agent|relay|autopilot|everything|all)/.test(lower) || lower === '/stop') {
    const agent = setKillSwitch(false, { reason: `Voice/chat command: "${text}"`, source });
    replyText = `Done — Relay is now **OFF**.\n\nI immediately halted ${agent.haltedQueueCount} active rules & scheduled posts across WhatsApp, Instagram, Facebook, YouTube, YouTube Music, and Telegram. Incoming messages are safely queued without replying until you say "turn on agent" or tap Resume.`;
    meta = { action: 'kill_switch_off' };
  }
  // 2. Kill Switch ON
  else if (/(turn on|resume|start|enable|wake|arm)\s+(the\s+)?(agent|relay|autopilot)/.test(lower) || lower === '/resume') {
    setKillSwitch(true, { source });
    const activeRules = s.rules.filter((r) => r.enabled).length;
    replyText = `Relay is **back online** and armed in ${s.agent.mode.toUpperCase()} mode.\n\n${activeRules} autopilot rules are active across your 6 platforms. Tap the red Kill Switch anytime to pause instantly.`;
    meta = { action: 'kill_switch_on' };
  }
  // 3. Status / Digest
  else if (/(status|digest|summary|report|how.*doing|today)/.test(lower) || lower === '/status' || lower === '/digest') {
    const pending = s.inbox.filter((m) => m.status === 'pending_approval').length;
    const autoReplied = s.inbox.filter((m) => m.status === 'auto_replied').length;
    const scheduled = s.posts.filter((p) => p.status === 'scheduled').length;
    const totalTracks = s.playlists.reduce((acc, p) => acc + p.tracks.length, 0);
    replyText = `**Daily Relay Digest**\n• Agent status: ${s.agent.enabled ? 'ACTIVE (Autopilot)' : 'PAUSED (Kill Switch OFF)'}\n• Inbox: ${pending} awaiting approval · ${autoReplied} auto-replied\n• Content queue: ${scheduled} scheduled cross-posts\n• Music sync: ${totalTracks} tracks across ${s.playlists.length} playlists\n• Avg response time: ${s.analytics.avgResponseSeconds}s · ${s.analytics.autopilotResolutionPct}% handled autonomously\n• Actions this hour: ${s.agent.actionsThisHour}/${s.agent.maxActionsPerHour}`;
    meta = { action: 'digest' };
  }
  // 4. Device Permission Request trigger
  else if (/(mic|microphone|voice|camera|location|notification|clipboard|permission)/.test(lower)) {
    let targetPerm = 'device.notifications';
    if (lower.includes('mic') || lower.includes('voice')) targetPerm = 'device.microphone';
    else if (lower.includes('camera') || lower.includes('photo')) targetPerm = 'device.camera';
    else if (lower.includes('location') || lower.includes('timezone') || lower.includes('gps')) targetPerm = 'device.geolocation';
    else if (lower.includes('clipboard') || lower.includes('paste')) targetPerm = 'device.clipboard';

    const perm = s.permissions.find((p) => p.key === targetPerm);
    if (lower.includes('check') || lower.includes('list') || lower.includes('all')) {
      const lines = s.permissions.filter((p) => p.category === 'device').map((p) => `• ${p.label}: **${p.status.toUpperCase()}**`);
      replyText = `Here are your current device permissions (I never access hardware without your OS approval):\n${lines.join('\n')}\n\nYou can grant or revoke any permission below or in the **Permissions & Safety** tab.`;
      meta = { action: 'permission_prompt', permissionKey: targetPerm };
    } else {
      replyText = `I need your explicit permission to use **${perm.label}**.\n\n${perm.description}\n\nTap **Allow** in the permission card below to trigger your device's native prompt, or keep it blocked.`;
      meta = { action: 'permission_prompt', permissionKey: targetPerm };
    }
  }
  // 5. Draft Post action
  else if (/(draft|create|write|schedule)\s+(a\s+)?post/.test(lower)) {
    const topicMatch = text.replace(/^(draft|create|write|schedule)\s+(a\s+)?post\s*(about|for|on)?\s*/i, '').trim();
    const title = topicMatch ? topicMatch.charAt(0).toUpperCase() + topicMatch.slice(1, 56) : 'Weekend Creator Update';
    const caption = `${title} — sharing a quick behind-the-scenes look with the community today. What are you working on this week?`;
    const platforms = ['instagram', 'facebook', 'telegram', 'whatsapp'];
    const post = {
      id: uid('post'),
      title,
      caption,
      mediaUrl: '/assets/creator-desk.jpg',
      mediaType: 'image',
      platforms,
      status: 'draft',
      scheduledFor: new Date(Date.now() + 3600_000 * 4).toISOString(),
      createdAt: new Date().toISOString(),
      variants: repurposeCaption(title, caption, platforms),
    };
    s.posts.unshift(post);
    logAudit({ actor: 'chatbot', platform: 'system', action: `Drafted cross-post "${title}" for ${platforms.join(', ')}`, level: 'info' });
    replyText = `Created a new draft in **Content Studio**:\n\n**${title}**\nTailored variants generated for Instagram, Facebook, Telegram, and WhatsApp. Head to Content Studio to tweak, preview, or publish.`;
    meta = { action: 'post_created', postId: post.id };
    broadcastEvent('posts_updated', { post });
  }
  // 6. Add Song / Playlist action
  else if (/(add|queue)\s+.+\s+(to|into)\s+(my\s+)?.*playlist/.test(lower) || lower.includes('lo-fi') || lower.includes('song to')) {
    const match = text.match(/(?:add|queue)\s+(.+?)\s+(?:to|into)\s+/i);
    const trackTitle = match ? match[1].replace(/['"]/g, '').trim() : 'Midnight Tape Drift';
    const playlist = s.playlists[0];
    const track = { id: uid('trk'), title: trackTitle, artist: 'Added via Personal Chat', duration: '3:28', addedBy: 'agent' };
    playlist.tracks.push(track);
    logAudit({ actor: 'chatbot', platform: 'ytmusic', action: `Added "${trackTitle}" to playlist "${playlist.title}"`, level: 'info' });
    replyText = `Added **${trackTitle}** to **${playlist.title}** (synced via the YouTube Data API v3 playlist bridge for YouTube & YouTube Music).`;
    meta = { action: 'playlist_updated', playlistId: playlist.id };
    broadcastEvent('playlists_updated', { playlist });
  }
  // 7. Simulate WhatsApp / IG event
  else if (/(simulate|test)\s+(whatsapp|instagram|facebook|youtube|telegram|dm|comment)/.test(lower)) {
    const platform = ['whatsapp', 'instagram', 'facebook', 'youtube', 'telegram'].find((p) => lower.includes(p)) || 'whatsapp';
    const msg = await processIncomingEvent({
      platform,
      type: platform === 'youtube' ? 'comment' : 'dm',
      sender: 'Test Contact',
      handle: platform === 'whatsapp' ? '+91 ··· 8801' : '@test_user',
      text: 'Hey! What time is the live Q&A this Saturday in IST and where is the playlist link?',
    });
    replyText = `Simulated incoming ${platform} message! Result: **${msg.status.replace(/_/g, ' ').toUpperCase()}**.${msg.replySent ? `\n\nReply sent: "${msg.replySent}"` : ''}`;
    meta = { action: 'simulated', messageId: msg.id };
  }
  // 8. External LLM fallback or helpful local reply
  else {
    const pending = s.inbox.filter((m) => m.status === 'pending_approval');
    const summary = `AgentEnabled=${s.agent.enabled}, Mode=${s.agent.mode}, PendingApprovals=${pending.length}, ActiveRules=${s.rules.filter((r) => r.enabled).length}`;
    const llmReply = await callExternalLLM(text, summary);
    if (llmReply) {
      replyText = llmReply;
      meta = { action: 'llm_reply' };
    } else {
      replyText = `Got it! Right now Relay is **${s.agent.enabled ? 'ACTIVE' : 'PAUSED'}** across all 6 platforms with ${pending.length} message${pending.length === 1 ? '' : 's'} waiting for review.\n\nTry commands like:\n• *"Give me my daily digest"*\n• *"Draft a post about our evening studio session"*\n• *"Add Sunset Rhodes to my Focus playlist"*\n• *"Request microphone permission"*\n• *"Simulate a WhatsApp DM"*\n• *"Turn off agent"*`;
      meta = { action: 'assistant_help' };
    }
  }

  const assistantMsg = {
    id: uid('chat'),
    role: 'assistant',
    text: replyText,
    meta,
    timestamp: new Date().toISOString(),
  };
  s.chat.push(assistantMsg);
  if (s.chat.length > 100) s.chat = s.chat.slice(-100);
  saveState();
  broadcastEvent('chat_updated', { userMsg, assistantMsg });
  return { userMsg, assistantMsg, agent: s.agent };
}
