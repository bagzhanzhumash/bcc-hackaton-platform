// Coffee Go — демо-сервер партнёра без зависимостей.
// Отдаёт H5 мини-приложение из ./public и мок-бэкенд партнёра (/api/*).
// ВНИМАНИЕ: в бэкенде намеренно подложена уязвимость IDOR — GET /api/orders/:id
// не проверяет, что заказ принадлежит текущему клиенту. Это демо для BCC Preflight.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'public');
const DEFAULT_PORT = Number(process.env.PORT) || 5180;
const FIRST_ORDER_ID = 10482;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/** Хранилище заказов в памяти: id → заказ. */
let orders = new Map();
let nextId = FIRST_ORDER_ID;
const analytics = [];

function reset() {
  orders = new Map();
  nextId = FIRST_ORDER_ID;
  analytics.length = 0;
}

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isJson ? MIME['.json'] : headers['Content-Type'] || MIME['.txt'],
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return {};
  }
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;

  if (pathname === '/api/health') return send(res, 200, { ok: true, app: 'coffee-go', version: '1.0.3' });

  // Служебный сброс для скрипта записи доказательств (детерминированные номера заказов).
  if (pathname === '/api/__reset' && req.method === 'POST') {
    reset();
    return send(res, 200, { ok: true });
  }

  // Мок «аналитики» партнёра — сюда тоже уходит телефон в query.
  if (pathname === '/api/analytics') {
    analytics.push({ at: new Date().toISOString(), query: Object.fromEntries(searchParams) });
    return send(res, 204, '');
  }

  if (pathname === '/api/orders' && req.method === 'POST') {
    const body = await readBody(req);
    const id = nextId++;
    const order = {
      id,
      status: 'created',
      items: Array.isArray(body.items) ? body.items : [],
      total: Number(body.total) || 0,
      pickupPoint: body.pickupPoint || 'Coffee Go · Абая, 1 (демо)',
      pickupTime: body.pickupTime || 'Как можно скорее',
      comment: body.comment || '',
      // Владелец заказа берётся из тела запроса (сам по себе слабое место).
      ownerId: body.customer?.bankUserId || 'unknown',
      customer: { name: body.customer?.name || '', phone: body.customer?.phone || '' },
      createdAt: new Date().toISOString(),
    };
    orders.set(id, order);
    return send(res, 201, order);
  }

  // История заказов текущего клиента — фильтр по bankUserId из query.
  if (pathname === '/api/orders' && req.method === 'GET') {
    const owner = searchParams.get('bankUserId');
    const list = [...orders.values()].filter((o) => o.ownerId === owner).reverse();
    return send(res, 200, list);
  }

  const payMatch = pathname.match(/^\/api\/orders\/(\d+)\/pay$/);
  if (payMatch && req.method === 'POST') {
    const order = orders.get(Number(payMatch[1]));
    if (!order) return send(res, 404, { error: 'not_found' });
    const body = await readBody(req);
    order.status = 'paid';
    order.tradeNo = body.tradeNo || null;
    order.paidAt = new Date().toISOString();
    return send(res, 200, order);
  }

  const orderMatch = pathname.match(/^\/api\/orders\/(\d+)$/);
  if (orderMatch && req.method === 'GET') {
    // УЯЗВИМОСТЬ (IDOR, подложена намеренно): нет проверки order.ownerId === текущий клиент.
    // Любой клиент, зная номер заказа, получает имя и телефон владельца.
    const order = orders.get(Number(orderMatch[1]));
    if (!order) return send(res, 404, { error: 'not_found' });
    return send(res, 200, order);
  }

  return send(res, 404, { error: 'not_found' });
}

async function handleStatic(res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = normalize(join(ROOT, rel));
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden');
  try {
    const data = await readFile(file);
    send(res, 200, data, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  } catch {
    send(res, 404, 'not found');
  }
}

/** Запускает сервер; возвращает { server, port, close }. Используется и из capture-evidence.mjs. */
export function startServer(port = DEFAULT_PORT) {
  reset();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
      else await handleStatic(res, url.pathname);
    } catch (err) {
      send(res, 500, { error: String(err) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1]);
if (isMain) {
  startServer().then(({ port }) => {
    console.log(`Coffee Go (демо) запущен: http://127.0.0.1:${port}`);
  });
}
