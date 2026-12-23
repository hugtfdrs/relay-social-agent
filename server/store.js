import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT_DIR } from './env.js';

const DATA_DIR = path.join(ROOT_DIR, 'data');
const STATE_PATH = path.join(DATA_DIR, 'state.json');

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

function nowIso(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

export function createSeedState() {
  return {
    agent: {
      enabled: true, // Master Kill Switch (true = armed, false = paused immediately)
      mode: 'autopilot', // 'autopilot' | 'approve' | 'hybrid'
      pausedAt: null,
      pausedReason: null,
      pausedSource: null,
      resumedAt: nowIso(-180),
      quietHours: {
        enabled: true,
        start: '23:00',
        end: '07:00',
        timezone: 'Asia/Kolkata',
      },
      dailyDigestTime: '09:00',
      maxActionsPerHour: 40,
      minConfidence: 0.78,
      actionsThisHour: 11,
      totalAutoActions: 248,
      haltedQueueCount: 0,
      brandVoice:
        'Warm, concise, helpful, and direct. Use short paragraphs, skip corporate filler, and ask one clear follow-up question when needed.',
      lastHeartbeatAt: nowIso(),
    },

    settings: {
      aiProvider: 'local', // 'local' | 'gemini' | 'openai'
      demoMode: true,
      ownerName: 'Alex',
      digestChannels: ['telegram', 'web'],
    },

    platforms: [
      {
        id: 'whatsapp',
        name: 'WhatsApp Business',
        shortName: 'WhatsApp',
        handle: '+91 ··· 4821',
        status: 'demo',
        apiType: 'Meta Cloud API',
        capabilities: ['DMs & AI replies', 'Template alerts', 'Media messages', 'Coexistence mode'],
        caveat: 'Official API requires a WhatsApp Business number (1,000 free service replies/month, then per-message utility rate).',
        metrics: { followers: 1840, engagementRate: 68.4, unread: 2, sentToday: 14 },
      },
      {
        id: 'instagram',
        name: 'Instagram Creator',
        shortName: 'Instagram',
        handle: '@relay.studio',
        status: 'demo',
        apiType: 'Instagram Graph API',
        capabilities: ['Posts, Carousels, Reels, Stories', 'Comment replies', 'DMs', 'Insights'],
        caveat: 'Requires Business or Creator account linked to a Meta App with approved permissions.',
        metrics: { followers: 14200, engagementRate: 5.8, unread: 2, sentToday: 6 },
      },
      {
        id: 'facebook',
        name: 'Facebook Page',
        shortName: 'Facebook',
        handle: 'Relay Studio Page',
        status: 'demo',
        apiType: 'Meta Graph API',
        capabilities: ['Page posts & Reels', 'Comment moderation', 'Messenger replies', 'Insights'],
        caveat: 'Works with Facebook Pages only — personal profiles do not have an official automation API.',
        metrics: { followers: 6390, engagementRate: 3.9, unread: 1, sentToday: 4 },
      },
      {
        id: 'youtube',
        name: 'YouTube',
        shortName: 'YouTube',
        handle: 'Relay Studio',
        status: 'demo',
        apiType: 'YouTube Data API v3',
        capabilities: ['Upload videos & Shorts', 'Metadata & chapters', 'Comment replies', 'Playlists'],
        caveat: 'Uses Google Cloud OAuth 2.0. Standard quota is 10,000 units/day (video upload = 1,600 units).',
        metrics: { followers: 9850, engagementRate: 7.2, unread: 1, sentToday: 5 },
      },
      {
        id: 'ytmusic',
        name: 'YouTube Music',
        shortName: 'YT Music',
        handle: 'Relay Playlists',
        status: 'demo',
        apiType: 'YouTube Data API v3 (playlists) + optional ytmusicapi',
        capabilities: ['Read/create/edit playlists', 'Music-filtered search', 'Mood tagging'],
        caveat: 'No official standalone YouTube Music API exists. Playlists sync via YouTube Data API v3; liked songs & library require an optional unofficial ytmusicapi sidecar.',
        metrics: { followers: 420, engagementRate: 11.4, unread: 0, sentToday: 2 },
      },
      {
        id: 'telegram',
        name: 'Telegram Bot & Channel',
        shortName: 'Telegram',
        handle: '@RelayControlBot',
        status: 'demo',
        apiType: 'Telegram Bot API',
        capabilities: ['Channel publishing', 'Instant DMs', 'Phone approvals', '/stop kill switch'],
        caveat: 'Fastest platform to connect live — create a bot via @BotFather and paste the token.',
        metrics: { followers: 3120, engagementRate: 24.6, unread: 1, sentToday: 9 },
      },
    ],

    inbox: [
      {
        id: 'msg_101',
        platform: 'whatsapp',
        type: 'dm',
        sender: 'Priya Nair',
        handle: '+91 ··· 9042',
        text: 'Hi! Are you hosting the live creator Q&A this Saturday? What time does it start in IST?',
        receivedAt: nowIso(-8),
        read: false,
        status: 'pending_approval',
        sentiment: 'positive',
        intent: 'schedule_inquiry',
        confidence: 0.91,
        matchedRuleId: 'rule_wa_faq',
        suggestedReply: 'Hey Priya! Yes — we go live this Saturday at 7:30 PM IST on YouTube and Telegram. I can drop you a reminder link 15 minutes before we start if you’d like.',
        replySent: null,
      },
      {
        id: 'msg_102',
        platform: 'instagram',
        type: 'comment',
        sender: 'arjun.frames',
        handle: '@arjun.frames',
        postTitle: 'Morning desk setup reel',
        text: 'Love the mic setup! Which arm and headphones are those?',
        receivedAt: nowIso(-21),
        read: false,
        status: 'auto_replied',
        sentiment: 'positive',
        intent: 'gear_question',
        confidence: 0.94,
        matchedRuleId: 'rule_ig_comments',
        suggestedReply: 'Thanks Arjun! It’s a dynamic broadcast mic with a low-profile desk stand and closed-back studio headphones. I’ll pin the full gear list in our Telegram channel tonight.',
        replySent: 'Thanks Arjun! It’s a dynamic broadcast mic with a low-profile desk stand and closed-back studio headphones. I’ll pin the full gear list in our Telegram channel tonight.',
        repliedAt: nowIso(-20),
      },
      {
        id: 'msg_103',
        platform: 'instagram',
        type: 'dm',
        sender: 'Meera Kapoor',
        handle: '@meerakapoor.co',
        text: 'Would love to collaborate on a short music curation series next month. Who handles sponsorships?',
        receivedAt: nowIso(-44),
        read: false,
        status: 'pending_approval',
        sentiment: 'positive',
        intent: 'collaboration',
        confidence: 0.84,
        matchedRuleId: null,
        suggestedReply: 'Hi Meera! Appreciate you reaching out — that sounds like a great fit. Could you share a rough timeline and format you have in mind? I’ll review personally and reply tomorrow.',
        replySent: null,
      },
      {
        id: 'msg_104',
        platform: 'youtube',
        type: 'comment',
        sender: 'Devon Miles',
        handle: '@devonmiles',
        postTitle: 'Late-Night Focus Beats Vol. 4',
        text: 'This playlist got me through 4 hours of editing! Can you add track #3 to your YouTube Music focus playlist too?',
        receivedAt: nowIso(-65),
        read: false,
        status: 'auto_replied',
        sentiment: 'positive',
        intent: 'playlist_request',
        confidence: 0.89,
        matchedRuleId: 'rule_yt_playlist',
        suggestedReply: 'So glad it helped you lock in! I’ve queued track #3 for the Evening Focus playlist on YouTube Music — should show up shortly.',
        replySent: 'So glad it helped you lock in! I’ve queued track #3 for the Evening Focus playlist on YouTube Music — should show up shortly.',
        repliedAt: nowIso(-64),
      },
      {
        id: 'msg_105',
        platform: 'facebook',
        type: 'comment',
        sender: 'Rohan Sharma',
        handle: 'Rohan Sharma',
        postTitle: 'Weekend livestream announcement',
        text: 'FREE crypto signals click here bit.ly/scam-link',
        receivedAt: nowIso(-92),
        read: true,
        status: 'moderated',
        sentiment: 'negative',
        intent: 'spam',
        confidence: 0.99,
        matchedRuleId: 'rule_spam_shield',
        suggestedReply: '',
        replySent: null,
        moderationAction: 'Auto-hidden spam comment',
      },
      {
        id: 'msg_106',
        platform: 'telegram',
        type: 'dm',
        sender: 'Karthik V.',
        handle: '@karthikv',
        text: 'Quick question — does the weekend livestream replay stay up after Sunday?',
        receivedAt: nowIso(-115),
        read: false,
        status: 'auto_replied',
        sentiment: 'neutral',
        intent: 'faq',
        confidence: 0.92,
        matchedRuleId: 'rule_tg_faq',
        suggestedReply: 'Yes! The full replay stays on YouTube and we post timestamped highlights in Telegram right after the stream wraps.',
        replySent: 'Yes! The full replay stays on YouTube and we post timestamped highlights in Telegram right after the stream wraps.',
        repliedAt: nowIso(-114),
      },
      {
        id: 'msg_107',
        platform: 'whatsapp',
        type: 'dm',
        sender: 'Ananya Deshmukh',
        handle: '+91 ··· 3110',
        text: 'Can you share the playlist link you played during the studio tour?',
        receivedAt: nowIso(-130),
        read: false,
        status: 'auto_replied',
        sentiment: 'positive',
        intent: 'playlist_link',
        confidence: 0.95,
        matchedRuleId: 'rule_wa_faq',
        suggestedReply: 'Sure thing! Here’s the Evening Focus playlist on YouTube Music — updated weekly with calm lo-fi & ambient cuts.',
        replySent: 'Sure thing! Here’s the Evening Focus playlist on YouTube Music — updated weekly with calm lo-fi & ambient cuts.',
        repliedAt: nowIso(-129),
      },
    ],

    posts: [
      {
        id: 'post_201',
        title: 'Sunday Morning Creator Desk Routine',
        caption:
          'Quiet mornings make the best work. Testing a leaner audio chain today — one mic, zero clutter, and two hours of uninterrupted recording. What’s the one desk item you can’t work without?',
        mediaUrl: '/assets/creator-desk.jpg',
        mediaType: 'image',
        platforms: ['instagram', 'facebook', 'telegram', 'whatsapp'],
        status: 'scheduled',
        scheduledFor: nowIso(180),
        createdAt: nowIso(-240),
        variants: {
          instagram: 'Quiet mornings make the best work. Testing a leaner audio chain today — one mic, zero clutter, two hours of deep focus. Drop the one desk item you never work without. #CreatorSetup #StudioMorning #AudioGear',
          facebook: 'Quiet mornings make the best work. Today we stripped the desk back to one dynamic mic, studio headphones, and a warm espresso. What’s the single piece of gear that improved your workflow most?',
          telegram: '🎙 Studio note: Stripped the recording desk down to essentials today. Full gear list & signal chain breakdown drops tonight in this channel.',
          whatsapp: 'Hey! Sharing a quick peek at this morning’s recording setup before Saturday’s 7:30 PM IST Q&A. Reply if you want the gear checklist sent over.',
          youtube: 'Minimalist Audio Chain for Small Rooms (Shorts) — Full mic & headphone breakdown in pinned comment.',
        },
      },
      {
        id: 'post_202',
        title: 'Evening Focus Vol. 5 — Rain & Rhodes',
        caption:
          'New 45-minute instrumental session is live on YouTube and synced to the Evening Focus playlist on YouTube Music. Built for late-night writing, coding, and calm editing.',
        mediaUrl: '/assets/playlist-focus.jpg',
        mediaType: 'image',
        platforms: ['youtube', 'ytmusic', 'instagram', 'telegram'],
        status: 'published',
        scheduledFor: nowIso(-720),
        publishedAt: nowIso(-718),
        createdAt: nowIso(-900),
        variants: {
          youtube: 'Evening Focus Vol. 5 — Rain & Rhodes (45-Min Instrumental Mix)',
          ytmusic: 'Synced 12 tracks into playlist "Evening Focus · Rain & Rhodes".',
          instagram: 'Rain on the window, Rhodes keys, 45 minutes of zero distractions. Vol. 5 is now live — link in bio.',
          telegram: '🎧 New mix live: Evening Focus Vol. 5 (45 min). Synced to YouTube & YT Music.',
        },
      },
      {
        id: 'post_203',
        title: 'Weekend Q&A Reminder (Saturday 7:30 PM IST)',
        caption:
          'Bring your questions on audio setups, cross-platform scheduling, and playlist curation. Going live Saturday at 7:30 PM IST — tap Remind Me so you don’t miss it.',
        mediaUrl: '/assets/creator-desk.jpg',
        mediaType: 'image',
        platforms: ['youtube', 'telegram', 'whatsapp', 'facebook'],
        status: 'draft',
        scheduledFor: nowIso(1440),
        createdAt: nowIso(-60),
        variants: {},
      },
    ],

    rules: [
      {
        id: 'rule_wa_faq',
        name: 'WhatsApp FAQ Auto-Responder',
        enabled: true,
        platforms: ['whatsapp'],
        eventType: 'dm',
        keywords: ['time', 'when', 'link', 'playlist', 'schedule', 'ist', 'live'],
        action: 'auto_reply',
        replyTemplate: 'Auto-draft contextual answer from knowledge base & brand voice, confirm links and IST timings.',
        minConfidence: 0.82,
        maxPerHour: 15,
        hitsToday: 9,
        lastTriggeredAt: nowIso(-8),
      },
      {
        id: 'rule_ig_comments',
        name: 'Instagram Gear & Question Replies',
        enabled: true,
        platforms: ['instagram'],
        eventType: 'comment',
        keywords: ['mic', 'gear', 'setup', 'headphones', 'camera', 'link'],
        action: 'auto_reply',
        replyTemplate: 'Thank the commenter by first name, answer gear/link question concisely, point to Telegram gear list.',
        minConfidence: 0.85,
        maxPerHour: 12,
        hitsToday: 6,
        lastTriggeredAt: nowIso(-20),
      },
      {
        id: 'rule_spam_shield',
        name: 'Spam & Scam Shield',
        enabled: true,
        platforms: ['instagram', 'facebook', 'youtube'],
        eventType: 'comment',
        keywords: ['crypto', 'bit.ly', 'whatsapp me at', 'free money', 'telegram signal', 'guaranteed profit'],
        action: 'moderate_hide',
        replyTemplate: 'Hide comment silently and log moderation audit entry.',
        minConfidence: 0.75,
        maxPerHour: 50,
        hitsToday: 4,
        lastTriggeredAt: nowIso(-92),
      },
      {
        id: 'rule_yt_playlist',
        name: 'YouTube Music Request Queue',
        enabled: true,
        platforms: ['youtube', 'telegram'],
        eventType: 'comment',
        keywords: ['playlist', 'add track', 'yt music', 'youtube music', 'song name'],
        action: 'auto_reply',
        replyTemplate: 'Confirm request, queue matching track into Evening Focus playlist, and reply with confirmation.',
        minConfidence: 0.8,
        maxPerHour: 10,
        hitsToday: 3,
        lastTriggeredAt: nowIso(-64),
      },
      {
        id: 'rule_tg_faq',
        name: 'Telegram Instant Support',
        enabled: true,
        platforms: ['telegram'],
        eventType: 'dm',
        keywords: ['replay', 'live', 'help', 'status', 'schedule', 'download'],
        action: 'auto_reply',
        replyTemplate: 'Answer concisely using pinned channel info and schedule metadata.',
        minConfidence: 0.8,
        maxPerHour: 20,
        hitsToday: 7,
        lastTriggeredAt: nowIso(-114),
      },
      {
        id: 'rule_collab_hold',
        name: 'Hold Sponsorship & Brand Deals',
        enabled: true,
        platforms: ['instagram', 'facebook', 'whatsapp', 'telegram'],
        eventType: 'dm',
        keywords: ['sponsor', 'collab', 'collaboration', 'brand deal', 'budget', 'paid'],
        action: 'draft_for_approval',
        replyTemplate: 'Never auto-commit pricing or partnerships. Draft a polite holding reply and notify owner on Telegram.',
        minConfidence: 0.7,
        maxPerHour: 10,
        hitsToday: 1,
        lastTriggeredAt: nowIso(-44),
      },
    ],

    playlists: [
      {
        id: 'pl_focus',
        title: 'Evening Focus · Rain & Rhodes',
        description: 'Warm lo-fi beats, felt piano, and subtle rain textures synced across YouTube & YouTube Music.',
        coverUrl: '/assets/playlist-focus.jpg',
        visibility: 'public',
        source: 'YouTube Data API v3',
        autoSync: true,
        moodTags: ['focus', 'rain', 'lo-fi', 'night'],
        tracks: [
          { id: 'trk_1', title: 'Midnight Windowpane', artist: 'Kora Tape', duration: '3:14', addedBy: 'manual' },
          { id: 'trk_2', title: 'Warm Espresso Loop', artist: 'Nalin & Co.', duration: '2:48', addedBy: 'manual' },
          { id: 'trk_3', title: 'Station 04 (Rain Edit)', artist: 'Milo Park', duration: '3:52', addedBy: 'agent' },
          { id: 'trk_4', title: 'Amber Streetlights', artist: 'Tama Beats', duration: '3:05', addedBy: 'agent' },
        ],
      },
      {
        id: 'pl_studio',
        title: 'Morning Studio Warmup',
        description: 'Upbeat acoustic & soul instrumentals for early creator sessions and desk routines.',
        coverUrl: '/assets/creator-desk.jpg',
        visibility: 'unlisted',
        source: 'YouTube Data API v3',
        autoSync: true,
        moodTags: ['morning', 'acoustic', 'warm'],
        tracks: [
          { id: 'trk_5', title: 'First Light Coffee', artist: 'Rina Sato', duration: '2:56', addedBy: 'manual' },
          { id: 'trk_6', title: 'Linen & Sunbeams', artist: 'Ollie Grant', duration: '3:21', addedBy: 'agent' },
        ],
      },
    ],

    permissions: [
      // Device / Browser OS Permissions (require explicit user action)
      {
        key: 'device.microphone',
        category: 'device',
        label: 'Microphone (Voice Commands)',
        description: 'Lets the personal chatbot listen when you tap the mic button. Never records in the background.',
        status: 'prompt', // 'granted' | 'denied' | 'prompt'
        risk: 'medium',
        browserApi: 'mediaDevices.getUserMedia / SpeechRecognition',
        updatedAt: null,
      },
      {
        key: 'device.notifications',
        category: 'device',
        label: 'Push Notifications',
        description: 'Alerts your phone & web browser for sponsorship DMs, rule errors, and daily digests.',
        status: 'prompt',
        risk: 'low',
        browserApi: 'Notification.requestPermission',
        updatedAt: null,
      },
      {
        key: 'device.camera',
        category: 'device',
        label: 'Camera & Media Upload',
        description: 'Lets you snap or pick photos/videos directly from your phone into Content Studio.',
        status: 'prompt',
        risk: 'medium',
        browserApi: 'mediaDevices.getUserMedia (video)',
        updatedAt: null,
      },
      {
        key: 'device.clipboard',
        category: 'device',
        label: 'Clipboard Read (One-Tap Paste)',
        description: 'Lets you paste links, captions, or song URLs straight into the agent composer when requested.',
        status: 'prompt',
        risk: 'low',
        browserApi: 'navigator.clipboard.readText',
        updatedAt: null,
      },
      {
        key: 'device.geolocation',
        category: 'device',
        label: 'Location (Timezone & Local Events)',
        description: 'Used only when asked to detect your local timezone for scheduling & quiet hours.',
        status: 'denied',
        risk: 'medium',
        browserApi: 'navigator.geolocation.getCurrentPosition',
        updatedAt: null,
      },
      // Agent Action Scopes
      {
        key: 'scope.auto_reply',
        category: 'agent',
        label: 'Send Auto-Replies on DMs & Comments',
        description: 'Allows autopilot rules above the confidence threshold to send replies across WhatsApp, IG, YT & Telegram.',
        status: 'granted',
        risk: 'high',
        updatedAt: nowIso(-200),
      },
      {
        key: 'scope.publish_posts',
        category: 'agent',
        label: 'Publish & Cross-Post Content',
        description: 'Allows scheduled posts in Content Studio to publish to IG, FB Page, YouTube & Telegram.',
        status: 'granted',
        risk: 'high',
        updatedAt: nowIso(-200),
      },
      {
        key: 'scope.moderate_spam',
        category: 'agent',
        label: 'Hide Spam Comments Automatically',
        description: 'Allows the Spam Shield rule to hide high-confidence scam/phishing comments without deleting them permanently.',
        status: 'granted',
        risk: 'medium',
        updatedAt: nowIso(-200),
      },
      {
        key: 'scope.playlist_edit',
        category: 'agent',
        label: 'Add Tracks to YouTube & YT Music Playlists',
        description: 'Allows the agent to append requested songs to playlists flagged with Auto-Sync.',
        status: 'granted',
        risk: 'low',
        updatedAt: nowIso(-200),
      },
      {
        key: 'scope.commit_deals',
        category: 'agent',
        label: 'Negotiate Pricing or Sponsorships',
        description: 'Kept OFF by default so Relay never commits money, contracts, or brand deals on your behalf.',
        status: 'denied',
        risk: 'high',
        updatedAt: nowIso(-200),
      },
    ],

    chat: [
      {
        id: 'chat_1',
        role: 'assistant',
        text: 'Hey! I’m Relay, your autopilot agent across WhatsApp, Instagram, Facebook, YouTube, YouTube Music, and Telegram. Right now all 6 platforms are running safely in Demo Mode with 6 active rules.\n\nYou can ask me to draft & repurpose posts, summarize today’s inbox, add songs to playlists, request device permissions (mic, camera, notifications), or type “turn off agent” anytime to pull the global kill switch.',
        timestamp: nowIso(-35),
        meta: { action: 'greeting' },
      },
    ],

    analytics: {
      days: [
        { day: 'Mon', replies: 24, posts: 2, moderated: 3, engagement: 4.9 },
        { day: 'Tue', replies: 31, posts: 1, moderated: 5, engagement: 5.4 },
        { day: 'Wed', replies: 28, posts: 3, moderated: 2, engagement: 6.1 },
        { day: 'Thu', replies: 35, posts: 2, moderated: 4, engagement: 6.3 },
        { day: 'Fri', replies: 42, posts: 2, moderated: 6, engagement: 7.0 },
        { day: 'Sat', replies: 49, posts: 3, moderated: 3, engagement: 7.8 },
        { day: 'Sun', replies: 39, posts: 2, moderated: 4, engagement: 7.2 },
      ],
      avgResponseSeconds: 4.2,
      autopilotResolutionPct: 78,
      hoursSavedWeek: 9.4,
    },

    audit: [
      {
        id: 'aud_1',
        at: nowIso(-20),
        actor: 'autopilot',
        platform: 'instagram',
        action: 'Auto-replied to @arjun.frames on "Morning desk setup reel"',
        rule: 'Instagram Gear & Question Replies',
        level: 'info',
      },
      {
        id: 'aud_2',
        at: nowIso(-44),
        actor: 'autopilot',
        platform: 'instagram',
        action: 'Held sponsorship DM from @meerakapoor.co for owner approval',
        rule: 'Hold Sponsorship & Brand Deals',
        level: 'warn',
      },
      {
        id: 'aud_3',
        at: nowIso(-64),
        actor: 'autopilot',
        platform: 'youtube',
        action: 'Queued requested track into "Evening Focus · Rain & Rhodes" (YT Music sync)',
        rule: 'YouTube Music Request Queue',
        level: 'info',
      },
      {
        id: 'aud_4',
        at: nowIso(-92),
        actor: 'autopilot',
        platform: 'facebook',
        action: 'Auto-hidden spam comment by Rohan Sharma',
        rule: 'Spam & Scam Shield',
        level: 'warn',
      },
      {
        id: 'aud_5',
        at: nowIso(-180),
        actor: 'owner',
        platform: 'system',
        action: 'Agent armed in Autopilot mode across 6 platforms',
        rule: null,
        level: 'info',
      },
    ],
  };
}

let state = null;

export function loadState() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STATE_PATH)) {
    try {
      const raw = fs.readFileSync(STATE_PATH, 'utf8');
      state = JSON.parse(raw);
      return state;
    } catch (err) {
      console.error('[store] Failed to parse state.json, resetting to seed state:', err.message);
    }
  }
  state = createSeedState();
  saveState();
  return state;
}

export function getState() {
  if (!state) return loadState();
  return state;
}

export function saveState() {
  if (!state) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STATE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, STATE_PATH);
}

export function resetState() {
  state = createSeedState();
  saveState();
  return state;
}

export function logAudit({ actor = 'agent', platform = 'system', action, rule = null, level = 'info' }) {
  const s = getState();
  const entry = {
    id: uid('aud'),
    at: new Date().toISOString(),
    actor,
    platform,
    action,
    rule,
    level,
  };
  s.audit.unshift(entry);
  if (s.audit.length > 200) s.audit.length = 200;
  saveState();
  return entry;
}
