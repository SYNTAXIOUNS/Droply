import { createServerClient } from './serverClient';

const pendingKey = 'droply_youtube_oauth_pending';
export const YOUTUBE_CALLBACK = '/oauth/callback';
export const MAX_PILOT_BYTES = 50 * 1024 * 1024;

export interface YouTubePilotSession {
  sessionId: string;
  expiresAt: number;
  channel: { id: string; name: string; handle: string };
}

export function getLocalPilotUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) &&
      url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password) return url.origin;
  } catch { /* Invalid setting. */ }
  return null;
}

export async function startPilotLogin(serverUrl: string) {
  const result = await createServerClient(serverUrl).startOAuth('youtube', 'web_callback');
  const url = new URL(result.authorizationUrl);
  if (url.origin !== 'https://accounts.google.com') throw new Error('Alamat login Google tidak valid.');
  sessionStorage.setItem(pendingKey, JSON.stringify({ state: result.state, verifier: result.codeVerifier, expiresAt: result.expiresAt, serverUrl }));
  window.location.assign(url.href);
}

export async function finishPilotLogin(serverUrl: string): Promise<YouTubePilotSession | null> {
  if (window.location.pathname !== YOUTUBE_CALLBACK) return null;
  const params = new URLSearchParams(window.location.search);
  window.history.replaceState(null, '', '/');
  const pending = JSON.parse(sessionStorage.getItem(pendingKey) ?? 'null') as {
    state: string; verifier: string; expiresAt: number; serverUrl: string;
  } | null;
  sessionStorage.removeItem(pendingKey);
  const handoffCode = params.get('handoff_code');
  if (!pending || pending.serverUrl !== serverUrl || pending.expiresAt <= Date.now() || pending.state !== params.get('state') ||
    params.get('platform') !== 'youtube' || !handoffCode || params.has('error')) {
    throw new Error('Koneksi YouTube dibatalkan atau sesi login sudah habis. Hubungkan kembali akun.');
  }
  return request<YouTubePilotSession>(`${serverUrl}/auth/youtube/exchange`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handoffCode, state: pending.state, codeVerifier: pending.verifier })
  });
}

class RequestRejected extends Error {
  constructor(message: string, readonly uncertain: boolean) { super(message); }
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(210_000) });
  const data = await res.json() as T & { message?: string; code?: string };
  if (!res.ok) throw new RequestRejected(data?.message ?? 'Permintaan tidak dapat diproses.', res.status >= 500 || data?.code === 'PILOT_BUSY');
  return data;
}

export async function submitPrivateVideo(serverUrl: string, session: YouTubePilotSession, form: FormData) {
  try {
    const data = await request<{ videoId: string }>(`${serverUrl}/pilot/youtube/upload`, {
      method: 'POST', headers: { Authorization: `Bearer ${session.sessionId}` }, body: form
    });
    if (!/^[A-Za-z0-9_-]{11}$/.test(data?.videoId)) throw new Error();
    return data;
  } catch (err) {
    if (err instanceof RequestRejected && !err.uncertain) throw err;
    throw new Error('Status upload belum pasti. Periksa YouTube Studio sebelum mencoba lagi.');
  }
}

export async function disconnectPilot(serverUrl: string, session: YouTubePilotSession) {
  await request(`${serverUrl}/pilot/youtube/disconnect`, { method: 'POST', headers: { Authorization: `Bearer ${session.sessionId}` } });
}
