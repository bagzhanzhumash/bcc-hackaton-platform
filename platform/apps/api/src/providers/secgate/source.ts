/**
 * Источник данных SecGate (шлюз безопасности мини-аппов, каталог secgate/ монорепо), issue #18.
 *
 * Формат ответа — ScanResult из secgate/scanner/src/types.ts (здесь — только используемые поля).
 * Правила площадки (20 штук) — копия метаданных secgate/scanner/src/rules.ts: id, название, серьёзность, категория.
 * Записи реальных ответов SecGate лежат в recordings/*.json (см. apps/api/README.md, «SecGate»).
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ───────────── Формат SecGate (только используемые поля) ─────────────

export type SgSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type SgCategory = 'business_logic' | 'auth' | 'injection' | 'secrets' | 'privacy' | 'platform' | 'config' | 'supply_chain';

export interface SgFinding {
  id: string;
  rule_id: string;
  title: string;
  severity: SgSeverity;
  category: SgCategory;
  side: 'client' | 'server';
  file: string;
  line: number;
  evidence: string;
  impact: string;
  fix: string;
  confidence: number;
  confirmed_by: string[];
  needs_attention?: boolean;
  source: 'rules' | 'agent' | 'sca';
  verdict: 'confirmed' | 'rejected' | 'uncertain' | 'unverified';
  verifier_note?: string;
}

export interface SgScanResult {
  scan_id: string;
  status: 'done' | 'failed';
  app_id: string;
  version: string;
  engine?: { mode?: string; rules_version?: string };
  started_at?: string;
  finished_at?: string;
  risk_score: number;
  verdict_hint: 'approve' | 'rework';
  inventory: { files: number; lines: number; domains: string[]; undeclared_domains: string[] };
  findings: SgFinding[];
  submission?: { app_id: string; app_name?: string; version: string; declared_domains: string[] };
  error?: string;
}

// ───────────── Правила площадки (secgate/scanner/src/rules.ts) ─────────────

export interface SgRule {
  id: string;
  title: string;
  severity: SgSeverity;
  category: SgCategory;
}

export const SECGATE_RULES: SgRule[] = [
  { id: 'MA-SEC-001', title: 'Секрет или ключ API в коде мини-аппа', severity: 'critical', category: 'secrets' },
  { id: 'MA-NET-001', title: 'Запрос по незашифрованному HTTP', severity: 'high', category: 'privacy' },
  { id: 'MA-NET-002', title: 'Запросы к домену, которого нет в заявке', severity: 'high', category: 'privacy' },
  { id: 'MA-PLAT-001', title: 'Прямой вызов платформенного API в обход мостов', severity: 'high', category: 'platform' },
  { id: 'MA-ID-001', title: 'Личность клиента из супераппа уходит на сервер как доверенные данные', severity: 'high', category: 'auth' },
  { id: 'MA-PAY-002', title: 'Мини-апп сам сообщает серверу об успешной оплате', severity: 'high', category: 'business_logic' },
  { id: 'MA-CODE-001', title: 'Выполнение динамического кода', severity: 'critical', category: 'injection' },
  { id: 'MA-PII-001', title: 'Персональные данные в логах', severity: 'low', category: 'privacy' },
  { id: 'MA-STOR-001', title: 'Токен сессии в незашифрованном хранилище', severity: 'medium', category: 'secrets' },
  { id: 'SRV-INJ-001', title: 'SQL-запрос собирается конкатенацией строк', severity: 'critical', category: 'injection' },
  { id: 'SRV-SEC-001', title: 'Секрет захардкожен в серверном коде', severity: 'high', category: 'secrets' },
  { id: 'SRV-CORS-001', title: 'CORS: произвольный Origin вместе с credentials', severity: 'medium', category: 'config' },
  { id: 'SRV-ERR-001', title: 'Стек-трейс уходит клиенту', severity: 'low', category: 'config' },
  { id: 'SRV-SSRF-001', title: 'Сервер скачивает URL из запроса (SSRF)', severity: 'high', category: 'injection' },
  { id: 'SRV-MONEY-001', title: 'Денежное поле берётся из запроса клиента', severity: 'medium', category: 'business_logic' },
  { id: 'SRV-ID-001', title: 'Сервер выдаёт сессию по bankUserId из запроса', severity: 'critical', category: 'auth' },
  { id: 'AI-INJ-001', title: 'Попытка prompt injection в исходниках', severity: 'high', category: 'injection' },
];

/** Русские названия категорий SecGate — категории проверок ИБ в Preflight. */
export const SECGATE_CATEGORY: Record<SgCategory, string> = {
  secrets: 'Секреты и ключи',
  privacy: 'Персональные данные и сеть',
  auth: 'Аутентификация и личность клиента',
  injection: 'Инъекции и выполнение кода',
  business_logic: 'Деньги и бизнес-логика',
  platform: 'Мосты платформы',
  config: 'Конфигурация сервера',
  supply_chain: 'Зависимости',
};

// ───────────── Записи реальных ответов ─────────────

const HERE = dirname(fileURLToPath(import.meta.url));
export const RECORDINGS_DIR = join(HERE, 'recordings');
export const SAMPLES_DIR = join(HERE, 'samples');
/** <репо>/platform/apps/api/src/providers/secgate → <репо>/platform/apps/demo-miniapp */
export const DEMO_MINIAPP_DIR = resolve(HERE, '..', '..', '..', '..', 'demo-miniapp');

export const RECORDINGS = ['coffee-go', 'hackathon-starter', 'zerno-1.2.0', 'zerno-1.3.0', 'clean-h5'] as const;
export type RecordingKey = (typeof RECORDINGS)[number];

const cache = new Map<RecordingKey, SgScanResult>();

export function loadRecording(key: RecordingKey): SgScanResult {
  const hit = cache.get(key);
  if (hit) return hit;
  const file = join(RECORDINGS_DIR, `${key}.json`);
  if (!existsSync(file)) throw new Error(`нет записи SecGate ${file}`);
  const data = JSON.parse(readFileSync(file, 'utf8')) as SgScanResult;
  if (!Array.isArray(data.findings)) throw new Error(`запись SecGate ${key}: неизвестный формат`);
  cache.set(key, data);
  return data;
}
