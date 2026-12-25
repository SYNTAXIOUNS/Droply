// Run after npm run build:desktop. On Node 20, pass --experimental-websocket.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const [browser] = process.argv.slice(2);
assert.ok(browser && typeof WebSocket === 'function', 'Pass the browser executable path and enable WebSocket on Node 20.');
const dist = fileURLToPath(new URL('../apps/droply-desktop/dist/', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'droply-ui-'));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? '/index.html' : req.url ?? '';
  if (!/^\/[a-z0-9_./-]+$/i.test(path) || path.includes('..')) return res.writeHead(404).end();
  try {
    const content = await readFile(join(dist, path));
    res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' }).end(content);
  } catch { res.writeHead(404).end(); }
});
const waitFor = async (fn) => {
  for (let i = 0; i < 100; i++) {
    const result = await fn();
    if (result) return result;
    await sleep(150);
  }
  throw new Error('Timed out waiting for Droply UI');
};
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const port = server.address().port;
const chrome = spawn(browser, ['--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let socket;
try {
  const debug = await waitFor(() => readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => null));
  const pages = await (await fetch(`http://127.0.0.1:${debug.split(/\r?\n/)[0]}/json/list`)).json();
  socket = new WebSocket(pages.find((entry) => entry.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  const pending = new Map();
  const exceptions = [];
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params.exceptionDetails.text);
    if (pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, (msg) => msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result));
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}` });
  await waitFor(() => evaluate(`document.querySelector('h1')?.textContent.includes('Composer Pro')`));
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Unggah Batch')).disabled`), true);
  await evaluate(`(() => {
    const scenario = Array.from(document.querySelectorAll('select')).find(s => s.querySelector('[value="transient_429"]'));
    scenario.value = 'transient_429';
    scenario.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(() => evaluate(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Tes Simulasi') && !b.disabled)`));
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Tes Simulasi')).click()`);
  await waitFor(() => evaluate(`document.querySelector('h1')?.textContent.includes('Queue & Monitor')`));
  const snapshot = () => evaluate(`JSON.parse(localStorage.getItem('droply_desktop_store_v2'))`);
  const finished = await waitFor(async () => {
    const data = await snapshot();
    return data?.postTargets.length === 3 && data.postTargets.every((target) => target.status === 'succeeded') ? data : null;
  });
  assert.ok(finished.postTargets.every((target) => target.attempts === 2 && target.publishMode === 'DRY_RUN' && !target.remotePostUrl));
  assert.equal(finished.uploadLogs.filter((log) => log.step === 'retry_backoff').length, 3);
  assert.deepEqual(exceptions, []);
  console.log('Chromium: Composer → 3 target Dry-Run → 429 auto-retry → Queue succeeded, no live URLs.');
} finally {
  socket?.close();
  if (chrome.exitCode === null) {
    const closed = once(chrome, 'exit');
    chrome.kill();
    await closed.catch(() => {});
  }
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
