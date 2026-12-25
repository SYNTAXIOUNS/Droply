import { randomToken } from './crypto.js';
import type { OAuthTokenBundle } from '@droply/contracts';
import type { ServerConfig } from './config.js';

export const MAX_PILOT_BYTES = 50 * 1024 * 1024;
const UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
const UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

export function pilotOrigin(config: ServerConfig, origin: string | undefined): string | undefined {
  if (!config.youtubePilot || config.nodeEnv === 'production' || !origin || !config.corsOrigins.includes(origin)) return;
  if (origin === 'http://tauri.localhost') return origin;
  try {
    const url = new URL(origin);
    if (url.origin === origin && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)) return origin;
  } catch { /* Not a browser origin. */ }
}

export class PilotError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

export class YouTubePilotSessions {
  private readonly sessions = new Map<string, { origin: string; expiresAt: number; accessToken: string; busy: boolean }>();

  connect(bundle: OAuthTokenBundle, origin: string) {
    if (bundle.platform !== 'youtube' || !bundle.scopes.includes(UPLOAD_SCOPE) || !bundle.accessToken || !bundle.providerUserId) {
      throw new PilotError('PILOT_SCOPE', 'Izin upload YouTube belum diberikan. Hubungkan kembali akun.');
    }
    const now = Date.now();
    for (const [id, session] of this.sessions) if (session.expiresAt <= now && !session.busy) this.sessions.delete(id);
    if (this.sessions.size >= 32) throw new PilotError('PILOT_BUSY', 'Slot sesi uji penuh. Putuskan sesi yang tidak dipakai.');
    const sessionId = randomToken(32);
    const expiresAt = now + Math.min(3600, bundle.expiresInSec) * 1000;
    if (!Number.isFinite(expiresAt) || expiresAt <= now) throw new PilotError('PILOT_SESSION_EXPIRED', 'Sesi YouTube sudah habis.');
    this.sessions.set(sessionId, { origin, expiresAt, accessToken: bundle.accessToken, busy: false });
    return { sessionId, expiresAt, channel: { id: bundle.providerUserId, name: bundle.displayName, handle: bundle.handle } };
  }

  get(id: string, origin: string) {
    const session = this.sessions.get(id);
    if (session?.origin === origin && session.expiresAt > Date.now()) return session;
  }

  disconnect(id: string, origin: string) {
    const session = this.sessions.get(id);
    if (session?.origin === origin && !session.busy) this.sessions.delete(id);
  }
}

function sessionUrl(value: string | null): URL {
  try {
    const url = new URL(value ?? '');
    if (url.origin === 'https://www.googleapis.com' && url.pathname === '/upload/youtube/v3/videos' && !url.username && !url.password) return url;
  } catch { /* Reject anything that is not an official upload URL. */ }
  throw new PilotError('PILOT_SESSION_INVALID', 'YouTube tidak mengembalikan sesi upload yang valid.');
}

export async function uploadPrivateVideo(input: {
  file: Blob; title: string; description: string; madeForKids: boolean; accessToken: string; signal?: AbortSignal;
}, fetcher: typeof fetch = fetch) {
  const mime = input.file.type;
  const signal = input.signal ?? AbortSignal.timeout(180_000);
  if (!['video/mp4', 'video/quicktime'].includes(mime) || input.file.size < 1 || input.file.size > MAX_PILOT_BYTES) {
    throw new PilotError('PILOT_BAD_MEDIA', 'Pilih video MP4 atau MOV dengan ukuran maksimal 50 MB.');
  }
  const title = input.title.trim();
  if (!title || Array.from(title).length > 100 || Buffer.byteLength(input.description) > 5000 || /[<>]/.test(title + input.description)) {
    throw new PilotError('PILOT_BAD_METADATA', 'Periksa judul dan deskripsi. YouTube tidak menerima tanda < atau >.');
  }
  const authorization = `Bearer ${input.accessToken}`;
  let init: Response;
  try {
    init = await fetcher(UPLOAD_ENDPOINT, {
      method: 'POST', signal, redirect: 'error',
      headers: { Authorization: authorization, 'Content-Type': 'application/json; charset=utf-8',
        'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(input.file.size) },
      body: JSON.stringify({ snippet: { title, description: input.description, categoryId: '22' },
        status: { privacyStatus: 'private', selfDeclaredMadeForKids: input.madeForKids } })
    });
  } catch { throw new PilotError('PILOT_INIT_FAILED', 'Sesi upload tidak bisa dibuka. Belum ada byte video yang dikirim.'); }
  if (!init.ok) {
    await init.body?.cancel();
    if (init.status === 401) throw new PilotError('PILOT_SESSION_EXPIRED', 'Sesi YouTube tidak berlaku. Hubungkan kembali akun.');
    throw new PilotError('PILOT_INIT_FAILED', `YouTube menolak permintaan upload (HTTP ${init.status}). Periksa izin, kuota, dan pengaturan Google Cloud.`);
  }
  const url = sessionUrl(init.headers.get('Location'));
  await init.body?.cancel();
  try {
    const upload = await fetcher(url, {
      method: 'PUT', signal, redirect: 'error',
      headers: { Authorization: authorization, 'Content-Type': mime, 'Content-Length': String(input.file.size),
        'Content-Range': `bytes 0-${input.file.size - 1}/${input.file.size}` }, body: input.file
    });
    if (!upload.ok) { await upload.body?.cancel(); throw new Error(); }
    const data = await upload.json() as { id?: string; status?: { privacyStatus?: string } };
    if (!data?.id || !/^[A-Za-z0-9_-]{11}$/.test(data.id) || data.status?.privacyStatus !== 'private') throw new Error();
    return { videoId: data.id };
  } catch {
    throw new PilotError('LIVE_STATUS_UNKNOWN', 'Status upload belum pasti. Periksa YouTube Studio sebelum mencoba lagi.');
  }
}
