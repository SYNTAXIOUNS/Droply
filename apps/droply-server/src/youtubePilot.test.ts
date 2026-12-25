import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPkcePair } from './crypto.js';
import { ServerStore } from './store.js';
import { PilotError, uploadPrivateVideo } from './youtubePilot.js';

const base = 'http://localhost:5173';
const sessionUrl = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=mock';
const videoId = 'MockVideo01';

const mockFile = () => new Blob(['test'], { type: 'video/mp4' });

test('upload with an uncertain provider response does not replay the request', async () => {
  const calls: string[] = [];
  const fakeFetch = (async (_url, options) => {
    calls.push(options?.method ?? 'GET');
    if (options?.method === 'POST') return new Response(null, { headers: { Location: sessionUrl } });
    throw new Error('provider timeout');
  }) as typeof fetch;
  await assert.rejects(uploadPrivateVideo({ file: mockFile(), title: 'Test', description: '', madeForKids: false, accessToken: 'mock' }, fakeFetch),
    (err: unknown) => err instanceof PilotError && err.code === 'LIVE_STATUS_UNKNOWN');
  assert.deepEqual(calls, ['POST', 'PUT']);
});

test('upload does not forward credentials to an unexpected Location', async () => {
  let calls = 0;
  const fakeFetch = (async () => {
    calls++;
    return new Response(null, { headers: { Location: 'https://uploads.example.com/video' } });
  }) as typeof fetch;
  await assert.rejects(uploadPrivateVideo({ file: mockFile(), title: 'Test', description: '', madeForKids: false, accessToken: 'mock' }, fakeFetch),
    (err: unknown) => err instanceof PilotError && err.code === 'PILOT_SESSION_INVALID');
  assert.equal(calls, 1);
});
const providerToken = 'test-only-google-token';
const settings = () => ({ ...loadConfig(), nodeEnv: 'development', youtubePilot: true,
  publicBaseUrl: 'http://127.0.0.1:8787', corsOrigins: [base, 'http://127.0.0.1:5173', 'https://demo.example'],
  google: { clientId: 'unit-test-client', clientSecret: 'unit-test-secret' }
});

function oauthInput() {
  const { codeChallenge, codeVerifier } = createPkcePair();
  const state = 'droply-pilot-test-state';
  const body = { codeChallenge, codeChallengeMethod: 'S256', state, redirectMode: 'web_callback' };
  return { body, state, codeVerifier };
}

function post(body: unknown, origin = base) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) };
}

test('pilot is disabled by default and rejects other platforms and non-local browser origins', async () => {
  const { body } = oauthInput();
  const off = createApp({ ...settings(), youtubePilot: false }, new ServerStore(null, []));
  assert.equal((await off.request('/auth/youtube/start', post(body))).status, 403);
  const app = createApp(settings(), new ServerStore(null, []));
  assert.equal((await app.request('/auth/youtube/start', post(body, 'https://demo.example'))).status, 403);
  assert.equal((await app.request('/auth/instagram/start', post(body))).status, 403);
  assert.equal((await app.request('/pilot/youtube/upload', post({}))).status, 401);
});

test('OAuth callback exchanges into a local session and uploads one private video', async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: providerToken, expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.upload' });
    if (url.includes('/youtube/v3/channels')) return Response.json({ items: [{ id: 'yt-channel', snippet: { title: 'Test Channel' } }] });
    if (url.includes('uploadType=resumable')) {
      const payload = JSON.parse(String(init?.body));
      assert.deepEqual(payload.status, { privacyStatus: 'private', selfDeclaredMadeForKids: true });
      assert.equal(payload.snippet.title, 'Test title');
      return new Response(null, { headers: { Location: sessionUrl } });
    }
    assert.equal(url, sessionUrl);
    assert.equal(init?.method, 'PUT');
    assert.equal(new Headers(init.headers).get('Content-Range'), 'bytes 0-3/4');
    assert.equal(await (init.body as Blob).text(), 'test');
    return Response.json({ id: videoId, status: { privacyStatus: 'private', uploadStatus: 'uploaded' } }, { status: 201 });
  });
  const app = createApp(settings(), new ServerStore(null, []));
  const health = await app.request('/health', { headers: { Origin: base } });
  assert.equal((await health.json()).youtubePilot, true);
  const { body, state, codeVerifier } = oauthInput();
  const started = await app.request('/auth/youtube/start', post(body));
  assert.equal(started.status, 200);
  const authorization = new URL((await started.json()).authorizationUrl);
  assert.equal(authorization.searchParams.get('access_type'), 'online');
  const callback = await app.request(`/auth/youtube/callback?code=provider-test-code&state=${authorization.searchParams.get('state')}`);
  assert.equal(callback.status, 302);
  const redirect = new URL(callback.headers.get('Location')!);
  assert.equal(redirect.origin + redirect.pathname, `${base}/oauth/callback`);
  assert.equal(redirect.searchParams.get('state'), state);
  assert.ok(!redirect.href.includes(providerToken));
  const exchangeBody = { codeVerifier, state, handoffCode: redirect.searchParams.get('handoff_code') };
  assert.equal((await app.request('/auth/youtube/exchange', post(exchangeBody, 'http://127.0.0.1:5173'))).status, 403);
  const exchange = await app.request('/auth/youtube/exchange', post(exchangeBody));
  assert.equal(exchange.status, 200);
  const session = await exchange.json();
  assert.equal(session.channel.name, 'Test Channel');
  assert.ok(!JSON.stringify(session).includes(providerToken));
  assert.equal((await app.request('/auth/youtube/exchange', post(exchangeBody))).status, 401);
  const form = new FormData();
  form.append('video', new Blob(['test'], { type: 'video/mp4' }), 'test.mp4');
  form.append('title', 'Test title'); form.append('description', 'Test description'); form.append('madeForKids', 'true');
  form.append('privacyStatus', 'public');
  const headers = { Origin: base, Authorization: `Bearer ${session.sessionId}` };
  const upload = await app.request('/pilot/youtube/upload', { method: 'POST', headers, body: form });
  assert.equal(upload.status, 201);
  assert.deepEqual(await upload.json(), { videoId });
  await app.request('/pilot/youtube/disconnect', { method: 'POST', headers });
  assert.equal((await app.request('/pilot/youtube/upload', { method: 'POST', headers, body: form })).status, 401);
  assert.equal(calls.length, 4);
});


test('Windows OAuth hands back an origin-bound session with no provider token or upload', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    if (String(input) === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: providerToken, expires_in: 3600, scope: 'https://www.googleapis.com/auth/youtube.upload' });
    assert.match(String(input), /\/youtube\/v3\/channels\?/);
    return Response.json({ items: [{ id: 'test-windows-channel', snippet: { title: 'Windows Channel' } }] });
  });
  const win = 'http://tauri.localhost';
  const config = settings();
  const app = createApp({ ...config, corsOrigins: [...config.corsOrigins, win] }, new ServerStore(null, []));
  const { body, state, codeVerifier } = oauthInput();
  const desktop = { ...body, redirectMode: 'windows_callback' };
  assert.equal((await app.request('/auth/youtube/start', post(desktop))).status, 403);
  const started = await app.request('/auth/youtube/start', post(desktop, win));
  assert.equal(started.status, 200);
  const authorization = new URL((await started.json()).authorizationUrl);
  const callback = await app.request(`/auth/youtube/callback?code=provider-test-code&state=${authorization.searchParams.get('state')}`);
  assert.equal(callback.status, 200);
  assert.equal(callback.headers.get('Cache-Control'), 'no-store');
  const page = await callback.text();
  assert.doesNotMatch(page, new RegExp(providerToken));
  const deepLink = new URL(page.match(/href="(droply:[^"]+)"/)![1].replace(/&amp;/g, '&'));
  assert.equal(deepLink.host + deepLink.pathname, 'auth/callback');
  const payload = { codeVerifier, state, handoffCode: deepLink.searchParams.get('handoff_code') };
  assert.equal((await app.request('/auth/youtube/exchange', post(payload))).status, 403);
  const exchange = await app.request('/auth/youtube/exchange', post(payload, win));
  assert.equal(exchange.status, 200);
  const session = await exchange.json();
  assert.equal(session.channel.name, 'Windows Channel');
  assert.doesNotMatch(JSON.stringify(session), new RegExp(providerToken));
  assert.equal((await app.request('/pilot/youtube/upload', { method: 'POST', headers: { Origin: win, Authorization: `Bearer ${session.sessionId}` } })).status, 403);
});
