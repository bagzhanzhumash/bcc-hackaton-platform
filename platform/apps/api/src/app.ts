/**
 * HTTP-слой (Hono). Эндпоинты строго по комментарию в packages/shared/src/index.ts.
 * Ошибки — JSON { error }. CORS — только localhost. Логи запросов — hono/logger.
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { HttpError } from './lib/http.js';
import { serveQaMedia } from './providers/preflightQa/index.js';
import { buildSeed } from './seed.js';
import { issueToken, verifyOwnership } from './services/ownership.js';
import type { RunOrchestrator } from './services/runOrchestrator.js';
import {
  buildPartnerReport, createSubmission, decide, getDetail, getPartnerDetail, getPartnerRun, listSubmissions, publish, resubmit,
} from './services/submissions.js';
import { store } from './store.js';

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)(:\d+)?$/i;

async function readJson(req: { json: () => Promise<unknown> }): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'Некорректный JSON в теле запроса');
  }
}

/** Пустое тело допустимо (POST /publish, /demo/reset). */
async function readOptionalJson(req: { text: () => Promise<string> }): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Некорректный JSON в теле запроса');
  }
}

export function createApp(orchestrator: RunOrchestrator) {
  const app = new Hono();

  app.use('*', logger());
  app.use('/api/*', cors({ origin: (origin) => (origin && LOCAL_ORIGIN.test(origin) ? origin : null), allowMethods: ['GET', 'POST', 'OPTIONS'] }));

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
    console.error('[api] необработанная ошибка:', err);
    return c.json({ error: 'Внутренняя ошибка сервера' }, 500);
  });
  app.notFound((c) => c.json({ error: `Не найдено: ${c.req.method} ${c.req.path}` }, 404));

  app.get('/api/health', (c) => c.json({ ok: true, providers: orchestrator.providerNames }));

  app.get('/api/submissions', (c) => c.json(listSubmissions(c.req.query('partner') || undefined)));

  app.post('/api/submissions', async (c) => c.json(await createSubmission(await readJson(c.req), orchestrator), 201));

  app.get('/api/submissions/:id', async (c) => {
    const id = c.req.param('id');
    const runId = store.latestRun(id)?.id;
    if (runId) await orchestrator.refresh(runId);
    // ?partner=… — представление для портала партнёра: без внутренних заметок банка.
    const partner = c.req.query('partner');
    return c.json(partner ? getPartnerDetail(id, partner) : getDetail(id));
  });

  app.get('/api/submissions/:id/report', (c) => c.json(buildPartnerReport(c.req.param('id'), c.req.query('partner') || undefined)));

  app.post('/api/submissions/:id/resubmit', async (c) => c.json(await resubmit(c.req.param('id'), await readJson(c.req), orchestrator)));

  app.post('/api/submissions/:id/decision', async (c) => c.json(decide(c.req.param('id'), await readJson(c.req))));

  app.post('/api/submissions/:id/publish', (c) => c.json(publish(c.req.param('id'))));

  app.get('/api/runs/:id', async (c) => {
    const id = c.req.param('id');
    await orchestrator.refresh(id);
    const run = store.getRun(id);
    if (!run) throw new HttpError(404, `Прогон ${id} не найден`);
    const partner = c.req.query('partner');
    return c.json(partner ? getPartnerRun(run, partner) : run);
  });

  // Медиа-доказательства QA-сервиса (скриншоты шагов и видео): QA_DIR/runs/:run/artifact/site/media/:file
  app.get('/api/qa-media/:run/:file', (c) => serveQaMedia(c.req.param('run'), c.req.param('file'), c.req.header('range')));

  app.post('/api/ownership/token', async (c) => {
    const body = await readOptionalJson(c.req);
    return c.json(issueToken(body.domain));
  });

  app.post('/api/ownership/verify', async (c) => {
    const body = await readOptionalJson(c.req);
    return c.json(verifyOwnership(body.domain, body.token, body.method));
  });

  app.post('/api/demo/reset', async (c) => {
    orchestrator.forgetAll();
    store.replace(buildSeed());
    await orchestrator.resumeAll();
    store.flush();
    return c.json({ ok: true as const });
  });

  return app;
}
