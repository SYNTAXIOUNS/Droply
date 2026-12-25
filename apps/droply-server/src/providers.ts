import type { OAuthTokenBundle, Platform } from '@droply/contracts';
import type { ServerConfig } from './config.js';
import { createPkcePair } from './crypto.js';

export interface AuthorizationPlan {
  authorizationUrl: string;
  providerCodeVerifier?: string;
}

export class ProviderConfigError extends Error {
  constructor(platform: Platform, message: string) {
    super(message);
    this.name = 'ProviderConfigError';
    this.platform = platform;
  }
  readonly platform: Platform;
}

export function buildAuthorizationPlan(
  platform: Platform,
  config: ServerConfig,
  providerState: string
): AuthorizationPlan {
  const callbackUrl = `${config.publicBaseUrl}/auth/${platform}/callback`;

  if (platform === 'youtube') {
    if (!config.google.clientId) {
      throw new ProviderConfigError(
        'youtube',
        'GOOGLE_CLIENT_ID belum dikonfigurasi di droply-server.'
      );
    }
    const { codeVerifier, codeChallenge } = createPkcePair();
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', config.google.clientId);
    url.searchParams.set('redirect_uri', callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set(
      'scope',
      'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly'
    );
    url.searchParams.set('access_type', config.youtubePilot ? 'online' : 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('state', providerState);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return { authorizationUrl: url.toString(), providerCodeVerifier: codeVerifier };
  }

  if (platform === 'instagram') {
    if (!config.meta.appId) {
      throw new ProviderConfigError(
        'instagram',
        'META_APP_ID belum dikonfigurasi di droply-server.'
      );
    }
    const url = new URL('https://www.facebook.com/v21.0/dialog/oauth');
    url.searchParams.set('client_id', config.meta.appId);
    url.searchParams.set('redirect_uri', callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set(
      'scope',
      'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement'
    );
    url.searchParams.set('state', providerState);
    return { authorizationUrl: url.toString() };
  }

  if (!config.tiktok.clientKey) {
    throw new ProviderConfigError(
      'tiktok',
      'TIKTOK_CLIENT_KEY belum dikonfigurasi di droply-server.'
    );
  }
  const { codeVerifier, codeChallenge } = createPkcePair();
  const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
  url.searchParams.set('client_key', config.tiktok.clientKey);
  url.searchParams.set('redirect_uri', callbackUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'user.info.basic,video.upload,video.publish');
  url.searchParams.set('state', providerState);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return { authorizationUrl: url.toString(), providerCodeVerifier: codeVerifier };
}

export async function exchangeCodeWithProvider(
  platform: Platform,
  config: ServerConfig,
  code: string,
  providerCodeVerifier?: string
): Promise<OAuthTokenBundle> {
  const callbackUrl = `${config.publicBaseUrl}/auth/${platform}/callback`;

  if (platform === 'youtube') {
    const body = new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: callbackUrl,
      grant_type: 'authorization_code'
    });
    if (providerCodeVerifier) body.set('code_verifier', providerCodeVerifier);

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description ?? 'Gagal menukar authorization code YouTube.');
    }

    const chRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      { headers: { Authorization: `Bearer ${data.access_token}` } }
    );
    const chData = (await chRes.json()) as {
      items?: Array<{ id: string; snippet?: { title?: string; customUrl?: string } }>;
    };
    const channel = chData.items?.[0];
    if (!chRes.ok || !channel?.id) throw new Error('Google tidak mengembalikan channel YouTube untuk akun ini.');
    return {
      platform: 'youtube',
      providerUserId: channel.id,
      displayName: channel?.snippet?.title ?? 'YouTube Channel',
      handle: channel?.snippet?.customUrl ?? '@youtube',
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSec: data.expires_in ?? 3600,
      scopes: data.scope ? data.scope.split(' ') : []
    };
  }

  if (platform === 'instagram') {
    const tokenUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
    tokenUrl.searchParams.set('client_id', config.meta.appId);
    tokenUrl.searchParams.set('client_secret', config.meta.appSecret);
    tokenUrl.searchParams.set('redirect_uri', callbackUrl);
    tokenUrl.searchParams.set('code', code);

    const res = await fetch(tokenUrl);
    const shortData = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!res.ok || !shortData.access_token) {
      throw new Error(shortData.error?.message ?? 'Gagal menukar authorization code Meta.');
    }

    // Tukar short-lived token ke long-lived token (60 hari)
    const llUrl = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
    llUrl.searchParams.set('grant_type', 'fb_exchange_token');
    llUrl.searchParams.set('client_id', config.meta.appId);
    llUrl.searchParams.set('client_secret', config.meta.appSecret);
    llUrl.searchParams.set('fb_exchange_token', shortData.access_token);
    const llRes = await fetch(llUrl);
    const llData = (await llRes.json()) as { access_token?: string; expires_in?: number };
    const finalToken = llData.access_token ?? shortData.access_token;

    // Ambil Instagram Business account dari Facebook Pages terhubung
    const pagesRes = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=instagram_business_account{id,username,name}&access_token=${encodeURIComponent(finalToken)}`
    );
    const pagesData = (await pagesRes.json()) as {
      data?: Array<{
        instagram_business_account?: { id: string; username?: string; name?: string };
      }>;
    };
    const ig = pagesData.data?.find((p) => p.instagram_business_account)?.instagram_business_account;
    if (!ig) {
      throw new Error(
        'Akun Instagram Business/Creator belum terhubung ke Facebook Page. Pastikan sudah beralih ke akun profesional.'
      );
    }

    return {
      platform: 'instagram',
      providerUserId: ig.id,
      displayName: ig.name ?? ig.username ?? 'Instagram Business',
      handle: ig.username ? `@${ig.username}` : '@instagram',
      accessToken: finalToken,
      expiresInSec: llData.expires_in ?? 60 * 24 * 3600,
      scopes: ['instagram_basic', 'instagram_content_publish']
    };
  }

  // TikTok
  const body = new URLSearchParams({
    client_key: config.tiktok.clientKey,
    client_secret: config.tiktok.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: callbackUrl
  });
  if (providerCodeVerifier) body.set('code_verifier', providerCodeVerifier);

  const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    open_id?: string;
    scope?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description ?? 'Gagal menukar authorization code TikTok.');
  }

  const profileRes = await fetch(
    'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username',
    { headers: { Authorization: `Bearer ${data.access_token}` } }
  );
  const profileData = (await profileRes.json()) as {
    data?: { user?: { open_id?: string; display_name?: string; username?: string } };
  };
  const user = profileData.data?.user;

  return {
    platform: 'tiktok',
    providerUserId: user?.open_id ?? data.open_id ?? 'unknown-tiktok',
    displayName: user?.display_name ?? 'TikTok Creator',
    handle: user?.username ? `@${user.username}` : '@tiktok',
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresInSec: data.expires_in ?? 86400,
    scopes: data.scope ? data.scope.split(',') : []
  };
}

export async function refreshProviderToken(
  platform: Platform,
  config: ServerConfig,
  refreshToken: string
): Promise<{ accessToken: string; refreshToken?: string; expiresInSec: number }> {
  if (platform === 'youtube') {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.google.clientId,
        client_secret: config.google.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      })
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description ?? 'Gagal refresh token YouTube (invalid_grant).');
    }
    return {
      accessToken: data.access_token,
      refreshToken,
      expiresInSec: data.expires_in ?? 3600
    };
  }

  if (platform === 'tiktok') {
    const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: config.tiktok.clientKey,
        client_secret: config.tiktok.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken
      })
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description ?? 'Gagal refresh token TikTok.');
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? refreshToken,
      expiresInSec: data.expires_in ?? 86400
    };
  }

  // Meta / Instagram long-lived token exchange
  const url = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', config.meta.appId);
  url.searchParams.set('client_secret', config.meta.appSecret);
  url.searchParams.set('fb_exchange_token', refreshToken);
  const res = await fetch(url);
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error?.message ?? 'Gagal memperbarui token Instagram.');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.access_token,
    expiresInSec: data.expires_in ?? 60 * 24 * 3600
  };
}
