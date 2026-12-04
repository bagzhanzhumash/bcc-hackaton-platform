import {
  SEVERITY_ORDER,
  type CheckResult,
  type CheckRun,
  type Finding,
  type ServiceKind,
  type Severity,
  type SubmissionListItem,
  type SubmissionStatus,
} from '@preflight/shared';
import { plural } from '../components';

/** Имя проверяющего в демо (до Keycloak). */
export const DEMO_REVIEWER = 'Демо Проверяющий (ИБ/QA)';

export const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function sortFindings<F extends Finding>(list: F[]): F[] {
  return [...list].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
}

export function countFindings(findings: Finding[]): Record<Severity, number> {
  const c: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  findings.forEach((f) => { c[f.severity] += 1; });
  return c;
}

export function worstSeverity(findings: Finding[]): Severity | undefined {
  return SEVERITY_ORDER.find((s) => findings.some((f) => f.severity === s));
}

// ───────────── Сравнение прогонов (по checkId) ─────────────

export interface RunDiff {
  fixed: Finding[];
  added: Finding[];
  remained: Finding[];
}

export function diffRuns(prev: CheckRun, cur: CheckRun): RunDiff {
  const prevIds = new Set(prev.findings.map((f) => f.checkId));
  const curIds = new Set(cur.findings.map((f) => f.checkId));
  return {
    fixed: sortFindings(prev.findings.filter((f) => !curIds.has(f.checkId))),
    added: sortFindings(cur.findings.filter((f) => !prevIds.has(f.checkId))),
    remained: sortFindings(cur.findings.filter((f) => prevIds.has(f.checkId))),
  };
}

// ───────────── Матрица категорий ─────────────

export interface CategoryRow {
  category: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  findings: Finding[];
  worst?: Severity;
}

export function categoryMatrix(run: CheckRun, service: ServiceKind): CategoryRow[] {
  const checks = run.checks.filter((c) => c.service === service);
  const cats = Array.from(new Set(checks.map((c) => c.category)));
  return cats.map((category) => {
    const list = checks.filter((c) => c.category === category);
    const ids = new Set(list.map((c) => c.findingId).filter(Boolean));
    const findings = run.findings.filter((f) => ids.has(f.id));
    return {
      category,
      total: list.length,
      passed: list.filter((c) => c.status === 'passed').length,
      failed: list.filter((c) => c.status === 'failed').length,
      skipped: list.filter((c) => c.status === 'skipped').length,
      findings,
      worst: worstSeverity(findings),
    };
  });
}

export function serviceStats(run: CheckRun, service: ServiceKind) {
  const checks = run.checks.filter((c) => c.service === service);
  const findings = run.findings.filter((f) => f.service === service);
  return {
    total: checks.length,
    passed: checks.filter((c) => c.status === 'passed').length,
    failed: checks.filter((c) => c.status === 'failed').length,
    skipped: checks.filter((c) => c.status === 'skipped').length,
    findings,
    counts: countFindings(findings),
  };
}

export const CHECK_STATUS_LABEL: Record<CheckResult['status'], string> = {
  passed: 'Пройдена',
  failed: 'Провалена',
  skipped: 'Пропущена',
  running: 'Выполняется',
  pending: 'Ожидает',
};

// ───────────── Очередь ─────────────

export type QueueTab = 'review' | 'auto' | 'changes' | 'done' | 'all';

export const QUEUE_TAB_STATUSES: Record<QueueTab, SubmissionStatus[] | null> = {
  review: ['in_review'],
  auto: ['auto_check'],
  changes: ['changes_requested'],
  done: ['approved', 'rejected', 'published'],
  all: null,
};

const STATUS_RANK: Record<SubmissionStatus, number> = {
  in_review: 0,
  auto_check: 1,
  changes_requested: 2,
  draft: 3,
  approved: 4,
  published: 5,
  rejected: 6,
};

/** Сначала «На ревью», внутри — по критичности (критичные, затем высокие), затем дольше ждущие. */
export function sortQueue(items: SubmissionListItem[]): SubmissionListItem[] {
  return [...items].sort((a, b) => {
    const s = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (s) return s;
    const ac = a.counts, bc = b.counts;
    const crit = (bc?.critical ?? 0) - (ac?.critical ?? 0);
    if (crit) return crit;
    const high = (bc?.high ?? 0) - (ac?.high ?? 0);
    if (high) return high;
    const ta = Date.parse(a.updatedAt), tb = Date.parse(b.updatedAt);
    return a.status === 'in_review' ? ta - tb : tb - ta;
  });
}

// ───────────── Время и сроки ─────────────

/** «2 ч 15 мин», «3 дн 4 ч», «12 мин». */
export function formatAge(fromIso: string, now = Date.now()): string {
  const ms = Math.max(0, now - Date.parse(fromIso));
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${Math.max(1, min)} мин`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} ч${min % 60 ? ` ${min % 60} мин` : ''}`;
  const d = Math.floor(h / 24);
  return `${d} ${plural(d, ['день', 'дня', 'дней'])}${h % 24 ? ` ${h % 24} ч` : ''}`;
}

export function ageHours(fromIso: string, now = Date.now()): number {
  return (now - Date.parse(fromIso)) / 3_600_000;
}

/** ISO-дата (YYYY-MM-DD) через n дней. */
export function addDays(n: number, from = new Date()): string {
  const d = new Date(from.getTime() + n * 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const longDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
/** «19 декабря 2026 г.» для ISO-даты без времени. */
export function formatDay(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? '—' : longDate.format(d);
}

export function findingsWord(n: number) {
  return plural(n, ['находка', 'находки', 'находок']);
}

export function criticalWord(n: number) {
  return plural(n, ['критичная находка', 'критичные находки', 'критичных находок']);
}

export function highWord(n: number) {
  return plural(n, ['высокая находка', 'высокие находки', 'высоких находок']);
}
