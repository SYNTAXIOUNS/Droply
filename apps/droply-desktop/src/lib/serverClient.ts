import type {
  AiCaptionRequest,
  AiCaptionResponse,
  AiRewriteRequest,
  AiRewriteResponse,
  AiStatusResponse,
  ApiErrorPayload,
  LicenseResponse,
  OAuthStartResponse,
  OAuthTokenBundle,
  Platform
} from '@droply/contracts';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function generateBrowserPkcePair(): Promise<{
  state: string;
  codeVerifier: string;
  codeChallenge: string;
}> {
  const stateBytes = new Uint8Array(24);
  const verifierBytes = new Uint8Array(48);
  crypto.getRandomValues(stateBytes);
  crypto.getRandomValues(verifierBytes);
  const state = toBase64Url(stateBytes);
  const codeVerifier = toBase64Url(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(new Uint8Array(digest));
  return { state, codeVerifier, codeChallenge };
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & ApiErrorPayload) | null;
  if (!res.ok) {
    throw new Error(data?.message ?? `Request gagal (${res.status}).`);
  }
  return data as T;
}

export function createServerClient(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/$/, '');

  return {
    async health(): Promise<{
      ok: boolean;
      version: string;
      providers: Record<Platform, boolean>;
      youtubePilot?: boolean;
      ai?: { enabled: boolean; provider: string; defaultModel: string };
    }> {
      const res = await fetch(`${cleanBase}/health`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
      return parseResponse(res);
    },

    async startOAuth(
      platform: Platform,
      redirectMode: 'deep_link' | 'loopback' | 'web_callback' | 'windows_callback' = 'deep_link'
    ): Promise<OAuthStartResponse & { codeVerifier: string; state: string }> {
      const pkce = await generateBrowserPkcePair();
      const res = await fetch(`${cleanBase}/auth/${platform}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codeChallenge: pkce.codeChallenge,
          codeChallengeMethod: 'S256',
          state: pkce.state,
          redirectMode
        })
      });
      const data = await parseResponse<OAuthStartResponse>(res);
      return { ...data, codeVerifier: pkce.codeVerifier, state: pkce.state };
    },

    async exchangeHandoff(
      platform: Platform,
      handoffCode: string,
      codeVerifier: string,
      state: string
    ): Promise<OAuthTokenBundle> {
      const res = await fetch(`${cleanBase}/auth/${platform}/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoffCode, codeVerifier, state })
      });
      return parseResponse<OAuthTokenBundle>(res);
    },

    async activateLicense(
      licenseKey: string,
      deviceId: string,
      deviceName: string
    ): Promise<LicenseResponse> {
      const res = await fetch(`${cleanBase}/license/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey, deviceId, deviceName })
      });
      return parseResponse<LicenseResponse>(res);
    },

    async verifyLicense(licenseKey: string, deviceId: string): Promise<LicenseResponse> {
      const res = await fetch(`${cleanBase}/license/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey, deviceId })
      });
      return parseResponse<LicenseResponse>(res);
    },

    async deactivateLicense(
      licenseKey: string,
      deviceId: string
    ): Promise<{ deactivated: boolean; activeDevices: number; maxDevices: number }> {
      const res = await fetch(`${cleanBase}/license/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey, deviceId })
      });
      return parseResponse(res);
    },

    async getAiStatus(): Promise<AiStatusResponse> {
      const res = await fetch(`${cleanBase}/ai/status`);
      return parseResponse<AiStatusResponse>(res);
    },

    async generateAiCaptions(payload: AiCaptionRequest): Promise<AiCaptionResponse> {
      const res = await fetch(`${cleanBase}/ai/captions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return parseResponse<AiCaptionResponse>(res);
    },

    async rewriteAiCaption(payload: AiRewriteRequest): Promise<AiRewriteResponse> {
      const res = await fetch(`${cleanBase}/ai/rewrite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return parseResponse<AiRewriteResponse>(res);
    }
  };
}
