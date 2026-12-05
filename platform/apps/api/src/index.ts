/**
 * BCC Preflight API. Запуск: npm run dev -w apps/api (порт 8787, переопределяется PORT).
 * Env: PREFLIGHT_RUN_SECONDS (длительность мок-прогона, по умолчанию 75),
 *      SECURITY_PROVIDER = auto|secgate|mock|http (+ SECGATE_URL — живой SecGate), QA_PROVIDER = auto|mock|preflight-qa|http (+ SECURITY_API_URL / QA_API_URL),
 *      QA_DIR / QA_RUN / QA_LIVE — QA-сервис Диаса (см. apps/api/README.md),
 *      PREFLIGHT_DB_FILE (путь к JSON-базе, по умолчанию apps/api/data/db.json).
 */
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createQaProvider, createSecurityProvider } from './providers/index.js';
import { buildSeed } from './seed.js';
import { RunOrchestrator } from './services/runOrchestrator.js';
import { store } from './store.js';

const port = Number(process.env.PORT) || 8787;

const orchestrator = new RunOrchestrator(createSecurityProvider(), createQaProvider());

if (store.load()) {
  console.log(`[store] загружено из ${store.dbFile}`);
} else {
  store.replace(buildSeed());
  console.log(`[store] база пуста — записан сид (${store.dbFile})`);
}
await orchestrator.resumeAll();
store.flush();
orchestrator.startPolling();

const app = createApp(orchestrator);
const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`[api] BCC Preflight API: http://localhost:${info.port}/api (ИБ: ${orchestrator.providerNames.security}, QA: ${orchestrator.providerNames.qa})`);
});

function shutdown() {
  orchestrator.stopPolling();
  store.flush();
  server.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
