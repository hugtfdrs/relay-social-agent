/**
 * YouTube Data API v3 adapter.
 * Handles comment replies, playlist curation, and video/Short publishing hooks.
 */
export const youtubeAdapter = {
  id: 'youtube',
  name: 'YouTube Data API v3',

  isConfigured() {
    return Boolean(process.env.YOUTUBE_ACCESS_TOKEN);
  },

  async sendReply({ parentId, text }) {
    if (!this.isConfigured() || !parentId) {
      return { ok: true, mode: 'demo', messageId: `yt_demo_${Date.now()}` };
    }
    const res = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.YOUTUBE_ACCESS_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        snippet: { parentId, textOriginal: text },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `YouTube comment reply failed (${res.status})`);
    return { ok: true, mode: 'live', messageId: data.id };
  },

  async addToPlaylist({ playlistId, videoId }) {
    if (!this.isConfigured() || !playlistId || !videoId) {
      return { ok: true, mode: 'demo', itemId: `yt_pl_demo_${Date.now()}` };
    }
    const res = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.YOUTUBE_ACCESS_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        snippet: {
          playlistId,
          resourceId: { kind: 'youtube#video', videoId },
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `YouTube playlist add failed (${res.status})`);
    return { ok: true, mode: 'live', itemId: data.id };
  },

  async publishPost({ caption }) {
    if (!this.isConfigured()) {
      return { ok: true, mode: 'demo', postId: `yt_draft_demo_${Date.now()}` };
    }
    return {
      ok: true,
      mode: 'live_metadata_ready',
      note: 'Binary video uploads use resumable upload via youtube.googleapis.com/upload/youtube/v3/videos.',
      caption,
    };
  },
};
