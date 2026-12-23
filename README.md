# Relay — Personal Social Media Agent

A unified autopilot social media agent for **WhatsApp Business, Instagram, Facebook Pages, YouTube, YouTube Music, and Telegram** — built with three synced interfaces:

1. **Installable Web App (PWA)** — responsive desktop & phone UI (`web/`)
2. **Telegram Bot Controller** — instant phone commands & `/stop` kill switch (`bot/telegram-bot.js`)
3. **React Native / Expo Mobile Companion** — native mobile shell with permissions UI (`mobile/`)

All three connect to the zero-dependency Node.js 22 backend (`server/index.js`), synced in real time via Server-Sent Events (`GET /api/events`) with persistent state saved to `data/state.json`.

---

## Quick Start (Local Demo Mode)

No API keys are required to run and test everything safely right away:

```bash
cd relay-agent
cp .env.example .env
npm start
```

Open **http://localhost:3000** on desktop or your phone (via LAN IP on the same Wi-Fi).

### Key Features Included
- **One-Tap Master Kill Switch (`Turn Off Agent`)**: Present permanently in the top bar (and `Ctrl/Cmd + Shift + K`), inside Personal Chat (`"turn off agent"`), in the Telegram Bot (`/stop`), and in the Expo mobile app. Immediately blocks all autopilot replies, scheduled publishing, and moderation across all 6 platforms.
- **Personal AI Chatbot**: Talk to Relay in text or voice (Web Speech API) to get digests, draft cross-posts, queue songs, request device permissions, simulate incoming messages, or trigger the kill switch. Optional Gemini or OpenAI integration via `.env`.
- **Explicit Device & Action Permissions**: Never accesses hardware silently. Triggers real browser prompts for Microphone, Notifications, Camera, Clipboard, and Geolocation, plus toggleable server-side autopilot scopes and an immutable audit log.
- **Unified Inbox & Autopilot Rules**: Handles DMs and comments across WhatsApp, Instagram, Facebook, YouTube, and Telegram with keyword/intent triggers, confidence thresholds, hourly rate limits, spam auto-hide, and hold-for-approval rules for sponsorships.
- **Content Studio**: Write once, upload media from device/camera, and auto-generate tailored copy variants for Instagram, Facebook, YouTube Shorts, YouTube Music notes, Telegram, and WhatsApp.
- **Music & Playlists (YouTube & YouTube Music Bridge)**: Syncs playlists through the official **YouTube Data API v3**. Honest notice: Google does not provide an official standalone YouTube Music API; liked songs/library require an optional unofficial `ytmusicapi` sidecar (`YTMUSIC_SIDECAR_URL`).
- **Live Simulator**: Click **Simulate incoming** in the sidebar to test FAQ auto-replies, gear questions, playlist requests, sponsorship holds, spam shields, and Kill Switch blocking immediately.

---

## Connecting Live Platform APIs

Edit `.env` (leave any platform blank to keep it in Demo Mode) and restart `npm start`:

| Platform | Required `.env` Keys | Official Notes |
| :--- | :--- | :--- |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Fastest to activate via `@BotFather`. Run `npm run bot` for live long-polling & `/stop`. |
| **WhatsApp Business** | `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Meta Cloud API (1,000 free service replies/mo, then per-message utility fees). |
| **Instagram** | `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_IG_USER_ID` | Requires Business or Creator account + Meta App Review. Uses 2-step container publish. |
| **Facebook Page** | `FACEBOOK_PAGE_ACCESS_TOKEN`, `FACEBOOK_PAGE_ID` | Pages only (no personal profile API). |
| **YouTube** | `YOUTUBE_ACCESS_TOKEN` | Google Cloud OAuth 2.0 + YouTube Data API v3. |
| **YouTube Music** | Uses `YOUTUBE_ACCESS_TOKEN` (playlists) or optional `YTMUSIC_SIDECAR_URL` | Playlists sync officially via YouTube Data API v3. |
| **AI Brain (Optional)** | `AI_PROVIDER=gemini` + `GEMINI_API_KEY` (or `openai` + `OPENAI_API_KEY`) | Falls back to Relay's fast local action engine if blank. |

---

## Running the Telegram Bot Companion

```bash
npm run bot
```

Commands: `/start`, `/stop` (global kill switch), `/resume`, `/status`, `/digest`, or natural language chat.

## Running the Expo Mobile Companion

```bash
cd mobile
npm install
npm start
```

Scan the QR code in Expo Go and update `DEFAULT_SERVER_URL` in `mobile/src/api.js` (or in the app UI) to your computer's LAN IP or deployed HTTPS URL.

## Installing the Web PWA on Your Phone

Open the hosted HTTPS URL (or `localhost` on Android) in Safari (iOS) or Chrome (Android) and choose **Add to Home Screen** / **Install app**.
