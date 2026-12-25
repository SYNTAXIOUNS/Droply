import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { html } from 'hono/html';
import { bodyLimit } from 'hono/body-limit';
import { MAX_PILOT_BYTES, pilotOrigin, PilotError, uploadPrivateVideo, YouTubePilotSessions } from './youtubePilot.js';
import { z } from 'zod';
import {
  PLATFORMS,
  type ApiErrorPayload,
  type LicenseResponse,
  type OAuthTokenBundle,
  type Platform
} from '@droply/contracts';
import {
  AiServiceError,
  generateAiCaptions,
  getAiStatus,
  rewriteAiCaption
} from './ai.js';
import type { ServerConfig } from './config.js';
import {
  decryptJson,
  encryptJson,
  hashLicenseKey,
  randomToken,
  signLeaseToken,
  verifyPkceS256
} from './crypto.js';
import {
  buildAuthorizationPlan,
  exchangeCodeWithProvider,
  ProviderConfigError,
  refreshProviderToken
} from './providers.js';
import type { ServerStore } from './store.js';

const PLATFORM_SCHEMA = z.enum(PLATFORMS as [Platform, ...Platform[]]);

const START_AUTH_SCHEMA = z.object({
  codeChallenge: z.string().min(43).max(128),
  codeChallengeMethod: z.literal('S256'),
  state: z.string().min(16).max(128),
  redirectMode: z.enum(['deep_link', 'loopback', 'web_callback', 'windows_callback']).optional().default('deep_link'),
  loopbackPort: z.number().int().min(1024).max(65535).optional()
});

const EXCHANGE_SCHEMA = z.object({
  handoffCode: z.string().min(16).max(256),
  codeVerifier: z.string().min(43).max(128),
  state: z.string().min(16).max(128)
});

const REFRESH_SCHEMA = z.object({
  refreshToken: z.string().min(8).max(4096)
});

const LICENSE_ACTIVATE_SCHEMA = z.object({
  licenseKey: z.string().min(6).max(128),
  deviceId: z.string().min(6).max(128),
  deviceName: z.string().min(1).max(80)
});

const LICENSE_VERIFY_SCHEMA = z.object({
  licenseKey: z.string().min(6).max(128),
  deviceId: z.string().min(6).max(128)
});

const AI_TONE_SCHEMA = z.enum(['santai', 'edukatif', 'profesional', 'soft_sell', 'storytelling']);

const AI_CAPTION_SCHEMA = z.object({
  topic: z.string().min(3).max(600),
  platforms: z.array(PLATFORM_SCHEMA).min(1).max(3),
  tone: AI_TONE_SCHEMA.default('santai'),
  language: z.enum(['id', 'en']).optional().default('id'),
  niche: z.string().max(120).optional(),
  targetAudience: z.string().max(160).optional(),
  callToAction: z.string().max(160).optional(),
  videoFileName: z.string().max(180).optional(),
  durationSec: z.number().min(0).max(3600).optional(),
  model: z.string().max(80).optional()
});

const AI_REWRITE_SCHEMA = z.object({
  text: z.string().min(3).max(3000),
  tone: AI_TONE_SCHEMA.default('santai'),
  platform: PLATFORM_SCHEMA.optional(),
  language: z.enum(['id', 'en']).optional().default('id'),
  instruction: z.string().max(300).optional(),
  model: z.string().max(80).optional()
});

const OAUTH_TX_TTL_MS = 10 * 60 * 1000;
const HANDOFF_TTL_MS = 2 * 60 * 1000;
const LICENSE_LEASE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function jsonError(code: string, message: string, retryable = false): ApiErrorPayload {
  return { code, message, retryable };
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return async (c: { req: { header: (k: string) => string | undefined }; json: (d: unknown, s: number) => Response }, next: () => Promise<void>) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
      c.req.header('x-real-ip') ??
      'local';
    const now = Date.now();
    const hits = (buckets.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      return c.json(
        jsonError('RATE_LIMITED', 'Terlalu banyak permintaan. Coba lagi sebentar ya.', true),
        429
      );
    }
    hits.push(now);
    buckets.set(ip, hits);
    await next();
  };
}

export function createApp(config: ServerConfig, store: ServerStore) {
  const app = new Hono();
  const pilot = new YouTubePilotSessions();

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return config.corsOrigins[0] ?? '*';
        return config.corsOrigins.includes(origin) ? origin : '';
      },
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization']
    })
  );

  app.use('/auth/*', createRateLimiter(30, 60_000));
  app.use('/auth/*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json(jsonError('BODY_TOO_LARGE', 'Permintaan OAuth terlalu besar.'), 413) }));
  app.use('/pilot/*', async (c, next) => {
    if (!pilotOrigin(config, c.req.header('Origin'))) return c.json(jsonError('PILOT_DISABLED', 'Pilot YouTube hanya tersedia di browser lokal yang diizinkan.'), 403);
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.post('/pilot/youtube/disconnect', (c) => {
    pilot.disconnect(c.req.header('Authorization')?.replace(/^Bearer /, '') ?? '', c.req.header('Origin')!);
    return c.json({ disconnected: true });
  });
  app.post('/pilot/youtube/upload', async (c) => {
    if (c.req.header('Origin') === 'http://tauri.localhost') return c.json(jsonError('CONNECT_ONLY', 'Build Windows ini hanya untuk uji koneksi.'), 403);
    const session = pilot.get(c.req.header('Authorization')?.replace(/^Bearer /, '') ?? '', c.req.header('Origin')!);
    if (!session) return c.json(jsonError('PILOT_SESSION_EXPIRED', 'Hubungkan kembali akun YouTube.'), 401);
    if (session.busy) return c.json(jsonError('PILOT_BUSY', 'Satu upload sudah berjalan.'), 409);
    session.busy = true;
    try {
      return await bodyLimit({ maxSize: MAX_PILOT_BYTES + 64 * 1024,
        onError: (ctx) => ctx.json(jsonError('PILOT_BAD_MEDIA', 'Ukuran video melebihi batas pilot 50 MB.'), 413)
      })(c, async () => {
        const form = await c.req.formData().catch(() => null);
        const file = form?.get('video');
        const title = form?.get('title');
        const description = form?.get('description');
        const madeForKids = form?.get('madeForKids');
        if (!(file instanceof Blob) || typeof title !== 'string' || typeof description !== 'string' || (madeForKids !== 'true' && madeForKids !== 'false')) {
          c.res = c.json(jsonError('PILOT_BAD_METADATA', 'Data video atau pilihan audiens belum lengkap.'), 400);
          return;
        }
        try {
          const result = await uploadPrivateVideo({ file, title, description, madeForKids: madeForKids === 'true', accessToken: session.accessToken });
          c.res = c.json(result, 201);
        } catch (err) {
          if (!(err instanceof PilotError)) throw err;
          c.res = c.json(jsonError(err.code, err.message), err.code === 'LIVE_STATUS_UNKNOWN' ? 502 : 400);
        }
      });
    } finally {
      session.busy = false;
    }
  });
  app.use('/license/*', createRateLimiter(30, 60_000));
  app.use('/ai/*', createRateLimiter(20, 60_000));

  app.onError((err, c) => {
    console.error('[droply-server] unhandled error:', err.message);
    return c.json(
      jsonError('INTERNAL_ERROR', 'Terjadi kendala pada server Droply.', true),
      500
    );
  });

  app.get('/health', (c) =>
    c.json({
      ok: true,
      service: 'droply-server',
      version: '0.1.0',
      youtubePilot: Boolean(pilotOrigin(config, c.req.header('Origin')) && config.google.clientId && config.google.clientSecret),
      providers: {
        youtube: Boolean(config.google.clientId && config.google.clientSecret),
        instagram: Boolean(config.meta.appId && config.meta.appSecret),
        tiktok: Boolean(config.tiktok.clientKey && config.tiktok.clientSecret)
      },
      ai: {
        enabled: Boolean(config.classai.apiKey),
        provider: 'classai',
        defaultModel: config.classai.defaultModel
      }
    })
  );

  // ==========================================
  // ClassAI Router AI Proxy Endpoints
  // ==========================================

  app.get('/ai/status', (c) => c.json(getAiStatus(config)));

  app.post('/ai/captions', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = AI_CAPTION_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(
        jsonError('INVALID_REQUEST', 'Isi topik video minimal 3 karakter dan pilih minimal 1 platform.'),
        400
      );
    }

    try {
      const result = await generateAiCaptions(config, parsed.data);
      return c.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        return c.json(jsonError(err.code, err.message, err.retryable), err.status);
      }
      throw err;
    }
  });

  app.post('/ai/rewrite', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = AI_REWRITE_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(
        jsonError('INVALID_REQUEST', 'Teks caption minimal 3 karakter wajib diisi.'),
        400
      );
    }

    try {
      const result = await rewriteAiCaption(config, parsed.data);
      return c.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        return c.json(jsonError(err.code, err.message, err.retryable), err.status);
      }
      throw err;
    }
  });

  app.post('/auth/:platform/start', async (c) => {
    const platformParsed = PLATFORM_SCHEMA.safeParse(c.req.param('platform'));
    if (!platformParsed.success) {
      return c.json(jsonError('INVALID_PLATFORM', 'Platform tidak didukung.'), 400);
    }
    const platform = platformParsed.data;
    const body = await c.req.json().catch(() => null);
    const parsed = START_AUTH_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(
        jsonError('INVALID_REQUEST', 'Parameter PKCE/state tidak valid untuk memulai OAuth.'),
        400
      );
    }
    if (parsed.data.redirectMode === 'loopback' && !parsed.data.loopbackPort) {
      return c.json(
        jsonError('MISSING_LOOPBACK_PORT', 'loopbackPort wajib diisi jika memakai mode loopback.'),
        400
      );
    }

    const desktopPilot = parsed.data.redirectMode === 'windows_callback';
    const isPilot = desktopPilot || parsed.data.redirectMode === 'web_callback';
    const webOrigin = isPilot ? pilotOrigin(config, c.req.header('Origin')) : undefined;
    if (isPilot && (!webOrigin || (webOrigin === 'http://tauri.localhost') !== desktopPilot || platform !== 'youtube' || !config.google.clientSecret)) {
      return c.json(jsonError('PILOT_DISABLED', 'Pilot YouTube belum diaktifkan untuk origin ini.'), 403);
    }
    const providerState = randomToken(24);
    let plan;
    try {
      plan = buildAuthorizationPlan(platform, config, providerState);
    } catch (err) {
      if (err instanceof ProviderConfigError) {
        return c.json(jsonError('PROVIDER_NOT_CONFIGURED', err.message), 503);
      }
      throw err;
    }

    const transactionId = randomToken(16);
    const expiresAt = Date.now() + OAUTH_TX_TTL_MS;
    store.saveTransaction({
      id: transactionId,
      platform,
      desktopState: parsed.data.state,
      desktopCodeChallenge: parsed.data.codeChallenge,
      providerState,
      providerCodeVerifier: plan.providerCodeVerifier,
      redirectMode: parsed.data.redirectMode,
      webOrigin,
      loopbackPort: parsed.data.loopbackPort,
      expiresAt
    });

    return c.json({
      transactionId,
      authorizationUrl: plan.authorizationUrl,
      expiresAt
    });
  });

  app.get('/auth/:platform/callback', async (c) => {
    const platformParsed = PLATFORM_SCHEMA.safeParse(c.req.param('platform'));
    if (!platformParsed.success) {
      return c.json(jsonError('INVALID_PLATFORM', 'Platform tidak didukung.'), 400);
    }
    const platform = platformParsed.data;
    const providerState = c.req.query('state');
    const code = c.req.query('code');
    const providerError = c.req.query('error');

    if (!providerState) {
      return c.html(
        '<h2>Droply OAuth</h2><p>Parameter state tidak ditemukan. Silakan ulangi dari aplikasi Droply.</p>',
        400
      );
    }

    const tx = store.consumeTransactionByProviderState(providerState);
    if (!tx || tx.platform !== platform) {
      return c.html(
        '<h2>Droply OAuth</h2><p>Sesi OAuth sudah kedaluwarsa atau pernah digunakan. Silakan ulangi login dari Droply.</p>',
        400
      );
    }

    const redirectBase =
      tx.redirectMode === 'loopback' && tx.loopbackPort
        ? `http://127.0.0.1:${tx.loopbackPort}/callback`
        : config.desktopDeepLink;
    const desktopPilot = tx.redirectMode === 'windows_callback';
    const isPilot = desktopPilot || tx.redirectMode === 'web_callback';
    const webOrigin = isPilot ? pilotOrigin(config, tx.webOrigin) : undefined;
    if (isPilot && (!webOrigin || (webOrigin === 'http://tauri.localhost') !== desktopPilot)) return c.text('Pilot tidak aktif.', 403);
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    const target = new URL(desktopPilot ? 'droply://auth/callback' : webOrigin ? `${webOrigin}/oauth/callback` : redirectBase);
    const returnToApp = () => desktopPilot
      ? c.html(html`<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kembali ke Droply</title><main><h1>Kembali ke Droply</h1><p>Klik tautan lalu izinkan browser membuka Droply untuk menyelesaikan koneksi.</p><p><a href="${target.href}">Buka Droply</a></p></main></html>`)
      : c.redirect(target.toString(), 302);
    target.searchParams.set('platform', platform);
    target.searchParams.set('state', tx.desktopState);

    if (providerError || !code) {
      target.searchParams.set('error', 'access_not_granted');
      return returnToApp();
    }

    try {
      const bundle = await exchangeCodeWithProvider(
        platform,
        config,
        code,
        tx.providerCodeVerifier
      );
      const handoffCode = randomToken(32);
      const encryptedBundle = encryptJson(
        bundle,
        config.tokenEncryptionKey,
        `${handoffCode}:${tx.desktopState}:${platform}`
      );
      store.saveHandoff({
        code: handoffCode,
        transactionId: tx.id,
        platform,
        desktopState: tx.desktopState,
        desktopCodeChallenge: tx.desktopCodeChallenge,
        encryptedBundle,
        webOrigin,
        expiresAt: Date.now() + HANDOFF_TTL_MS
      });

      target.searchParams.set('handoff_code', handoffCode);
      return returnToApp();
    } catch {
      console.warn(`[oauth:${platform}] Provider tidak menyelesaikan koneksi.`);
      target.searchParams.set('error', 'token_exchange_failed');
      return returnToApp();
    }
  });

  app.post('/auth/:platform/exchange', async (c) => {
    const platformParsed = PLATFORM_SCHEMA.safeParse(c.req.param('platform'));
    if (!platformParsed.success) {
      return c.json(jsonError('INVALID_PLATFORM', 'Platform tidak didukung.'), 400);
    }
    const platform = platformParsed.data;
    const body = await c.req.json().catch(() => null);
    const parsed = EXCHANGE_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(jsonError('INVALID_REQUEST', 'Payload exchange tidak valid.'), 400);
    }

    const record = store.getHandoff(parsed.data.handoffCode);
    if (!record || record.platform !== platform || record.desktopState !== parsed.data.state) {
      return c.json(
        jsonError('INVALID_HANDOFF', 'Kode handoff tidak valid atau sudah kedaluwarsa.'),
        401
      );
    }

    if (!verifyPkceS256(parsed.data.codeVerifier, record.desktopCodeChallenge)) {
      return c.json(jsonError('PKCE_MISMATCH', 'Verifikasi PKCE gagal.'), 401);
    }

    if (record.webOrigin && pilotOrigin(config, c.req.header('Origin')) !== record.webOrigin) {
      return c.json(jsonError('PILOT_ORIGIN_MISMATCH', 'Sesi OAuth harus diselesaikan di origin asal.'), 403);
    }
    store.consumeHandoff(record.code);
    c.header('Cache-Control', 'no-store');
    const bundle = decryptJson<OAuthTokenBundle>(
      record.encryptedBundle,
      config.tokenEncryptionKey,
      `${record.code}:${record.desktopState}:${platform}`
    );
    if (record.webOrigin) {
      try { return c.json(pilot.connect(bundle, record.webOrigin)); }
      catch (err) {
        if (err instanceof PilotError) return c.json(jsonError(err.code, err.message), 403);
        throw err;
      }
    }
    return c.json(bundle);
  });

  app.post('/auth/:platform/refresh', async (c) => {
    const platformParsed = PLATFORM_SCHEMA.safeParse(c.req.param('platform'));
    if (!platformParsed.success) {
      return c.json(jsonError('INVALID_PLATFORM', 'Platform tidak didukung.'), 400);
    }
    const platform = platformParsed.data;
    const body = await c.req.json().catch(() => null);
    const parsed = REFRESH_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(jsonError('INVALID_REQUEST', 'refreshToken tidak valid.'), 400);
    }

    try {
      const refreshed = await refreshProviderToken(platform, config, parsed.data.refreshToken);
      return c.json(refreshed);
    } catch (err) {
      return c.json(
        jsonError(
          'REFRESH_FAILED',
          (err as Error).message || 'Gagal memperbarui token. Silakan login ulang.',
          false
        ),
        401
      );
    }
  });

  app.post('/license/activate', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = LICENSE_ACTIVATE_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(
        jsonError('INVALID_REQUEST', 'License key, deviceId, dan deviceName wajib diisi.'),
        400
      );
    }

    const { licenseKey, deviceId, deviceName } = parsed.data;
    const licenseHash = hashLicenseKey(licenseKey);

    return store.withLicenseLock(async () => {
      const license = store.getLicenseByHash(licenseHash);
      if (!license) {
        return c.json(
          jsonError('LICENSE_NOT_FOUND', 'License key tidak ditemukan. Periksa kembali kode kamu.'),
          404
        );
      }
      if (license.status !== 'active') {
        return c.json(
          jsonError(
            'LICENSE_INACTIVE',
            license.status === 'revoked'
              ? 'Lisensi ini telah dicabut.'
              : 'Masa berlaku lisensi telah berakhir.'
          ),
          403
        );
      }

      const now = Date.now();
      const existing = license.devices.find((d) => d.deviceId === deviceId);
      if (existing) {
        existing.deviceName = deviceName;
        existing.lastSeenAt = now;
      } else {
        if (license.devices.length >= license.maxDevices) {
          return c.json(
            jsonError(
              'DEVICE_LIMIT_REACHED',
              `Batas maksimum ${license.maxDevices} perangkat sudah terpakai. Nonaktifkan perangkat lama terlebih dahulu.`
            ),
            409
          );
        }
        license.devices.push({ deviceId, deviceName, activatedAt: now, lastSeenAt: now });
      }

      await store.upsertLicense(license);

      const leaseExpiresAt = now + LICENSE_LEASE_TTL_MS;
      const leaseToken = signLeaseToken(
        {
          licenseHash,
          deviceId,
          plan: license.plan,
          iat: now,
          exp: leaseExpiresAt
        },
        config.licenseSigningSecret
      );

      const response: LicenseResponse = {
        valid: true,
        status: 'active',
        plan: license.plan,
        maskedKey: license.maskedKey,
        maxDevices: license.maxDevices,
        activeDevices: license.devices.length,
        devices: license.devices,
        leaseToken,
        leaseExpiresAt,
        message: 'Lisensi aktif dan perangkat berhasil terhubung!'
      };
      return c.json(response);
    });
  });

  app.post('/license/verify', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = LICENSE_VERIFY_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(jsonError('INVALID_REQUEST', 'licenseKey dan deviceId wajib diisi.'), 400);
    }

    const licenseHash = hashLicenseKey(parsed.data.licenseKey);
    return store.withLicenseLock(async () => {
      const license = store.getLicenseByHash(licenseHash);
      if (!license) {
        return c.json(jsonError('LICENSE_NOT_FOUND', 'License key tidak valid.'), 404);
      }
      const device = license.devices.find((d) => d.deviceId === parsed.data.deviceId);
      if (!device || license.status !== 'active') {
        return c.json(
          jsonError(
            'DEVICE_NOT_ACTIVATED',
            'Perangkat ini belum aktif pada lisensi tersebut.'
          ),
          403
        );
      }
      const now = Date.now();
      device.lastSeenAt = now;
      await store.upsertLicense(license);

      const leaseExpiresAt = now + LICENSE_LEASE_TTL_MS;
      const leaseToken = signLeaseToken(
        {
          licenseHash,
          deviceId: parsed.data.deviceId,
          plan: license.plan,
          iat: now,
          exp: leaseExpiresAt
        },
        config.licenseSigningSecret
      );

      const response: LicenseResponse = {
        valid: true,
        status: 'active',
        plan: license.plan,
        maskedKey: license.maskedKey,
        maxDevices: license.maxDevices,
        activeDevices: license.devices.length,
        devices: license.devices,
        leaseToken,
        leaseExpiresAt
      };
      return c.json(response);
    });
  });

  app.post('/license/deactivate', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = LICENSE_VERIFY_SCHEMA.safeParse(body);
    if (!parsed.success) {
      return c.json(jsonError('INVALID_REQUEST', 'licenseKey dan deviceId wajib diisi.'), 400);
    }

    const licenseHash = hashLicenseKey(parsed.data.licenseKey);
    return store.withLicenseLock(async () => {
      const license = store.getLicenseByHash(licenseHash);
      if (!license) {
        return c.json(jsonError('LICENSE_NOT_FOUND', 'License key tidak valid.'), 404);
      }
      const before = license.devices.length;
      license.devices = license.devices.filter((d) => d.deviceId !== parsed.data.deviceId);
      await store.upsertLicense(license);

      return c.json({
        deactivated: license.devices.length < before,
        activeDevices: license.devices.length,
        maxDevices: license.maxDevices
      });
    });
  });

  return app;
}
