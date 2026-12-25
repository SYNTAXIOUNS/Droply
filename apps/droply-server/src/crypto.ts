import crypto from 'node:crypto';

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Base64Url(input: string): string {
  return crypto.createHash('sha256').update(input).digest('base64url');
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomToken(48);
  const codeChallenge = sha256Base64Url(codeVerifier);
  return { codeVerifier, codeChallenge };
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  const computed = sha256Base64Url(codeVerifier);
  const a = Buffer.from(computed);
  const b = Buffer.from(expectedChallenge);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptJson(payload: unknown, key: Buffer, aad: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptJson<T>(envelope: string, key: Buffer, aad: string): T {
  const parts = envelope.split('.');
  if (parts.length !== 3) {
    throw new Error('Format envelope terenkripsi tidak valid.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const data = Buffer.from(dataB64, 'base64url');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export function normalizeLicenseKey(rawKey: string): string {
  return rawKey.trim().toUpperCase().replace(/\s+/g, '');
}

export function hashLicenseKey(rawKey: string): string {
  return crypto.createHash('sha256').update(normalizeLicenseKey(rawKey)).digest('hex');
}

export function maskLicenseKey(rawKey: string): string {
  const clean = normalizeLicenseKey(rawKey);
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 6)}…${clean.slice(-4)}`;
}

export interface LeaseClaims {
  licenseHash: string;
  deviceId: string;
  plan: string;
  exp: number;
  iat: number;
}

export function signLeaseToken(claims: LeaseClaims, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'DRP' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyLeaseToken(token: string, secret: string): LeaseClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as LeaseClaims;
  if (Date.now() > claims.exp) return null;
  return claims;
}
