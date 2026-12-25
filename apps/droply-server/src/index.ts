import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { ServerStore } from './store.js';

async function main() {
  const config = loadConfig();
  const store = new ServerStore(config.dataFilePath, config.demoLicenseKeys);
  await store.init();

  const app = createApp(config, store);
  serve({ fetch: app.fetch, port: config.port, hostname: config.youtubePilot ? '127.0.0.1' : undefined }, (info) => {
    console.log(`[droply-server] listening on http://localhost:${info.port}`);
    console.log(`[droply-server] mode=${config.nodeEnv}, demoKeys=${config.demoLicenseKeys.length}`);
  });
}

main().catch((err) => {
  console.error('[droply-server] failed to start:', err);
  process.exit(1);
});
