// Хранилище: Postgres (PGlite — настоящий Postgres 17 в WASM) + pgvector.
// Таблицы: проверки, скоуп, доска гипотез, находки, лента событий, аудит, трафик, доказательства, память.
// Агенты к базе напрямую не ходят — только через инструменты mem.* / board.* (см. tools.ts).
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { paths } from './config';

const SCHEMA = `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS scans (
  id text PRIMARY KEY,
  app_id text, app_name text, partner text, version text, application_id text,
  target_dir text, target_url text,
  status text NOT NULL DEFAULT 'queued',
  stage text, mode text, engine jsonb,
  budget jsonb, spent jsonb, inventory jsonb, stats jsonb,
  risk_score int, verdict_hint text,
  decision text, decision_note text, decided_by text, decided_at timestamptz,
  error text,
  created_at timestamptz DEFAULT now(), started_at timestamptz, finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS scope_rules (
  id serial PRIMARY KEY, scan_id text, actor text NOT NULL, host text NOT NULL, port int, note text
);

CREATE TABLE IF NOT EXISTS hypotheses (
  id text PRIMARY KEY, scan_id text NOT NULL,
  title text, class text, endpoint text, file text, line int,
  rationale text, test_idea text, severity text, author text, rule_id text, params jsonb,
  status text NOT NULL DEFAULT 'proposed',
  skeptic_score real, skeptic_note text,
  worker text, result_note text, finding_id text,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS findings (
  id text PRIMARY KEY, scan_id text NOT NULL, hypothesis_id text,
  title text, severity text, category text, side text,
  file text, line int, code_evidence text,
  impact text, fix text, plain text,
  poc jsonb, proof jsonb,
  status text, source text, rule_id text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS timeline (
  id bigserial PRIMARY KEY, scan_id text, at timestamptz DEFAULT now(),
  actor text, kind text, text text, data jsonb
);

CREATE TABLE IF NOT EXISTS audit (
  id bigserial PRIMARY KEY, scan_id text, at timestamptz DEFAULT now(),
  actor text, action text, target text, detail jsonb, ok boolean DEFAULT true
);

CREATE TABLE IF NOT EXISTS traffic (
  id bigserial PRIMARY KEY, scan_id text, at timestamptz DEFAULT now(),
  actor text, method text, url text, host text, port int,
  decision text, reason text, status int, ms int,
  req_sha text, resp_sha text, req_size int, resp_size int
);

CREATE TABLE IF NOT EXISTS evidence_blobs (
  sha256 text PRIMARY KEY, size int, kind text, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memory (
  id bigserial PRIMARY KEY, scan_id text, kind text, text text, tags text[],
  embedding vector(384), created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mpaas_submissions (
  id text PRIMARY KEY, source text, app_id text, app_name text, version text, partner text,
  package_sha256 text, files int, callback_url text, callback_status text, callback_at timestamptz,
  scan_id text, status text, received_at timestamptz DEFAULT now()
);

-- Сессии агентов: главный агент и его субагенты. Полные транскрипты — здесь, а в модель уходит только нужное.
CREATE TABLE IF NOT EXISTS agent_sessions (
  id text PRIMARY KEY, scan_id text NOT NULL, parent_id text,
  role text NOT NULL, title text, hypothesis_id text,
  status text NOT NULL DEFAULT 'running', model text,
  tok_in int DEFAULT 0, tok_cache int DEFAULT 0, tok_out int DEFAULT 0, calls int DEFAULT 0, compactions int DEFAULT 0,
  summary text,
  started_at timestamptz DEFAULT now(), finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS agent_messages (
  id bigserial PRIMARY KEY, session_id text NOT NULL, scan_id text NOT NULL, at timestamptz DEFAULT now(),
  role text NOT NULL, kind text NOT NULL, name text, content text, size int, ok boolean
);

-- Общие факты проверки: субагенты делятся найденным через БД, а не через чужие транскрипты
CREATE TABLE IF NOT EXISTS facts (
  id bigserial PRIMARY KEY, scan_id text NOT NULL, session_id text, text text NOT NULL,
  embedding vector(384), at timestamptz DEFAULT now()
);

-- Кеш вердиктов: гипотеза на неизменённом коде второй раз не проверяется
CREATE TABLE IF NOT EXISTS verdict_cache (
  fingerprint text PRIMARY KEY, class text, endpoint text, outcome text, note text,
  scan_id text, poc jsonb, at timestamptz DEFAULT now()
);
-- Повторы PoC оператором: «провалидировано человеком» — с результатом каждой проверки
CREATE TABLE IF NOT EXISTS finding_replays (
  id bigserial PRIMARY KEY, finding_id text NOT NULL, scan_id text NOT NULL, actor text,
  passed boolean, checks jsonb, steps jsonb, error text, at timestamptz DEFAULT now()
);
-- цель живой проверки: песочница или dev-сервер партнёра (адрес, хосты, лимит, согласие, тестовые учётки)
ALTER TABLE scans ADD COLUMN IF NOT EXISTS target jsonb;
-- SCA: итог npm audit по манифестам пакета; кеш — по хешу манифеста и lock-файла
ALTER TABLE scans ADD COLUMN IF NOT EXISTS sca jsonb;
CREATE TABLE IF NOT EXISTS sca_cache (key text PRIMARY KEY, result jsonb, at timestamptz DEFAULT now());
-- «исправил → перепроверили»: сравнение с прошлой версией того же мини-аппа
ALTER TABLE scans ADD COLUMN IF NOT EXISTS fix_check jsonb;
ALTER TABLE scans ADD COLUMN IF NOT EXISTS code_hash text;
-- шагов было у исполнителя, когда он сдался: «не подтвердилось» при меньшем бюджете не мешает перепроверке
ALTER TABLE verdict_cache ADD COLUMN IF NOT EXISTS steps_budget int;

-- Скиллы: инструкции, которые агенты подгружают по требованию (в промпт идёт только оглавление)
CREATE TABLE IF NOT EXISTS skills (
  name text PRIMARY KEY, title text, description text, body text,
  tags text[] DEFAULT '{}', classes text[] DEFAULT '{}', agents text[] DEFAULT '{}',
  enabled boolean DEFAULT true, source text DEFAULT 'user',
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS skill_calls (
  id bigserial PRIMARY KEY, skill text NOT NULL, scan_id text, session_id text, role text, at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS operator_directives (
  id bigserial PRIMARY KEY, scan_id text NOT NULL, text text NOT NULL, at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sess_scan ON agent_sessions (scan_id);
CREATE INDEX IF NOT EXISTS amsg_sess ON agent_messages (session_id, id);
CREATE INDEX IF NOT EXISTS facts_scan ON facts (scan_id);
CREATE INDEX IF NOT EXISTS skill_calls_skill ON skill_calls (skill);
CREATE INDEX IF NOT EXISTS timeline_scan ON timeline (scan_id, id);
CREATE INDEX IF NOT EXISTS traffic_scan ON traffic (scan_id, id);
CREATE INDEX IF NOT EXISTS audit_scan ON audit (scan_id, id);
CREATE INDEX IF NOT EXISTS hyp_scan ON hypotheses (scan_id);
`;

let instance: PGlite | null = null;

export async function openDb(): Promise<PGlite> {
  if (instance) return instance;
  mkdirSync(paths.pg, { recursive: true });
  const db = new PGlite(paths.pg, { extensions: { vector } });
  await db.exec(SCHEMA);
  // проверки, оборванные перезапуском, честно помечаем
  await db.query(
    "UPDATE scans SET status = 'failed', error = 'платформа перезапущена во время проверки', finished_at = now() WHERE status IN ('queued','running')"
  );
  await db.query("UPDATE agent_sessions SET status = 'failed', summary = coalesce(summary, 'прервано перезапуском'), finished_at = now() WHERE status = 'running'");
  instance = db;
  return db;
}

export function db(): PGlite {
  if (!instance) throw new Error('БД не открыта');
  return instance;
}

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await db().query<T>(sql, params as never[]);
  return r.rows;
}

export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(sql, params))[0];
}
