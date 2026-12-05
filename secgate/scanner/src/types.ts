export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Category = 'business_logic' | 'auth' | 'injection' | 'secrets' | 'privacy' | 'platform' | 'config' | 'supply_chain';
export type Side = 'client' | 'server';
export type Verdict = 'confirmed' | 'rejected' | 'uncertain' | 'unverified';

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export const CATEGORIES: Category[] = ['business_logic', 'auth', 'injection', 'secrets', 'privacy', 'platform', 'config', 'supply_chain'];

export interface Location {
  file: string;
  line: number;
}

/** Находка — ровно то, что уходит платформе по контракту (плюс служебные поля). */
export interface Finding {
  id: string;
  rule_id: string;
  title: string;
  severity: Severity;
  category: Category;
  side: Side;
  file: string;
  line: number;
  evidence: string;
  impact: string;
  fix: string;
  related: Location[];
  confidence: number;
  confirmed_by: string[];
  needs_attention: boolean;
  /** служебное: откуда пришла и что сказал проверяющий */
  source: 'rules' | 'agent' | 'sca';
  verdict: Verdict;
  verifier_note?: string;
  task_id?: string;
}

export interface Submission {
  application_id?: string;
  partner?: string;
  app_id: string;
  app_name?: string;
  version: string;
  declared_domains: string[];
  declared_bridges?: string[];
}

export interface Endpoint {
  method: string;
  path: string;
  file: string;
  line: number;
}

export interface Inventory {
  files: number;
  lines: number;
  pages: number;
  page_list: string[];
  size_kb: number;
  domains: string[];
  undeclared_domains: string[];
  my_apis: string[];
  bridges: string[];
  server_endpoints: number;
  endpoints: Endpoint[];
  /** откуда эндпоинты: серверный код из пакета или запросы мини-аппа (сервер — чёрный ящик) */
  endpoints_from?: 'server' | 'client';
}

export interface StageInfo {
  name: string;
  title: string;
  ms: number;
  note: string;
}

export interface HunterTrace {
  task_id: string;
  title: string;
  checklist: string;
  files: string[];
  steps: number;
  tool_calls: { tool: string; arg: string }[];
  reported: number;
  evidence_rejected: number;
  error?: string;
}

export interface Usage {
  deepseek_input: number;
  deepseek_output: number;
  claude_input: number;
  claude_output: number;
  llm_calls: number;
  /** входные токены, которые DeepSeek взял из своего кеша префиксов (в ~10 раз дешевле) */
  deepseek_cache?: number;
}

export interface MetricRow {
  id: string;
  title: string;
  severity: Severity;
  expected: string;
  found: boolean;
  by: string[];
  finding_ids: string[];
}

export interface Metric {
  planted: number;
  found: number;
  recall: number;
  extra: number;
  rows: MetricRow[];
}

export interface ScanResult {
  scan_id: string;
  status: 'done' | 'failed';
  app_id: string;
  version: string;
  version_hash: string;
  engine: {
    orchestrator: string;
    workers: string;
    rules_version: string;
    mode: 'full' | 'rules-only';
  };
  started_at: string;
  finished_at: string;
  risk_score: number;
  verdict_hint: 'approve' | 'rework';
  inventory: Inventory;
  findings: Finding[];
  /** расширения сверх контракта: для отчёта и слайдов */
  submission: Submission;
  pipeline: StageInfo[];
  hunters: HunterTrace[];
  stats: {
    rule_hits: number;
    agent_candidates: number;
    evidence_rejected: number;
    merged: number;
    verifier_confirmed: number;
    verifier_rejected: number;
    verifier_uncertain: number;
  };
  usage: Usage;
  metric?: Metric;
  error?: string;
}
