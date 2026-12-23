import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Loads key=value pairs from .env without overriding already-set process.env variables.
 */
export function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

export function getEnvSummary() {
  const has = (k) => Boolean(process.env[k] && process.env[k].trim());
  return {
    aiProvider: process.env.AI_PROVIDER || (has('GEMINI_API_KEY') ? 'gemini' : has('OPENAI_API_KEY') ? 'openai' : 'local'),
    hasGeminiKey: has('GEMINI_API_KEY'),
    hasOpenAIKey: has('OPENAI_API_KEY'),
    hasAdminToken: has('RELAY_ADMIN_TOKEN'),
    platforms: {
      telegram: has('TELEGRAM_BOT_TOKEN'),
      whatsapp: has('WHATSAPP_ACCESS_TOKEN') && has('WHATSAPP_PHONE_NUMBER_ID'),
      instagram: has('INSTAGRAM_ACCESS_TOKEN') && has('INSTAGRAM_IG_USER_ID'),
      facebook: has('FACEBOOK_PAGE_ACCESS_TOKEN') && has('FACEBOOK_PAGE_ID'),
      youtube: has('YOUTUBE_ACCESS_TOKEN') || has('YOUTUBE_API_KEY'),
      ytmusic: has('YOUTUBE_ACCESS_TOKEN') || has('YTMUSIC_SIDECAR_URL'),
    },
    hasYtMusicSidecar: has('YTMUSIC_SIDECAR_URL'),
  };
}
