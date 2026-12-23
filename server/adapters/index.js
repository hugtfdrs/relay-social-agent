import { telegramAdapter } from './telegram.js';
import { whatsappAdapter, instagramAdapter, facebookAdapter } from './meta.js';
import { youtubeAdapter } from './youtube.js';
import { ytmusicAdapter } from './ytmusic.js';

export const adapters = {
  telegram: telegramAdapter,
  whatsapp: whatsappAdapter,
  instagram: instagramAdapter,
  facebook: facebookAdapter,
  youtube: youtubeAdapter,
  ytmusic: ytmusicAdapter,
};

export function getAdapterStatuses() {
  return Object.fromEntries(
    Object.entries(adapters).map(([id, adapter]) => [
      id,
      {
        id,
        name: adapter.name,
        configured: adapter.isConfigured(),
        mode: adapter.isConfigured() ? 'live' : 'demo',
      },
    ])
  );
}
