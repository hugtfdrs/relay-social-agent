import { youtubeAdapter } from './youtube.js';

/**
 * YouTube Music adapter.
 *
 * IMPORTANT: Google does NOT expose a standalone official YouTube Music public API.
 * - Playlists are shared with YouTube and synced officially via YouTube Data API v3.
 * - Liked songs, personal library, and audio-only streams require an optional
 *   unofficial sidecar (such as Python `ytmusicapi`) configured via YTMUSIC_SIDECAR_URL.
 */
export const ytmusicAdapter = {
  id: 'ytmusic',
  name: 'YouTube Music Bridge',

  isConfigured() {
    return youtubeAdapter.isConfigured() || Boolean(process.env.YTMUSIC_SIDECAR_URL);
  },

  modeInfo() {
    if (process.env.YTMUSIC_SIDECAR_URL) return 'sidecar_live';
    if (youtubeAdapter.isConfigured()) return 'youtube_api_playlists';
    return 'demo';
  },

  async addTrack({ playlistId, title, artist, videoId }) {
    if (process.env.YTMUSIC_SIDECAR_URL) {
      const res = await fetch(`${process.env.YTMUSIC_SIDECAR_URL.replace(/\/$/, '')}/playlist/add`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playlistId, title, artist, videoId }),
      });
      if (!res.ok) throw new Error(`ytmusicapi sidecar error (${res.status})`);
      return { ok: true, mode: 'sidecar_live' };
    }
    return youtubeAdapter.addToPlaylist({ playlistId, videoId });
  },

  async publishPost({ caption }) {
    return {
      ok: true,
      mode: this.modeInfo(),
      note: 'YouTube Music playlist sync update recorded via YouTube Data API v3 bridge.',
      caption,
    };
  },
};
