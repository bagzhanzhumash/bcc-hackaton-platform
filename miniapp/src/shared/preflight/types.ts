// Данные Preflight для мини-аппа: компактный срез ответов API платформы (см. scripts/export-preflight-data.mjs).

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'draft' | 'auto_check' | 'in_review' | 'changes_requested' | 'approved' | 'rejected' | 'published';
export type Verdict = 'blocked' | 'ready_with_warnings' | 'ready';
export type Counts = Record<Severity, number>;

export interface PfFinding {
  id: string;
  severity: Severity;
  title: string;
  impact: string;
  fix: string;
  /** Правило или требование: «SecGate MA-SEC-001», «QA Preflight · сценарий bill-05». */
  ref: string;
  /** Файл и строка, если находка указывает на код. */
  where: string;
  platforms: string[];
}

export interface PfService {
  total: number;
  passed: number;
  skipped: number;
  counts: Counts;
  findings: PfFinding[];
}

export interface PfSubmission {
  id: string;
  appName: string;
  partner: string;
  version: string;
  source: 'h5' | 'mpaas';
  status: Status;
  updatedAt: string;
  history: { at: string; status: Status }[];
  decision: { outcome: string; reviewer: string; decidedAt: string; risks: number } | null;
  run: { number: number; verdict: Verdict; counts: Counts & { passed: number; total: number }; security: PfService; qa: PfService } | null;
}
