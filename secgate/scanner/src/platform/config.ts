// Настройки платформы. Всё слушает только 127.0.0.1.
import { join } from 'node:path';
import { SCANNER_ROOT } from '../env';

export const ROOT = join(SCANNER_ROOT, '..');

export const ports = {
  ui: Number(process.env.SECGATE_PORT || 8800),
  proxy: Number(process.env.SCOPE_PROXY_PORT || 8801),
  target: Number(process.env.TARGET_PORT || 8802),
  sms: Number(process.env.SMS_PORT || 8803)
};

export const paths = {
  data: process.env.SECGATE_DATA || join(ROOT, 'data'),
  get pg() {
    return join(this.data, 'pg');
  },
  get evidence() {
    return join(this.data, 'evidence');
  },
  ui: join(SCANNER_ROOT, 'ui'),
  lab: join(ROOT, 'lab'),
  testbed: join(ROOT, 'testbed')
};

export const TARGET_URL = `http://127.0.0.1:${ports.target}`;
export const CANARY_HOST = 'canary.secgate.lab';

export interface Budget {
  /** сколько исполнителей работают одновременно */
  max_workers: number;
  /** шагов (вызовов инструментов) на одного исполнителя */
  worker_steps: number;
  /** HTTP-запросов к цели на всю проверку */
  http_requests: number;
  /** токенов LLM на всю проверку */
  llm_tokens: number;
  /** лимит по времени, минут */
  minutes: number;
}

export const DEFAULT_BUDGET: Budget = {
  max_workers: 3,
  worker_steps: 16,
  http_requests: 400,
  llm_tokens: 2_500_000,
  minutes: 20
};

export interface Spent {
  http_requests: number;
  blocked_requests: number;
  llm_tokens: number;
  llm_calls: number;
  tool_calls: number;
  workers: number;
  /** входные токены из кеша DeepSeek — в бюджет идут с весом 0.1 */
  llm_cache?: number;
  /** гипотезы, которые не стали перепроверять: тот же код уже проверен раньше */
  reused?: number;
}

export const emptySpent = (): Spent => ({
  http_requests: 0,
  blocked_requests: 0,
  llm_tokens: 0,
  llm_calls: 0,
  tool_calls: 0,
  workers: 0,
  llm_cache: 0,
  reused: 0
});
