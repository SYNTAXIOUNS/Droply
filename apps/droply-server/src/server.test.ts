import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import {
  createPkcePair,
  decryptJson,
  encryptJson,
  randomToken,
  verifyLeaseToken,
  verifyPkceS256
} from './crypto.js';
import { ServerStore } from './store.js';

test('PKCE S256 & AES-256-GCM envelope roundtrip', () => {
  const { codeVerifier, codeChallenge } = createPkcePair();
  assert.equal(verifyPkceS256(codeVerifier, codeChallenge), true);
  assert.equal(verifyPkceS256('wrong-verifier-padding-123456789012345678901234', codeChallenge), false);

  const key = Buffer.alloc(32, 7);
  const env = encryptJson({ accessToken: 'secret-token' }, key, 'aad-1');
  const out = decryptJson<{ accessToken: string }>(env, key, 'aad-1');
  assert.equal(out.accessToken, 'secret-token');
  assert.throws(() => decryptJson(env, key, 'wrong-aad'));
});

test('License activation enforces max 2 devices and supports deactivation', async () => {
  const config = loadConfig();
  const store = new ServerStore(null, ['DROPLY-TEST-KEY-0001']);
  const app = createApp(config, store);

  const post = (path: string, body: unknown) =>
    app.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

  const r1 = await post('/license/activate', {
    licenseKey: 'DROPLY-TEST-KEY-0001',
    deviceId: 'device-one-111',
    deviceName: 'MacBook Pro'
  });
  assert.equal(r1.status, 200);
  const d1 = (await r1.json()) as { activeDevices: number; leaseToken: string };
  assert.equal(d1.activeDevices, 1);
  assert.ok(verifyLeaseToken(d1.leaseToken, config.licenseSigningSecret));

  const r2 = await post('/license/activate', {
    licenseKey: 'DROPLY-TEST-KEY-0001',
    deviceId: 'device-two-222',
    deviceName: 'Windows PC'
  });
  assert.equal(r2.status, 200);
  const d2 = (await r2.json()) as { activeDevices: number };
  assert.equal(d2.activeDevices, 2);

  // Device 3 should be blocked (409)
  const r3 = await post('/license/activate', {
    licenseKey: 'DROPLY-TEST-KEY-0001',
    deviceId: 'device-three-333',
    deviceName: 'Linux Laptop'
  });
  assert.equal(r3.status, 409);

  // Deactivate device 1 -> device 3 can now activate
  const rd = await post('/license/deactivate', {
    licenseKey: 'DROPLY-TEST-KEY-0001',
    deviceId: 'device-one-111'
  });
  assert.equal(rd.status, 200);

  const r4 = await post('/license/activate', {
    licenseKey: 'DROPLY-TEST-KEY-0001',
    deviceId: 'device-three-333',
    deviceName: 'Linux Laptop'
  });
  assert.equal(r4.status, 200);
});

test('OAuth handoff exchange validates PKCE and consumes one-time code', async () => {
  const config = loadConfig();
  const store = new ServerStore(null, []);
  const app = createApp(config, store);

  const { codeVerifier, codeChallenge } = createPkcePair();
  const state = randomToken(20);
  const handoffCode = randomToken(24);
  const encryptedBundle = encryptJson(
    {
      platform: 'youtube',
      providerUserId: 'yt-123',
      displayName: 'Creator Studio',
      handle: '@creator',
      accessToken: 'ya29.test',
      expiresInSec: 3600,
      scopes: ['youtube.upload']
    },
    config.tokenEncryptionKey,
    `${handoffCode}:${state}:youtube`
  );

  store.saveHandoff({
    code: handoffCode,
    transactionId: 'tx-1',
    platform: 'youtube',
    desktopState: state,
    desktopCodeChallenge: codeChallenge,
    encryptedBundle,
    expiresAt: Date.now() + 60_000
  });

  // Wrong verifier rejected
  const bad = await app.request('/auth/youtube/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      handoffCode,
      state,
      codeVerifier: 'wrong-verifier-padding-1234567890123456789012345678'
    })
  });
  assert.equal(bad.status, 401);

  // Valid verifier succeeds
  const ok = await app.request('/auth/youtube/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handoffCode, state, codeVerifier })
  });
  assert.equal(ok.status, 200);
  const bundle = (await ok.json()) as { accessToken: string };
  assert.equal(bundle.accessToken, 'ya29.test');

  // Replay fails (one-time code)
  const replay = await app.request('/auth/youtube/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handoffCode, state, codeVerifier })
  });
  assert.equal(replay.status, 401);
});

test('ClassAI endpoints report status, validate input, and parse mocked completions', async () => {
  const { generateAiCaptions, rewriteAiCaption } = await import('./ai.js');
  const config = loadConfig();
  const store = new ServerStore(null, []);
  const app = createApp(config, store);

  const statusRes = await app.request('/ai/status');
  assert.equal(statusRes.status, 200);
  const status = (await statusRes.json()) as { provider: string; enabled: boolean; models: unknown[] };
  assert.equal(status.provider, 'classai');
  assert.ok(status.models.length >= 1);

  // Without key configured, endpoint returns 503 AI_NOT_CONFIGURED
  const noKeyConfig = { ...config, classai: { ...config.classai, apiKey: '' } };
  const appNoKey = createApp(noKeyConfig, store);
  const unconfigured = await appNoKey.request('/ai/captions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: 'Tips editing video cepat di HP',
      platforms: ['instagram', 'tiktok', 'youtube'],
      tone: 'santai'
    })
  });
  assert.equal(unconfigured.status, 503);

  // Mocked ClassAI Router response
  const configured = { ...config, classai: { ...config.classai, apiKey: 'sk_test_mock' } };
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                masterCaption: 'Bikin video makin sat-set cuma 5 menit!',
                hooks: ['Stop edit video berjam-jam!'],
                hashtags: ['editingtips', '#contentcreator', '#editingtips'],
                perPlatform: {
                  instagram: { caption: 'Save dulu trik ini!', hashtags: ['#reelsindonesia'] },
                  tiktok: { caption: 'Tim edit HP angkat tangan!', hashtags: ['#fyp'] },
                  youtube: { title: 'Edit Video Cepat 5 Menit di HP', caption: 'Tutorial singkat.', hashtags: ['#shorts'] }
                }
              })
            }
          }
        ],
        usage: { prompt_tokens: 100, completion_tokens: 120, total_tokens: 220 }
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const gen = await generateAiCaptions(
    configured,
    {
      topic: 'Tips editing video cepat di HP',
      platforms: ['instagram', 'tiktok', 'youtube'],
      tone: 'santai'
    },
    mockFetch
  );
  assert.equal(gen.masterCaption, 'Bikin video makin sat-set cuma 5 menit!');
  assert.deepEqual(gen.hashtags, ['#editingtips', '#contentcreator']);
  assert.equal(gen.perPlatform.youtube?.title, 'Edit Video Cepat 5 Menit di HP');
  assert.equal(gen.usage?.totalTokens, 220);

  const mockRewriteFetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '```json\n{"rewritten":"Caption versi lebih santai dan ngena!","hashtags":["#kreator"]}\n```'
            }
          }
        ]
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const rw = await rewriteAiCaption(
    configured,
    { text: 'Beli sekarang produk ini bagus banget.', tone: 'soft_sell' },
    mockRewriteFetch
  );
  assert.equal(rw.rewritten, 'Caption versi lebih santai dan ngena!');
  assert.deepEqual(rw.hashtags, ['#kreator']);
});
