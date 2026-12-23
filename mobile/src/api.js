// Replace with your LAN IP (e.g. http://192.168.1.42:3000) or deployed HTTPS URL.
export const DEFAULT_SERVER_URL = 'http://localhost:3000';

export async function relayApi(baseUrl, path, options = {}) {
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
