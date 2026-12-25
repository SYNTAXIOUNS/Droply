import crypto from 'node:crypto';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  publicBaseUrl: string;
  corsOrigins: string[];
  desktopDeepLink: string;
  youtubePilot: boolean;
  tokenEncryptionKey: Buffer;
  licenseSigningSecret: string;
  dataFilePath: string;
  demoLicenseKeys: string[];
  google: {
    clientId: string;
    clientSecret: string;
  };
  meta: {
    appId: string;
    appSecret: string;
  };
  tiktok: {
    clientKey: string;
    clientSecret: string;
  };
  classai: {
    baseUrl: string;
    apiKey: string;
    defaultModel: string;
    allowedModels: string[];
    timeoutMs: number;
  };
}

function parseEncryptionKey(raw: string | undefined, isProd: boolean): Buffer {
  if (!raw) {
    if (isProd) {
      throw new Error('TOKEN_ENCRYPTION_KEY wajib di-set pada mode production (64 karakter hex / 32 byte).');
    }
    return crypto.createHash('sha256').update('droply-dev-insecure-encryption-key').digest();
  }
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  const b64 = Buffer.from(trimmed, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  if (isProd) {
    throw new Error('TOKEN_ENCRYPTION_KEY harus berupa 32 byte (64 hex chars atau base64 32 bytes).');
  }
  return crypto.createHash('sha256').update(trimmed).digest();
}

export function loadConfig(): ServerConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const signingSecret = process.env.LICENSE_SIGNING_SECRET?.trim();
  if (isProd && (!signingSecret || signingSecret.length < 32)) {
    throw new Error('LICENSE_SIGNING_SECRET minimal 32 karakter pada mode production.');
  }

  return {
    port: Number(process.env.PORT ?? 8787),
    nodeEnv,
    publicBaseUrl: (process.env.PUBLIC_BASE_URL ?? 'http://localhost:8787').replace(/\/$/, ''),
    corsOrigins: (
      process.env.CORS_ORIGINS ??
      'http://localhost:5173,http://127.0.0.1:5173,tauri://localhost,http://tauri.localhost'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    desktopDeepLink: process.env.DESKTOP_DEEP_LINK ?? 'droply://auth/callback',
    youtubePilot: !isProd && process.env.DROPLY_ENABLE_YOUTUBE_PILOT === 'true',
    tokenEncryptionKey: parseEncryptionKey(process.env.TOKEN_ENCRYPTION_KEY, isProd),
    licenseSigningSecret: signingSecret ?? 'droply-dev-license-signing-secret-do-not-use-in-prod',
    dataFilePath: process.env.DATA_FILE_PATH ?? './data/droply-server.json',
    demoLicenseKeys: (process.env.DEMO_LICENSE_KEYS ?? (isProd ? '' : 'DROPLY-DEV-2026-0001'))
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? ''
    },
    meta: {
      appId: process.env.META_APP_ID?.trim() ?? '',
      appSecret: process.env.META_APP_SECRET?.trim() ?? ''
    },
    tiktok: {
      clientKey: process.env.TIKTOK_CLIENT_KEY?.trim() ?? '',
      clientSecret: process.env.TIKTOK_CLIENT_SECRET?.trim() ?? ''
    },
    classai: {
      baseUrl: (process.env.CLASSAI_BASE_URL ?? 'https://router.classai.id/v1').replace(/\/$/, ''),
      apiKey: process.env.CLASSAI_API_KEY?.trim() ?? '',
      defaultModel: process.env.CLASSAI_DEFAULT_MODEL?.trim() || 'deepseek-v4.1-flash',
      allowedModels: (
        process.env.CLASSAI_ALLOWED_MODELS ??
        'qwen3.7-plus,deepseek-v4.1-flash,glm-5.3-flash,claude-haiku-4.5,gpt-5.6-luna,claude-sonnet-5.5'
      )
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      timeoutMs: Math.max(5000, Math.min(120000, Number(process.env.CLASSAI_TIMEOUT_MS ?? 30000)))
    }
  };
}
