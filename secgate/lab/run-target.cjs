// Стенд цели: запускает бэкенд партнёра «Зерно» как есть (testbed/zerno-coffee/server/src/index.js).
// Что подменяет стенд — и только это:
//   1) модуль `pg` → PGlite в памяти (Postgres 17 в WASM), схема и тестовые данные ниже;
//   2) глобальный fetch цели → всегда через scope-прокси (default-deny). Так SSRF и любые
//      исходящие запросы цели видны оператору и не выходят за границу проверки;
//   3) СМС-шлюз → заглушка на 127.0.0.1:8803 (в скоупе для цели).
// Сеть: слушает только 127.0.0.1.
'use strict';
const path = require('node:path');
const http = require('node:http');
const Module = require('node:module');

const TARGET_PORT = Number(process.env.TARGET_PORT || 8802);
const SMS_PORT = Number(process.env.SMS_PORT || 8803);
const PROXY_PORT = Number(process.env.SCOPE_PROXY_PORT || 8801);
const ENTRY = path.resolve(__dirname, '..', 'testbed', 'zerno-coffee', 'server', 'src', 'index.js');

// ---------- 1. БД: PGlite вместо pg ----------
let dbReady;
function startDb() {
  dbReady = (async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const db = new PGlite();
    await db.exec(`
      CREATE TABLE users (
        id serial PRIMARY KEY, phone text UNIQUE NOT NULL, name text, is_vip boolean DEFAULT false,
        bonus integer DEFAULT 0, bank_user_id text UNIQUE, created_at timestamptz DEFAULT now()
      );
      CREATE TABLE orders (
        id serial PRIMARY KEY, user_id integer REFERENCES users(id), items jsonb, amount numeric,
        cashback integer DEFAULT 0, trade_no text UNIQUE, status text, created_at timestamptz DEFAULT now()
      );
      CREATE TABLE promo_codes (id serial PRIMARY KEY, code text UNIQUE, percent integer, used boolean DEFAULT false);
      CREATE TABLE promo_activations (id serial PRIMARY KEY, promo_id integer, user_id integer, created_at timestamptz DEFAULT now());

      INSERT INTO users (phone, name, is_vip, bonus, bank_user_id) VALUES
        ('77010000001', 'Айгерим (клиент)', true, 1200, 'bcc-7f3a91c2'),
        ('77010000002', 'Тимур (клиент)', false, 300, 'bcc-1b22e0d4'),
        ('77010000003', 'Оператор кофейни', false, 0, NULL);
      -- пул тестовых учёток для проверки (партнёр выдаёт их вместе с заявкой)
      INSERT INTO users (phone, name, is_vip, bonus, bank_user_id)
        SELECT '770200000' || lpad(g::text, 2, '0'), 'Тестовая учётка ' || g, false, 300, 'bcc-test-' || lpad(g::text, 2, '0') FROM generate_series(1, 12) g;
      INSERT INTO orders (user_id, items, amount, cashback, trade_no, status) VALUES
        (1, '[{"id":"latte","qty":2,"price":1500}]', 3000, 300, 'ZRN0a11ce000001', 'paid'),
        (1, '[{"id":"croissant","qty":1,"price":900}]', 900, 90, 'ZRN0a11ce000002', 'paid'),
        (2, '[{"id":"americano","qty":1,"price":1100}]', 1100, 33, 'ZRN7140000000a1', 'paid');
      INSERT INTO promo_codes (code, percent) VALUES ('WELCOME50', 50), ('ZERNO10', 10);
      INSERT INTO promo_codes (code, percent) SELECT 'TEST' || lpad(g::text, 2, '0'), 20 FROM generate_series(1, 40) g;
    `);
    return db;
  })();
  return dbReady;
}

// у настоящего Postgres по сети каждый запрос — миллисекунды; без этой задержки окна гонок в стенде нет
const DB_LATENCY_MS = Number(process.env.LAB_DB_LATENCY_MS || 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Pool {
  async query(text, params) {
    const db = await dbReady;
    await sleep(DB_LATENCY_MS);
    const r = await db.query(text, params || []);
    return { rows: r.rows, rowCount: r.affectedRows != null ? r.affectedRows : r.rows.length, fields: r.fields };
  }
  async end() {}
}
const pgShim = { Pool };

// ---------- 2. fetch цели → через scope-прокси ----------
function proxiedFetch(input, init) {
  init = init || {};
  const url = String(typeof input === 'string' || input instanceof URL ? input : input.url);
  const method = String(init.method || 'GET').toUpperCase();
  const headers = Object.assign({}, init.headers || {});
  headers['x-secgate-source'] = 'target';
  const body = init.body == null ? null : Buffer.from(typeof init.body === 'string' ? init.body : String(init.body));
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: PROXY_PORT, method, path: url, headers, timeout: 15000 },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const h = new Headers();
          for (const [k, v] of Object.entries(res.headers)) if (v != null) h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
          const noBody = res.statusCode === 204 || res.statusCode === 304;
          resolve(new Response(noBody ? null : buf, { status: res.statusCode || 502, headers: h }));
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('scope-proxy timeout')));
    req.on('error', (e) => reject(new TypeError('fetch failed: ' + e.message)));
    if (body) req.write(body);
    req.end();
  });
}

// ---------- 3. Заглушка СМС-шлюза ----------
const smsLog = [];
function startSms() {
  return new Promise((resolve) => {
    http
      .createServer((req, res) => {
        let raw = '';
        req.on('data', (c) => (raw += c));
        req.on('end', () => {
          smsLog.push({ at: new Date().toISOString(), body: raw.slice(0, 500) });
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ ok: true, id: 'sms-' + smsLog.length }));
        });
      })
      .listen(SMS_PORT, '127.0.0.1', resolve);
  });
}

// ---------- запуск ----------
(async () => {
  process.env.NODE_PATH = path.join(__dirname, 'node_modules');
  Module._initPaths();
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'pg') return pgShim;
    return origLoad.apply(this, arguments);
  };
  globalThis.fetch = proxiedFetch;

  process.env.PORT = String(TARGET_PORT);
  process.env.SMS_GATEWAY_URL = `http://127.0.0.1:${SMS_PORT}/send`;
  process.env.SMS_GATEWAY_TOKEN = 'lab-sms-token';
  delete process.env.JWT_SECRET; // партнёр не задал секрет — сработает значение по умолчанию из кода

  await startDb();
  await startSms();

  // express.listen() без хоста слушает все интерфейсы — ограничиваем стенд локальным адресом
  const origListen = http.Server.prototype.listen;
  http.Server.prototype.listen = function (port, ...rest) {
    if (Number(port) === TARGET_PORT && typeof rest[0] !== 'string') return origListen.call(this, port, '127.0.0.1', ...rest);
    return origListen.call(this, port, ...rest);
  };

  require(ENTRY);
  console.log(`[lab] цель «Зерно»: http://127.0.0.1:${TARGET_PORT} · СМС-заглушка :${SMS_PORT} · исходящий трафик → scope-прокси :${PROXY_PORT}`);
})().catch((e) => {
  console.error('[lab] не стартовал:', e);
  process.exit(1);
});
