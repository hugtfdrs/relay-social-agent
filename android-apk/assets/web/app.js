// Relay — Personal Social Media Agent (Installable Web PWA)

const PLATFORM_META = {
  whatsapp: { label: 'WhatsApp', code: 'WA' },
  instagram: { label: 'Instagram', code: 'IG' },
  facebook: { label: 'Facebook', code: 'FB' },
  youtube: { label: 'YouTube', code: 'YT' },
  ytmusic: { label: 'YT Music', code: 'YM' },
  telegram: { label: 'Telegram', code: 'TG' },
};

const VIEW_META = {
  overview: { title: 'Overview', subtitle: 'Daily command center across 6 platforms' },
  chat: { title: 'Personal Chat', subtitle: 'Talk to Relay, trigger actions & manage device permissions' },
  inbox: { title: 'Unified Inbox', subtitle: 'DMs and comments across WhatsApp, IG, FB, YouTube & Telegram' },
  studio: { title: 'Content Studio', subtitle: 'Compose once, repurpose & cross-post everywhere' },
  rules: { title: 'Autopilot Rules', subtitle: 'Configure full-autopilot triggers, limits & quiet hours' },
  music: { title: 'Music & Playlists', subtitle: 'YouTube & YouTube Music playlist curation bridge' },
  analytics: { title: 'Analytics', subtitle: 'Cross-platform activity, response latency & weekly digest' },
  permissions: { title: 'Permissions & Safety', subtitle: 'Master kill switch, device OS access, API status & audit log' },
};

const app = {
  state: null,
  view: 'overview',
  inboxFilter: 'all',
  variantSelections: {},
  uploadedMediaUrl: 'assets/creator-desk.jpg',
  recognition: null,
  isRecording: false,
  deferredInstallPrompt: null,
};

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fmtTime = (iso) => {
  if (!iso) return '—';
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (Math.abs(diff) < 1) return 'Just now';
  if (diff > 0 && diff < 60) return `${diff}m ago`;
  if (diff >= 60 && diff < 1440) return `${Math.round(diff / 60)}h ago`;
  if (diff < 0 && diff > -1440) return `In ${Math.round(-diff / 60)}h`;
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const renderBold = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

function toast(msg, type = 'default') {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = `toast ${type === 'danger' ? 'danger' : ''}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function refreshState(shouldRender = true) {
  app.state = await api('/api/state');
  syncChrome();
  if (shouldRender) renderView();
}

function syncChrome() {
  if (!app.state) return;
  const { agent, inbox, env } = app.state;
  const armed = Boolean(agent.enabled);

  // Badge count
  const pendingCount = inbox.filter((m) => m.status === 'pending_approval' || m.status === 'paused_by_killswitch').length;
  const badge = document.getElementById('badgeInbox');
  if (badge) badge.textContent = pendingCount;

  // Sidebar live/demo label
  const anyLive = env?.platforms && Object.values(env.platforms).some(Boolean);
  document.getElementById('sidebarModeLabel').textContent = anyLive ? 'Hybrid Live' : 'Demo Mode';

  // Master One-Tap Kill Switch
  const ks = document.getElementById('masterKillSwitch');
  const ksLabel = document.getElementById('killSwitchLabel');
  ks.classList.toggle('is-armed', armed);
  ks.classList.toggle('is-paused', !armed);
  ks.setAttribute('aria-pressed', String(armed));
  ksLabel.textContent = armed ? 'Turn Off Agent' : 'Resume Agent';

  // Topbar sync indicator
  const li = document.getElementById('liveIndicator');
  li.classList.toggle('is-paused', !armed);
  document.getElementById('liveText').textContent = armed ? 'Armed · Synced' : 'Paused';

  // Paused Banner
  const banner = document.getElementById('pausedBanner');
  banner.hidden = armed;
  if (!armed) {
    document.getElementById('pausedBannerMeta').textContent =
      `Halted ${agent.haltedQueueCount || 0} active rules & scheduled posts${agent.pausedReason ? ` — ${agent.pausedReason}` : ''}.`;
  }

  // Nav active highlight
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === app.view);
  });

  // Page header
  const meta = VIEW_META[app.view] || VIEW_META.overview;
  document.getElementById('pageTitle').textContent = meta.title;
  document.getElementById('pageSubtitle').textContent = meta.subtitle;
}

async function toggleKillSwitch(nextState, reason = null) {
  try {
    const res = await api('/api/agent/kill-switch', {
      method: 'POST',
      body: JSON.stringify({
        enabled: nextState,
        reason: reason || (nextState ? null : 'Manual one-tap kill switch'),
        source: 'web',
      }),
    });
    app.state.agent = res.agent;
    await refreshState(true);
    toast(
      nextState ? 'Relay is back online and armed.' : `KILL SWITCH ON — Halted ${res.agent.haltedQueueCount} rules & queued posts.`,
      nextState ? 'default' : 'danger'
    );
  } catch (err) {
    toast(err.message, 'danger');
  }
}

function setView(view) {
  if (!VIEW_META[view]) return;
  app.view = view;
  document.getElementById('mobileMoreSheet').hidden = true;
  syncChrome();
  renderView();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ── Real Browser Device Permission Handler ────────────────────────────────────
async function requestDevicePermission(permKey) {
  if (window.RelayNative && window.RelayNative.requestPermission) {
    if (permKey === 'device.clipboard') {
      try {
        await api('/api/permissions/' + encodeURIComponent(permKey), { method: 'PATCH', body: JSON.stringify({ status: 'granted' }) });
        await refreshState(true);
        toast('Clipboard access enabled');
      } catch (e) { toast(e.message, 'danger'); }
      return;
    }
    window.RelayNative.requestPermission(permKey);
    toast('Requesting Android OS permission…');
    return;
  }
  let resultStatus = 'denied';
  let detail = '';

  try {
    if (permKey === 'device.notifications') {
      if (!('Notification' in window)) throw new Error('Notifications API not supported in this browser.');
      const res = await Notification.requestPermission();
      resultStatus = res === 'granted' ? 'granted' : 'denied';
      if (resultStatus === 'granted') {
        new Notification('Relay Connected', { body: 'Notifications enabled for approvals and digests.', icon: 'assets/icon.jpg' });
      }
    } else if (permKey === 'device.microphone') {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone API unavailable on this connection.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      resultStatus = 'granted';
    } else if (permKey === 'device.camera') {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera API unavailable on this connection.');
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop());
      resultStatus = 'granted';
    } else if (permKey === 'device.geolocation') {
      if (!navigator.geolocation) throw new Error('Geolocation API unavailable.');
      await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6000 });
      });
      resultStatus = 'granted';
    } else if (permKey === 'device.clipboard') {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard API requires HTTPS or localhost.');
      await navigator.clipboard.readText();
      resultStatus = 'granted';
    } else {
      resultStatus = 'granted';
    }
  } catch (err) {
    detail = err.message || 'Permission declined or unavailable in this sandbox.';
    resultStatus = 'denied';
  }

  await api(`/api/permissions/${encodeURIComponent(permKey)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: resultStatus }),
  });
  await refreshState(true);
  toast(
    resultStatus === 'granted'
      ? `Permission granted: ${permKey.replace('device.', '')}`
      : `Permission blocked (${detail || 'user denied'})`,
    resultStatus === 'granted' ? 'default' : 'danger'
  );
}

async function setPermissionStatus(permKey, status) {
  await api(`/api/permissions/${encodeURIComponent(permKey)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  await refreshState(true);
  toast(`Updated permission to ${status}`);
}

// ── Views ─────────────────────────────────────────────────────────────────────
function renderView() {
  const root = document.getElementById('mainContent');
  if (!app.state) return;

  switch (app.view) {
    case 'overview': root.innerHTML = renderOverview(); break;
    case 'chat': root.innerHTML = renderChat(); break;
    case 'inbox': root.innerHTML = renderInbox(); break;
    case 'studio': root.innerHTML = renderStudio(); break;
    case 'rules': root.innerHTML = renderRules(); break;
    case 'music': root.innerHTML = renderMusic(); break;
    case 'analytics': root.innerHTML = renderAnalytics(); break;
    case 'permissions': root.innerHTML = renderPermissions(); break;
  }

  bindViewEvents();
}

function plBadge(platformId, sm = false) {
  const m = PLATFORM_META[platformId] || { code: platformId.slice(0, 2).toUpperCase() };
  return `<span class="pl-avatar ${esc(platformId)} ${sm ? 'sm' : ''}">${esc(m.code)}</span>`;
}

// 1. OVERVIEW
function renderOverview() {
  const { agent, platforms, inbox, posts, rules, analytics, audit } = app.state;
  const pending = inbox.filter((m) => m.status === 'pending_approval' || m.status === 'paused_by_killswitch');
  const activeRules = rules.filter((r) => r.enabled).length;
  const scheduled = posts.filter((p) => p.status === 'scheduled').length;

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Agent Status</div>
        <div class="stat-value" style="color:${agent.enabled ? 'var(--accent)' : 'var(--danger)'}">${agent.enabled ? 'Armed' : 'Paused'}</div>
        <div class="stat-foot">${agent.enabled ? `${activeRules} active rules · ${agent.mode}` : `Kill switch engaged`}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Awaiting Review</div>
        <div class="stat-value">${pending.length}</div>
        <div class="stat-foot">${inbox.filter((m) => m.status === 'auto_replied').length} auto-replied today</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Scheduled Posts</div>
        <div class="stat-value">${scheduled}</div>
        <div class="stat-foot">Across 6 connected channels</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Autopilot Rate</div>
        <div class="stat-value">${analytics.autopilotResolutionPct}%</div>
        <div class="stat-foot">${analytics.avgResponseSeconds}s avg reply · ${analytics.hoursSavedWeek}h saved/wk</div>
      </div>
    </div>

    <div class="card section-gap">
      <div class="card-header">
        <div>
          <h2 class="card-title">Connected Platforms</h2>
          <p class="card-desc">All 6 channels use official API adapters with safe Demo Mode fallback until you add keys in <span class="mono">.env</span>.</p>
        </div>
        <button class="btn btn-secondary btn-sm" data-goto="permissions">API &amp; Safety</button>
      </div>
      <div class="platforms-strip">
        ${platforms
          .map(
            (p) => `
          <div class="platform-chip-card">
            <div class="pl-info">
              ${plBadge(p.id)}
              <div style="min-width:0">
                <div class="pl-name">${esc(p.name)}</div>
                <div class="pl-handle">${esc(p.handle)}</div>
              </div>
            </div>
            <div class="pl-metrics">
              <span class="pl-mode ${p.status === 'live' ? 'live' : ''}">${esc(app.state.adapters?.[p.id]?.mode || p.status)}</span>
              <div class="subtle" style="font-size:11px;margin-top:3px">${p.metrics.sentToday} sent today</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="two-col section-gap">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Needs Your Attention</h2>
            <p class="card-desc">High-stakes DMs, sponsorship inquiries, or items held while paused.</p>
          </div>
          <button class="btn btn-ghost btn-sm" data-goto="inbox">View inbox →</button>
        </div>
        ${
          pending.length
            ? `<div class="inbox-list">${pending
                .slice(0, 3)
                .map(
                  (m) => `
                <div class="inbox-item pending">
                  <div class="inbox-top">
                    <div class="inbox-sender">
                      ${plBadge(m.platform, true)}
                      <span>${esc(m.sender)}</span>
                      <span class="tag ${m.status === 'paused_by_killswitch' ? 'danger' : 'warn'}">${m.status === 'paused_by_killswitch' ? 'Held (OFF)' : esc(m.intent.replace(/_/g, ' '))}</span>
                    </div>
                    <span class="subtle">${fmtTime(m.receivedAt)}</span>
                  </div>
                  <p class="inbox-body">${esc(m.text)}</p>
                  ${
                    m.suggestedReply
                      ? `<div class="inbox-reply-box">
                           <div class="subtle">Suggested draft</div>
                           <div style="font-size:13px">${esc(m.suggestedReply)}</div>
                           <div class="inbox-actions">
                             <button class="btn btn-primary btn-sm" data-approve-msg="${esc(m.id)}">Approve &amp; Send</button>
                             <button class="btn btn-secondary btn-sm" data-dismiss-msg="${esc(m.id)}">Dismiss</button>
                           </div>
                         </div>`
                      : ''
                  }
                </div>`
                )
                .join('')}</div>`
            : `<p class="muted" style="margin:8px 0">Inbox clear! All autopilot rules are caught up.</p>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Autonomous Activity</h2>
            <p class="card-desc">Live audit trail synced across Web, Telegram &amp; Mobile.</p>
          </div>
          <button class="btn btn-ghost btn-sm" id="overviewSimBtn">Test event</button>
        </div>
        <div class="audit-list">
          ${audit
            .slice(0, 6)
            .map(
              (a) => `
            <div class="audit-row">
              <div>
                <div style="font-weight:500">${esc(a.action)}</div>
                <div class="subtle">${esc(a.actor)}${a.rule ? ` · ${esc(a.rule)}` : ''}</div>
              </div>
              <span class="subtle" style="white-space:nowrap">${fmtTime(a.at)}</span>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

// 2. PERSONAL CHAT + DEVICE PERMISSIONS
function renderChat() {
  const { chat, permissions } = app.state;
  const devicePerms = permissions.filter((p) => p.category === 'device');

  return `
    <div class="chat-layout">
      <div class="card chat-card">
        <div class="chat-messages" id="chatMessages">
          ${chat
            .map((m) => {
              const permKey = m.meta?.permissionKey;
              const permObj = permKey ? permissions.find((p) => p.key === permKey) : null;
              return `
                <div class="chat-bubble ${esc(m.role)}">
                  <div>${renderBold(m.text)}</div>
                  ${
                    permObj
                      ? `<div class="chat-perm-prompt">
                           <div>
                             <strong style="font-size:12.5px">${esc(permObj.label)}</strong>
                             <div class="subtle">Current status: ${esc(permObj.status.toUpperCase())}</div>
                           </div>
                           <div style="display:flex;gap:6px">
                             <button class="btn btn-primary btn-sm" data-req-perm="${esc(permObj.key)}">Allow</button>
                             <button class="btn btn-secondary btn-sm" data-deny-perm="${esc(permObj.key)}">Keep Blocked</button>
                           </div>
                         </div>`
                      : ''
                  }
                  <div class="chat-meta">${m.role === 'user' ? 'You' : 'Relay'} · ${fmtTime(m.timestamp)}${m.source ? ` · via ${esc(m.source)}` : ''}</div>
                </div>`;
            })
            .join('')}
        </div>

        <div class="chat-chips">
          <button class="chip-cmd" data-chat-cmd="Give me my daily digest">Daily digest</button>
          <button class="chip-cmd" data-chat-cmd="Draft a post about our evening studio session">Draft cross-post</button>
          <button class="chip-cmd" data-chat-cmd="Add Rainy Keys to my Focus playlist">Add song to playlist</button>
          <button class="chip-cmd" data-chat-cmd="Request microphone permission">Ask mic permission</button>
          <button class="chip-cmd" data-chat-cmd="Simulate a WhatsApp DM">Simulate WhatsApp</button>
          <button class="chip-cmd danger" data-chat-cmd="Turn off agent">Turn off agent</button>
        </div>

        <form class="chat-input-bar" id="chatForm">
          <button type="button" class="mic-btn ${app.isRecording ? 'recording' : ''}" id="voiceMicBtn" title="Voice command (asks microphone permission)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="17" height="17">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
              <line x1="12" y1="19" x2="12" y2="23"/>
            </svg>
          </button>
          <input type="text" id="chatInput" placeholder="Ask Relay anything, give a command, or say 'turn off agent'…" autocomplete="off" required />
          <button type="submit" class="btn btn-primary">Send</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Device Access</h2>
            <p class="card-desc">Explicit OS/browser permissions. Relay never accesses hardware silently.</p>
          </div>
        </div>
        <div class="perm-mini-list">
          ${devicePerms
            .map(
              (p) => `
            <div class="perm-mini-row">
              <div style="min-width:0">
                <div style="font-weight:600;font-size:13px">${esc(p.label.split(' (')[0])}</div>
                <div class="subtle">${esc(p.status.toUpperCase())}</div>
              </div>
              ${
                p.status === 'granted'
                  ? `<button class="btn btn-secondary btn-sm" data-deny-perm="${esc(p.key)}">Revoke</button>`
                  : `<button class="btn btn-primary btn-sm" data-req-perm="${esc(p.key)}">Request</button>`
              }
            </div>`
            )
            .join('')}
        </div>
        <button class="btn btn-ghost btn-sm" style="width:100%;margin-top:12px" data-goto="permissions">Open full safety log →</button>
      </div>
    </div>
  `;
}

// 3. UNIFIED INBOX
function renderInbox() {
  const { inbox } = app.state;
  const filters = ['all', 'pending', 'whatsapp', 'instagram', 'facebook', 'youtube', 'telegram'];
  const items = inbox.filter((m) => {
    if (app.inboxFilter === 'all') return true;
    if (app.inboxFilter === 'pending') return m.status === 'pending_approval' || m.status === 'paused_by_killswitch';
    return m.platform === app.inboxFilter;
  });

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px">
      <div class="filter-pills" style="margin-bottom:0">
        ${filters
          .map(
            (f) => `<button class="pill-btn ${app.inboxFilter === f ? 'active' : ''}" data-inbox-filter="${f}">${f === 'pending' ? 'Needs Review' : f.charAt(0).toUpperCase() + f.slice(1)}</button>`
          )
          .join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${app.state.liveConnections?.hasTelegramToken ? '<button class="btn btn-primary btn-sm" id="inboxTgSyncBtn">Sync Telegram</button>' : ''}
        <button class="btn btn-secondary btn-sm" id="inboxSimBtn">+ Simulate incoming</button>
      </div>
    </div>

    <div class="inbox-list">
      ${
        items.length
          ? items
              .map((m) => {
                const statusTag =
                  m.status === 'auto_replied'
                    ? '<span class="tag ok">Auto-replied</span>'
                    : m.status === 'replied'
                    ? '<span class="tag ok">Replied</span>'
                    : m.status === 'moderated'
                    ? '<span class="tag warn">Moderated</span>'
                    : m.status === 'paused_by_killswitch'
                    ? '<span class="tag danger">Paused (Kill Switch)</span>'
                    : m.status === 'dismissed'
                    ? '<span class="tag">Dismissed</span>'
                    : '<span class="tag warn">Awaiting Approval</span>';

                return `
                  <article class="inbox-item ${!m.read ? 'unread' : ''} ${m.status === 'pending_approval' ? 'pending' : ''}">
                    <div class="inbox-top">
                      <div class="inbox-sender">
                        ${plBadge(m.platform, true)}
                        <span>${esc(m.sender)}</span>
                        <span class="subtle">${esc(m.handle)} · ${esc(m.type)}</span>
                        ${statusTag}
                      </div>
                      <span class="subtle">${fmtTime(m.receivedAt)} · ${Math.round((m.confidence || 0) * 100)}% conf.</span>
                    </div>
                    ${m.postTitle ? `<div class="subtle" style="margin-top:6px">On: ${esc(m.postTitle)}</div>` : ''}
                    <p class="inbox-body">${esc(m.text)}</p>
                    ${m.moderationAction ? `<div class="subtle" style="margin-top:8px;color:var(--warn)">${esc(m.moderationAction)}</div>` : ''}
                    ${
                      m.replySent
                        ? `<div class="inbox-reply-box">
                             <div class="subtle">Sent reply (${fmtTime(m.repliedAt)})</div>
                             <div style="font-size:13.5px">${esc(m.replySent)}</div>
                           </div>`
                        : m.status !== 'moderated' && m.status !== 'dismissed'
                        ? `<div class="inbox-reply-box">
                             <textarea rows="2" id="replyDraft_${esc(m.id)}" placeholder="Write a reply…">${esc(m.suggestedReply || '')}</textarea>
                             <div class="inbox-actions">
                               <button class="btn btn-primary btn-sm" data-send-reply="${esc(m.id)}">Send Reply</button>
                               <button class="btn btn-secondary btn-sm" data-dismiss-msg="${esc(m.id)}">Dismiss</button>
                             </div>
                           </div>`
                        : ''
                    }
                  </article>`;
              })
              .join('')
          : `<div class="card"><p class="muted" style="margin:0">No messages match this filter.</p></div>`
      }
    </div>
  `;
}

// 4. CONTENT STUDIO
function renderStudio() {
  const { posts } = app.state;
  const allPlatforms = ['instagram', 'facebook', 'youtube', 'ytmusic', 'telegram', 'whatsapp'];

  return `
    <div class="studio-grid">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Compose &amp; Repurpose</h2>
            <p class="card-desc">Write once and Relay automatically adapts tone, hashtags &amp; format per channel.</p>
          </div>
        </div>
        <form id="postForm" class="form-stack">
          <label class="field">
            <span>Title / Hook</span>
            <input type="text" name="title" placeholder="e.g. Behind the scenes: weekend audio setup" required />
          </label>
          <label class="field">
            <span>Core Caption</span>
            <textarea name="caption" rows="4" placeholder="Share what's new — Relay will tailor a variant for each platform you select." required></textarea>
          </label>
          <div class="field">
            <span>Target Platforms</span>
            <div class="platform-checks">
              ${allPlatforms
                .map(
                  (pid) => `
                <label class="check-pill">
                  <input type="checkbox" name="platforms" value="${pid}" ${['instagram', 'facebook', 'telegram', 'whatsapp'].includes(pid) ? 'checked' : ''} />
                  <span>${PLATFORM_META[pid].label}</span>
                </label>`
                )
                .join('')}
            </div>
          </div>
          <div class="form-row">
            <label class="field">
              <span>Status</span>
              <select name="status">
                <option value="scheduled">Schedule for autopilot</option>
                <option value="draft">Save as draft</option>
              </select>
            </label>
            <label class="field">
              <span>Upload Photo (Camera / Device)</span>
              <input type="file" id="mediaUploadInput" accept="image/png,image/jpeg,image/webp" />
            </label>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <img id="mediaPreviewImg" src="${esc(app.uploadedMediaUrl)}" alt="Post preview" style="width:68px;height:52px;object-fit:cover;border-radius:8px;border:1px solid var(--border)" />
            <span class="subtle">Current media ready for cross-post preview</span>
          </div>
          <button type="submit" class="btn btn-primary">Create &amp; Generate Variants</button>
        </form>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        ${posts
          .map((post) => {
            const selectedPlat = app.variantSelections[post.id] || post.platforms[0] || 'instagram';
            const variantText = post.variants?.[selectedPlat] || post.caption;
            return `
              <article class="post-card">
                <img src="${esc(post.mediaUrl || 'assets/creator-desk.jpg')}" alt="${esc(post.title)}" class="post-media" />
                <div class="post-body">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                    <div>
                      <h3 style="margin:0;font-size:15.5px">${esc(post.title)}</h3>
                      <div class="subtle">${esc(post.status.toUpperCase())} · ${fmtTime(post.publishedAt || post.scheduledFor)}</div>
                    </div>
                    <span class="tag ${post.status === 'published' ? 'ok' : post.status === 'scheduled' ? 'warn' : ''}">${esc(post.status)}</span>
                  </div>
                  <div class="variant-tabs">
                    ${post.platforms
                      .map(
                        (pid) => `<button type="button" class="pill-btn ${selectedPlat === pid ? 'active' : ''}" data-var-post="${esc(post.id)}" data-var-plat="${pid}">${PLATFORM_META[pid]?.label || pid}</button>`
                      )
                      .join('')}
                  </div>
                  <div class="variant-box">${esc(variantText)}</div>
                  <div class="inbox-actions">
                    ${
                      post.status !== 'published'
                        ? `<button class="btn btn-primary btn-sm" data-publish-post="${esc(post.id)}">Publish Now</button>`
                        : ''
                    }
                    <button class="btn btn-secondary btn-sm" data-repurpose-post="${esc(post.id)}">Regenerate Variants</button>
                    <button class="btn btn-ghost btn-sm" data-delete-post="${esc(post.id)}">Delete</button>
                  </div>
                </div>
              </article>`;
          })
          .join('')}
      </div>
    </div>
  `;
}

// 5. AUTOPILOT RULES
function renderRules() {
  const { agent, rules } = app.state;
  const allPlatforms = ['whatsapp', 'instagram', 'facebook', 'youtube', 'ytmusic', 'telegram'];

  return `
    <div class="two-col">
      <div class="rules-list">
        ${rules
          .map(
            (r) => `
          <div class="rule-row">
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <strong style="font-size:14.5px">${esc(r.name)}</strong>
                <span class="tag ${r.action === 'moderate_hide' ? 'warn' : r.action === 'auto_reply' ? 'ok' : ''}">${esc(r.action.replace(/_/g, ' '))}</span>
                <span class="subtle">${r.hitsToday} hits today</span>
              </div>
              <div class="muted" style="font-size:13px;margin-top:5px">${esc(r.replyTemplate)}</div>
              <div class="kw-list">
                ${r.platforms.map((pid) => plBadge(pid, true)).join('')}
                ${r.keywords.map((k) => `<span class="kw">${esc(k)}</span>`).join('')}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:10px">
              <label class="switch" title="Toggle rule">
                <input type="checkbox" ${r.enabled ? 'checked' : ''} data-toggle-rule="${esc(r.id)}" />
                <span class="switch-track"></span>
              </label>
              <button class="btn btn-ghost btn-sm" data-del-rule="${esc(r.id)}">Remove</button>
            </div>
          </div>`
          )
          .join('')}
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Autopilot Guardrails</h2>
              <p class="card-desc">Applies globally before any rule runs.</p>
            </div>
          </div>
          <form id="guardrailsForm" class="form-stack">
            <label class="field">
              <span>Execution Mode</span>
              <select name="mode">
                <option value="autopilot" ${agent.mode === 'autopilot' ? 'selected' : ''}>Full Autopilot (rules auto-send)</option>
                <option value="hybrid" ${agent.mode === 'hybrid' ? 'selected' : ''}>Hybrid (auto-FAQ, hold deals)</option>
                <option value="approve" ${agent.mode === 'approve' ? 'selected' : ''}>Draft &amp; Approve Only</option>
              </select>
            </label>
            <div class="form-row">
              <label class="field">
                <span>Min Confidence</span>
                <input type="number" name="minConfidence" min="0.5" max="1" step="0.02" value="${agent.minConfidence}" />
              </label>
              <label class="field">
                <span>Max Actions / Hr</span>
                <input type="number" name="maxActionsPerHour" min="1" max="500" value="${agent.maxActionsPerHour}" />
              </label>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Save Guardrails</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Create Rule</h2>
              <p class="card-desc">Add a keyword-triggered automation.</p>
            </div>
          </div>
          <form id="ruleForm" class="form-stack">
            <label class="field">
              <span>Rule Name</span>
              <input type="text" name="name" placeholder="e.g. YouTube Shoutout Thanks" required />
            </label>
            <div class="form-row">
              <label class="field">
                <span>Event Type</span>
                <select name="eventType">
                  <option value="dm">Direct Message</option>
                  <option value="comment">Comment</option>
                  <option value="all">Both DM &amp; Comment</option>
                </select>
              </label>
              <label class="field">
                <span>Action</span>
                <select name="action">
                  <option value="auto_reply">Auto-reply</option>
                  <option value="draft_for_approval">Hold for approval</option>
                  <option value="moderate_hide">Auto-hide spam</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>Keywords (comma-separated)</span>
              <input type="text" name="keywords" placeholder="price, link, collab, timing" required />
            </label>
            <div class="platform-checks">
              ${allPlatforms
                .filter((p) => p !== 'ytmusic')
                .map(
                  (pid) => `
                <label class="check-pill">
                  <input type="checkbox" name="platforms" value="${pid}" ${pid === 'whatsapp' ? 'checked' : ''} />
                  <span>${PLATFORM_META[pid].label}</span>
                </label>`
                )
                .join('')}
            </div>
            <button type="submit" class="btn btn-secondary">Add Autopilot Rule</button>
          </form>
        </div>
      </div>
    </div>
  `;
}

// 6. MUSIC & PLAYLISTS (YouTube & YouTube Music Bridge)
function renderMusic() {
  const { playlists } = app.state;
  return `
    <div class="notice-bar">
      <strong>API Transparency:</strong>
      <span>Google does not offer a standalone official YouTube Music API. Relay syncs playlists officially via <strong>YouTube Data API v3</strong> (since YT Music playlists are YouTube playlists under the hood). For liked songs or personal library access, connect an optional unofficial <span class="mono">ytmusicapi</span> sidecar via <span class="mono">YTMUSIC_SIDECAR_URL</span>.</span>
    </div>

    <div class="card" style="margin-bottom:18px">
      <form id="playlistForm" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <label class="field" style="flex:1;min-width:200px">
          <span>New Playlist Title</span>
          <input type="text" name="title" placeholder="e.g. Weekend Drive Mix" required />
        </label>
        <label class="field" style="flex:1.4;min-width:220px">
          <span>Mood / Description</span>
          <input type="text" name="description" placeholder="Warm upbeat indie & synth grooves" />
        </label>
        <button type="submit" class="btn btn-primary">Create Playlist</button>
      </form>
    </div>

    <div class="playlist-grid">
      ${playlists
        .map(
          (pl) => `
        <div class="card">
          <div class="playlist-head">
            <img src="${esc(pl.coverUrl || 'assets/playlist-focus.jpg')}" alt="${esc(pl.title)}" class="playlist-cover" />
            <div style="min-width:0">
              <h3 style="margin:0;font-size:16px">${esc(pl.title)}</h3>
              <p class="subtle" style="margin:3px 0 6px">${esc(pl.description)}</p>
              <span class="tag ok">${esc(pl.source)}</span>
              <span class="tag">${pl.tracks.length} tracks</span>
            </div>
          </div>

          <div class="track-list">
            ${
              pl.tracks.length
                ? pl.tracks
                    .map(
                      (t) => `
                  <div class="track-row">
                    <div>
                      <strong>${esc(t.title)}</strong>
                      <div class="subtle">${esc(t.artist)} · ${esc(t.duration)} ${t.addedBy === 'agent' ? '· added by agent' : ''}</div>
                    </div>
                    <button class="btn btn-ghost btn-sm" data-del-track="${esc(pl.id)}::${esc(t.id)}">Remove</button>
                  </div>`
                    )
                    .join('')
                : `<div class="subtle" style="padding:12px 0">No tracks yet — add your first track below.</div>`
            }
          </div>

          <form class="add-track-form" data-playlist-id="${esc(pl.id)}" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <input type="text" name="title" placeholder="Track title" required style="flex:1.2;min-width:130px" />
            <input type="text" name="artist" placeholder="Artist" style="flex:1;min-width:110px" />
            <button type="submit" class="btn btn-secondary btn-sm">+ Add Track</button>
          </form>
        </div>`
        )
        .join('')}
    </div>
  `;
}

// 7. ANALYTICS
function renderAnalytics() {
  const { analytics, platforms } = app.state;
  const days = analytics.days;
  const maxReplies = Math.max(...days.map((d) => d.replies), 10);
  const w = 640;
  const h = 190;
  const barW = 42;
  const gap = (w - 60 - days.length * barW) / (days.length - 1 || 1);

  const barsSvg = days
    .map((d, i) => {
      const x = 30 + i * (barW + gap);
      const bh = Math.round((d.replies / maxReplies) * 125);
      const y = 148 - bh;
      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="7" fill="var(--accent)" opacity="0.88" />
        <text x="${x + barW / 2}" y="${y - 7}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" font-family="var(--font-mono)">${d.replies}</text>
        <text x="${x + barW / 2}" y="172" text-anchor="middle" fill="var(--ink-muted)" font-size="11.5">${d.day}</text>`;
    })
    .join('');

  return `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">Replies This Week</div>
        <div class="stat-value">${days.reduce((a, b) => a + b.replies, 0)}</div>
        <div class="stat-foot">+18% vs last week</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Spam Moderated</div>
        <div class="stat-value">${days.reduce((a, b) => a + b.moderated, 0)}</div>
        <div class="stat-foot">Auto-hidden silently</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Avg Response Latency</div>
        <div class="stat-value">${analytics.avgResponseSeconds}s</div>
        <div class="stat-foot">Across autopilot rules</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Time Saved / Week</div>
        <div class="stat-value">${analytics.hoursSavedWeek}h</div>
        <div class="stat-foot">Estimated owner hours</div>
      </div>
    </div>

    <div class="two-col section-gap">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Autonomous Replies (7 Days)</h2>
            <p class="card-desc">Daily volume handled across WhatsApp, IG, FB, YouTube &amp; Telegram.</p>
          </div>
        </div>
        <svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Weekly autonomous replies bar chart">
          <line x1="20" y1="149" x2="${w - 20}" y2="149" stroke="var(--border)" stroke-width="1" />
          ${barsSvg}
        </svg>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Audience &amp; Engagement</h2>
            <p class="card-desc">Latest snapshot per connected channel.</p>
          </div>
        </div>
        <div class="perm-mini-list">
          ${platforms
            .map(
              (p) => `
            <div class="perm-mini-row">
              <div class="pl-info">
                ${plBadge(p.id, true)}
                <span style="font-weight:600;font-size:13.5px">${esc(p.name)}</span>
              </div>
              <div style="text-align:right">
                <div class="mono" style="font-size:13px;font-weight:600">${p.metrics.followers.toLocaleString()}</div>
                <div class="subtle">${p.metrics.engagementRate}% eng.</div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  `;
}

// 8. PERMISSIONS, KILL SWITCH & SAFETY
function renderPermissions() {
  const { agent, permissions, platforms, audit, adapters } = app.state;
  const devicePerms = permissions.filter((p) => p.category === 'device');
  const agentPerms = permissions.filter((p) => p.category === 'agent');

  return `
    <div class="card" style="border-color:${agent.enabled ? 'var(--border)' : 'var(--danger)'};background:${agent.enabled ? 'var(--surface)' : 'var(--danger-soft)'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap">
        <div>
          <h2 class="card-title" style="font-size:18px">Master Kill Switch</h2>
          <p class="card-desc" style="color:${agent.enabled ? 'var(--ink-secondary)' : 'var(--danger-ink)'}">
            ${
              agent.enabled
                ? 'Relay is currently ARMED. Turning it off instantly pauses every autopilot rule, webhook reply, and scheduled post across Web, Mobile, and Telegram (/stop).'
                : `Relay is OFF (paused ${fmtTime(agent.pausedAt)} via ${esc(agent.pausedSource)}). All outbound automation is blocked.`
            }
          </p>
        </div>
        <button class="btn ${agent.enabled ? 'btn-danger' : 'btn-primary'}" id="safetyKillSwitchBtn" style="padding:12px 22px;font-size:14.5px">
          ${agent.enabled ? 'Turn Off Entire Agent Now' : 'Resume Agent'}
        </button>
      </div>
    </div>

    <div class="two-col section-gap">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Device OS Permissions</h2>
            <p class="card-desc">Triggers real browser/phone prompts only when you press Allow.</p>
          </div>
        </div>
        <div class="perm-mini-list">
          ${devicePerms
            .map(
              (p) => `
            <div class="perm-mini-row" style="align-items:flex-start">
              <div style="padding-right:10px">
                <div style="font-weight:600;font-size:13.5px">${esc(p.label)}</div>
                <div class="subtle">${esc(p.description)}</div>
                <div style="margin-top:5px">
                  <span class="tag ${p.status === 'granted' ? 'ok' : p.status === 'denied' ? 'danger' : 'warn'}">${esc(p.status)}</span>
                  <span class="subtle mono" style="margin-left:6px">${esc(p.browserApi || '')}</span>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;flex-shrink:0">
                ${
                  p.status === 'granted'
                    ? `<button class="btn btn-secondary btn-sm" data-deny-perm="${esc(p.key)}">Revoke</button>`
                    : `<button class="btn btn-primary btn-sm" data-req-perm="${esc(p.key)}">Allow</button>`
                }
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Agent Action Scopes</h2>
            <p class="card-desc">Fine-grained authority limits enforced inside the server engine.</p>
          </div>
        </div>
        <div class="perm-mini-list">
          ${agentPerms
            .map(
              (p) => `
            <div class="perm-mini-row" style="align-items:flex-start">
              <div style="padding-right:10px">
                <div style="font-weight:600;font-size:13.5px">${esc(p.label)}</div>
                <div class="subtle">${esc(p.description)}</div>
              </div>
              <label class="switch" style="margin-top:4px">
                <input type="checkbox" ${p.status === 'granted' ? 'checked' : ''} data-toggle-scope="${esc(p.key)}" />
                <span class="switch-track"></span>
              </label>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="card section-gap" id="connectRealCard">
      <div class="card-header">
        <div>
          <h2 class="card-title">Connect Real Accounts (Switch Demo → Live)</h2>
          <p class="card-desc">Credentials entered here stay strictly in your device’s local storage and are never uploaded to GitHub.</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="clearLiveCfgBtn" type="button">Clear Saved Keys</button>
      </div>
      <div class="playlist-grid">
        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <div class="pl-info">${plBadge('telegram', true)}<strong>Telegram Live (Direct)</strong></div>
            <span class="pl-mode ${app.state.liveConnections?.hasTelegramToken ? 'live' : ''}">${app.state.liveConnections?.hasTelegramToken ? 'LIVE' : 'DEMO'}</span>
          </div>
          <p class="subtle" style="margin:0 0 10px">Message <strong>@BotFather</strong> → <code>/newbot</code>, paste your token below. Works instantly without a server!</p>
          <form id="tgConnectForm" class="form-stack">
            <input type="password" name="telegramToken" placeholder="${app.state.liveConnections?.hasTelegramToken ? 'Token saved (paste to replace)' : 'Bot Token (123456:ABC...)'}" autocomplete="off" />
            <input type="text" name="telegramChatId" value="${esc(app.state.liveConnections?.telegramChatId || '')}" placeholder="Chat ID (optional — auto-detected on Sync)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="submit" class="btn btn-primary btn-sm">Connect &amp; Test</button>
              <button type="button" class="btn btn-secondary btn-sm" id="tgSyncBtn">Pull Live Inbox</button>
            </div>
          </form>
        </div>

        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong>Gemini AI Personal Chat</strong>
            <span class="pl-mode ${app.state.liveConnections?.hasGeminiKey ? 'live' : ''}">${app.state.liveConnections?.hasGeminiKey ? 'LIVE' : 'LOCAL'}</span>
          </div>
          <p class="subtle" style="margin:0 0 10px">Powers real AI replies inside Personal Chat (get a free key at Google AI Studio).</p>
          <form id="geminiConnectForm" class="form-stack">
            <input type="password" name="geminiKey" placeholder="${app.state.liveConnections?.hasGeminiKey ? 'Key saved (paste to replace)' : 'AIza... Gemini API Key'}" autocomplete="off" />
            <button type="submit" class="btn btn-primary btn-sm">Connect &amp; Test Gemini</button>
          </form>
        </div>

        <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:14px;grid-column:1 / -1">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong>Live Backend Server URL (All 6 Platforms 24/7)</strong>
            <span class="pl-mode ${app.state.liveConnections?.serverUrl ? 'live' : ''}">${app.state.liveConnections?.serverUrl ? 'CONNECTED' : 'STANDALONE'}</span>
          </div>
          <p class="subtle" style="margin:0 0 10px">For live <strong>WhatsApp Business, Instagram, Facebook Page, YouTube &amp; YouTube Music</strong> webhooks, deploy the included <code>server/</code> folder (one-click <code>render.yaml</code> blueprint in your GitHub repo) and paste its HTTPS URL here.</p>
          <form id="serverConnectForm" style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="text" name="serverUrl" value="${esc(app.state.liveConnections?.serverUrl || '')}" placeholder="https://relay-social-agent.onrender.com" style="flex:2;min-width:220px" />
            <input type="password" name="adminToken" placeholder="Admin token (optional)" style="flex:1;min-width:140px" />
            <button type="submit" class="btn btn-primary btn-sm">Connect Backend</button>
          </form>
        </div>
      </div>
    </div>

    <div class="card section-gap">
      <div class="card-header">
        <div>
          <h2 class="card-title">Platform API Connections &amp; Official Limits</h2>
          <p class="card-desc">Add real keys in <span class="mono">.env</span> and restart to flip any channel from Demo to Live.</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="resetDemoBtn">Reset Demo Data</button>
      </div>
      <div class="playlist-grid">
        ${platforms
          .map(
            (p) => `
          <div style="border:1px solid var(--border);border-radius:var(--radius-md);padding:14px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div class="pl-info">${plBadge(p.id, true)}<strong>${esc(p.name)}</strong></div>
              <span class="pl-mode ${adapters?.[p.id]?.configured ? 'live' : ''}">${adapters?.[p.id]?.configured ? 'LIVE' : 'DEMO'}</span>
            </div>
            <div class="subtle mono" style="margin-top:6px">${esc(p.apiType)}</div>
            <p class="muted" style="font-size:12.5px;margin:8px 0 0">${esc(p.caveat)}</p>
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="card section-gap">
      <div class="card-header">
        <div>
          <h2 class="card-title">Security &amp; Action Audit Log</h2>
          <p class="card-desc">Immutable timeline of autopilot actions, permission changes &amp; kill switch events.</p>
        </div>
      </div>
      <div class="audit-list">
        ${audit
          .slice(0, 15)
          .map(
            (a) => `
          <div class="audit-row">
            <div>
              <span class="tag ${a.level === 'critical' ? 'danger' : a.level === 'warn' ? 'warn' : 'ok'}" style="margin-right:6px">${esc(a.actor)}</span>
              <span>${esc(a.action)}</span>
            </div>
            <span class="subtle" style="white-space:nowrap">${fmtTime(a.at)}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

// ── Bind dynamic events inside the active view ────────────────────────────────
function bindViewEvents() {
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.onclick = () => setView(btn.dataset.goto);
  });

  document.getElementById('overviewSimBtn')?.addEventListener('click', openSim);
  document.getElementById('inboxSimBtn')?.addEventListener('click', openSim);

  document.querySelectorAll('[data-inbox-filter]').forEach((btn) => {
    btn.onclick = () => {
      app.inboxFilter = btn.dataset.inboxFilter;
      renderView();
    };
  });

  document.querySelectorAll('[data-approve-msg]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/inbox/${btn.dataset.approveMsg}/approve`, { method: 'POST', body: JSON.stringify({}) });
      await refreshState(true);
      toast('Reply approved & sent');
    };
  });

  document.querySelectorAll('[data-send-reply]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.sendReply;
      const text = document.getElementById(`replyDraft_${id}`)?.value || '';
      try {
        await api(`/api/inbox/${id}/reply`, { method: 'POST', body: JSON.stringify({ text }) });
        await refreshState(true);
        toast('Reply sent');
      } catch (err) {
        toast(err.message, 'danger');
      }
    };
  });

  document.querySelectorAll('[data-dismiss-msg]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/inbox/${btn.dataset.dismissMsg}/dismiss`, { method: 'POST', body: JSON.stringify({}) });
      await refreshState(true);
      toast('Message dismissed');
    };
  });

  // Permissions
  document.querySelectorAll('[data-req-perm]').forEach((btn) => {
    btn.onclick = () => requestDevicePermission(btn.dataset.reqPerm);
  });
  document.querySelectorAll('[data-deny-perm]').forEach((btn) => {
    btn.onclick = () => setPermissionStatus(btn.dataset.denyPerm, 'denied');
  });
  document.querySelectorAll('[data-toggle-scope]').forEach((chk) => {
    chk.onchange = () => setPermissionStatus(chk.dataset.toggleScope, chk.checked ? 'granted' : 'denied');
  });

  document.getElementById('safetyKillSwitchBtn')?.addEventListener('click', () => {
    toggleKillSwitch(!app.state.agent.enabled, 'Safety room master switch');
  });

  document.getElementById('tgConnectForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const r = await api('/api/connections/telegram/test', {
        method: 'POST',
        body: JSON.stringify({ telegramToken: fd.get('telegramToken'), telegramChatId: fd.get('telegramChatId') }),
      });
      await refreshState(true);
      toast(`Telegram connected LIVE (${r.bot})!`);
    } catch (err) { toast(err.message, 'danger'); }
  });

  const runTgSync = async () => {
    try {
      const r = await api('/api/connections/telegram/sync', { method: 'POST', body: '{}' });
      await refreshState(true);
      toast(r.added > 0 ? `Pulled ${r.added} real Telegram message(s)!` : 'Synced — no new Telegram messages yet.');
    } catch (err) { toast(err.message, 'danger'); }
  };
  document.getElementById('tgSyncBtn')?.addEventListener('click', runTgSync);
  document.getElementById('inboxTgSyncBtn')?.addEventListener('click', runTgSync);

  document.getElementById('geminiConnectForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/connections/gemini/test', { method: 'POST', body: JSON.stringify({ geminiKey: fd.get('geminiKey') }) });
      await refreshState(true);
      toast('Gemini AI connected LIVE for Personal Chat!');
    } catch (err) { toast(err.message, 'danger'); }
  });

  document.getElementById('serverConnectForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/connections/server/test', {
        method: 'POST',
        body: JSON.stringify({ serverUrl: fd.get('serverUrl'), adminToken: fd.get('adminToken') }),
      });
      await refreshState(true);
      toast('Connected to live Relay backend!');
    } catch (err) { toast(err.message, 'danger'); }
  });

  document.getElementById('clearLiveCfgBtn')?.addEventListener('click', async () => {
    await api('/api/connections/clear', { method: 'POST', body: '{}' });
    await refreshState(true);
    toast('Cleared local API keys — back in Demo Mode.');
  });

  document.getElementById('resetDemoBtn')?.addEventListener('click', async () => {
    await api('/api/demo/reset', { method: 'POST' });
    await refreshState(true);
    toast('Demo data restored');
  });

  // Chat
  const chatMessages = document.getElementById('chatMessages');
  if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;

  document.querySelectorAll('[data-chat-cmd]').forEach((btn) => {
    btn.onclick = () => submitChat(btn.dataset.chatCmd);
  });

  document.getElementById('chatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const val = input.value.trim();
    if (!val) return;
    input.value = '';
    submitChat(val);
  });

  document.getElementById('voiceMicBtn')?.addEventListener('click', startVoiceInput);

  // Content Studio
  document.getElementById('mediaUploadInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await api('/api/upload', { method: 'POST', body: JSON.stringify({ dataUrl: reader.result }) });
        app.uploadedMediaUrl = res.url;
        const preview = document.getElementById('mediaPreviewImg');
        if (preview) preview.src = res.url;
        toast('Photo uploaded to Content Studio');
      } catch (err) {
        toast(err.message, 'danger');
      }
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('postForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const platforms = fd.getAll('platforms');
    await api('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        title: fd.get('title'),
        caption: fd.get('caption'),
        status: fd.get('status'),
        platforms,
        mediaUrl: app.uploadedMediaUrl,
      }),
    });
    await refreshState(true);
    toast('Post created with tailored platform variants');
  });

  document.querySelectorAll('[data-var-post]').forEach((btn) => {
    btn.onclick = () => {
      app.variantSelections[btn.dataset.varPost] = btn.dataset.varPlat;
      renderView();
    };
  });

  document.querySelectorAll('[data-publish-post]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/api/posts/${btn.dataset.publishPost}/publish`, { method: 'POST' });
        await refreshState(true);
        toast('Published across selected platforms');
      } catch (err) {
        toast(err.message, 'danger');
      }
    };
  });

  document.querySelectorAll('[data-repurpose-post]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/posts/${btn.dataset.repurposePost}/repurpose`, { method: 'POST' });
      await refreshState(true);
      toast('Platform variants refreshed');
    };
  });

  document.querySelectorAll('[data-delete-post]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/posts/${btn.dataset.deletePost}/delete`, { method: 'POST' });
      await refreshState(true);
      toast('Post deleted');
    };
  });

  // Rules
  document.querySelectorAll('[data-toggle-rule]').forEach((chk) => {
    chk.onchange = async () => {
      await api(`/api/rules/${chk.dataset.toggleRule}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: chk.checked }),
      });
      await refreshState(true);
      toast(chk.checked ? 'Rule enabled' : 'Rule paused');
    };
  });

  document.querySelectorAll('[data-del-rule]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/rules/${btn.dataset.delRule}`, { method: 'DELETE' });
      await refreshState(true);
      toast('Rule removed');
    };
  });

  document.getElementById('guardrailsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/agent/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        mode: fd.get('mode'),
        minConfidence: Number(fd.get('minConfidence')),
        maxActionsPerHour: Number(fd.get('maxActionsPerHour')),
      }),
    });
    await refreshState(true);
    toast('Guardrails updated');
  });

  document.getElementById('ruleForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/rules', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        eventType: fd.get('eventType'),
        action: fd.get('action'),
        keywords: fd.get('keywords'),
        platforms: fd.getAll('platforms'),
      }),
    });
    await refreshState(true);
    toast('New autopilot rule added');
  });

  // Playlists
  document.getElementById('playlistForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ title: fd.get('title'), description: fd.get('description') }),
    });
    await refreshState(true);
    toast('Playlist created');
  });

  document.querySelectorAll('.add-track-form').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      await api(`/api/playlists/${form.dataset.playlistId}/tracks`, {
        method: 'POST',
        body: JSON.stringify({ title: fd.get('title'), artist: fd.get('artist') || 'Unknown Artist' }),
      });
      await refreshState(true);
      toast('Track added & queued for YT Music sync');
    };
  });

  document.querySelectorAll('[data-del-track]').forEach((btn) => {
    btn.onclick = async () => {
      const [plId, trkId] = btn.dataset.delTrack.split('::');
      await api(`/api/playlists/${plId}/tracks/${trkId}`, { method: 'DELETE' });
      await refreshState(true);
      toast('Track removed');
    };
  });
}

async function submitChat(text) {
  try {
    await api('/api/chat', { method: 'POST', body: JSON.stringify({ text, source: 'web' }) });
    await refreshState(true);
  } catch (err) {
    toast(err.message, 'danger');
  }
}

function startVoiceInput() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    toast('Voice recognition requires Chrome/Safari with microphone permission.');
    requestDevicePermission('device.microphone');
    return;
  }
  if (app.isRecording && app.recognition) {
    app.recognition.stop();
    app.isRecording = false;
    renderView();
    return;
  }
  const rec = new SpeechRec();
  app.recognition = rec;
  rec.lang = 'en-IN';
  rec.interimResults = false;
  rec.onstart = () => {
    app.isRecording = true;
    renderView();
  };
  rec.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript;
    if (transcript) submitChat(transcript);
  };
  rec.onerror = () => {
    app.isRecording = false;
    toast('Microphone permission denied or no speech detected.', 'danger');
    renderView();
  };
  rec.onend = () => {
    app.isRecording = false;
    renderView();
  };
  rec.start();
}

// ── Simulator Modal ───────────────────────────────────────────────────────────
function openSim() {
  document.getElementById('simModal').hidden = false;
}
function closeSim() {
  document.getElementById('simModal').hidden = true;
}

// ── Global Bindings & Live SSE Sync ───────────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem('relay_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('themeLabel').textContent = saved === 'dark' ? 'Light theme' : 'Dark theme';
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('relay_theme', next);
  document.getElementById('themeLabel').textContent = next === 'dark' ? 'Light theme' : 'Dark theme';
}

function connectEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (evt) => {
    try {
      const payload = JSON.parse(evt.data);
      if (['kill_switch', 'inbox_updated', 'posts_updated', 'chat_updated', 'permissions_updated', 'playlists_updated', 'reset', 'settings_updated'].includes(payload.event)) {
        refreshState(true);
      }
    } catch {
      // ignore pings
    }
  };
}

function boot() {
  initTheme();

  // Navigation
  document.querySelectorAll('#desktopNav [data-view], #mobileNav [data-view], #mobileMoreSheet [data-view]').forEach((btn) => {
    btn.onclick = () => setView(btn.dataset.view);
  });

  // Kill Switch buttons
  document.getElementById('masterKillSwitch').onclick = () => toggleKillSwitch(!app.state?.agent.enabled);
  document.getElementById('bannerResumeBtn').onclick = () => toggleKillSwitch(true, 'Resumed from paused banner');

  // Keyboard shortcut Ctrl/Cmd + Shift + K
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleKillSwitch(!app.state?.agent.enabled, 'Keyboard shortcut Cmd/Ctrl+Shift+K');
    }
  });

  // Theme & Mobile Drawer
  document.getElementById('themeToggle').onclick = toggleTheme;
  document.getElementById('mobileThemeBtn').onclick = () => {
    toggleTheme();
    document.getElementById('mobileMoreSheet').hidden = true;
  };
  document.getElementById('mobileMoreBtn').onclick = () => {
    document.getElementById('mobileMoreSheet').hidden = false;
  };
  document.getElementById('closeMoreSheet').onclick = () => {
    document.getElementById('mobileMoreSheet').hidden = true;
  };
  document.getElementById('mobileMoreSheet').onclick = (e) => {
    if (e.target.id === 'mobileMoreSheet') document.getElementById('mobileMoreSheet').hidden = true;
  };

  // Simulator
  document.getElementById('openSimModal').onclick = openSim;
  document.getElementById('mobileSimBtn').onclick = () => {
    document.getElementById('mobileMoreSheet').hidden = true;
    openSim();
  };
  document.getElementById('closeSimModal').onclick = closeSim;
  document.getElementById('cancelSimBtn').onclick = closeSim;
  document.getElementById('simPreset').onchange = (e) => {
    const form = document.getElementById('simForm');
    const presets = {
      faq: { platform: 'whatsapp', type: 'dm', sender: 'Riya Shah', text: 'Hey! What time is the live Q&A this Saturday in IST?' },
      gear: { platform: 'instagram', type: 'comment', sender: 'dev.studio', text: 'Nice lighting! Which mic and headphones are you using?' },
      playlist: { platform: 'youtube', type: 'comment', sender: 'Samir Rao', text: 'Could you add track #4 to your YouTube Music focus playlist?' },
      sponsor: { platform: 'instagram', type: 'dm', sender: 'Elena · Brand Co', text: 'Hi, we have a paid sponsorship collab budget for next month.' },
      spam: { platform: 'facebook', type: 'comment', sender: 'PromoBot99', text: 'FREE crypto signals click here bit.ly/scam-offer' },
    };
    const p = presets[e.target.value];
    if (!p) return;
    form.platform.value = p.platform;
    form.type.value = p.type;
    form.sender.value = p.sender;
    form.text.value = p.text;
  };
  document.getElementById('simForm').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await api('/api/simulate/incoming', {
      method: 'POST',
      body: JSON.stringify({
        platform: fd.get('platform'),
        type: fd.get('type'),
        sender: fd.get('sender'),
        text: fd.get('text'),
      }),
    });
    closeSim();
    await refreshState(true);
    toast(`Simulated event → ${res.message.status.replace(/_/g, ' ').toUpperCase()}`, res.message.status === 'paused_by_killswitch' ? 'danger' : 'default');
  };

  // PWA Service Worker + Install prompt
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    app.deferredInstallPrompt = e;
    document.getElementById('installPwaBtn').hidden = false;
  });
  document.getElementById('installPwaBtn').onclick = async () => {
    if (!app.deferredInstallPrompt) return;
    app.deferredInstallPrompt.prompt();
    await app.deferredInstallPrompt.userChoice;
    app.deferredInstallPrompt = null;
    document.getElementById('installPwaBtn').hidden = true;
  };

  refreshState(true)
    .then(connectEvents)
    .catch((err) => {
      document.getElementById('mainContent').innerHTML = `<div class="card"><strong>Could not connect to Relay server.</strong><p class="muted">${esc(err.message)}</p></div>`;
    });
}

boot();

window.addEventListener('relay-state-changed', () => refreshState(true));
