/**
 * Источник данных консоли проверяющего.
 * Работает через API (apps/api). Если API недоступен (сеть или 5xx от прокси) — переключается
 * на резервные демо-данные из demoData.ts, чтобы демо не останавливалось. Режим виден в интерфейсе.
 */
import type {
  CheckRun,
  DecisionInput,
  Submission,
  SubmissionDetail,
  SubmissionListItem,
} from '@preflight/shared';
import { api, ApiError } from '../api/client';
import { demoRunAt } from '../fixtures/demoRun';
import { createDemoStore, type DemoStore } from './demoData';

let offline = false;
let store: DemoStore | null = null;
const listeners = new Set<(v: boolean) => void>();

function getStore(): DemoStore {
  if (!store) store = createDemoStore();
  return store;
}

function setOffline(v: boolean) {
  if (offline === v) return;
  offline = v;
  listeners.forEach((l) => l(v));
}

export function isOffline() {
  return offline;
}

export function subscribeOffline(fn: (v: boolean) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Сеть недоступна (клиент v2 отдаёт status 0) или прокси Vite вернул 5xx — значит, API не запущен. */
function isUnavailable(e: unknown) {
  return !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
}

/** API уже отвечал в этой сессии — временный сбой не должен подменять живые данные демо-данными. */
let everOnline = false;

async function withFallback<T>(online: () => Promise<T>, local: () => T | Promise<T>): Promise<T> {
  if (offline) return local();
  try {
    const res = await online();
    everOnline = true;
    return res;
  } catch (e) {
    if (!everOnline && isUnavailable(e)) {
      setOffline(true);
      return local();
    }
    throw e;
  }
}

const LIVE_RUN_MS = 15_000;

// ───────────── Локальная реализация ─────────────

function localRun(id: string): CheckRun {
  const s = getStore();
  const run = s.runs.find((r) => r.id === id);
  if (!run) throw new ApiError(404, 'Прогон не найден');
  if (id in s.liveRuns) {
    if (!s.liveRuns[id]) s.liveRuns[id] = Date.now();
    const p = (Date.now() - s.liveRuns[id]) / LIVE_RUN_MS;
    if (p < 1) return demoRunAt(p, run);
    // Прогон «завершился» — заявка уходит на ревью.
    delete s.liveRuns[id];
    const sub = s.submissions.find((x) => x.id === run.submissionId);
    if (sub && sub.status === 'auto_check') {
      sub.status = 'in_review';
      sub.updatedAt = new Date().toISOString();
      sub.history.push({ at: sub.updatedAt, status: 'in_review', actor: 'system', note: 'Автопроверка завершена' });
    }
  }
  return run;
}

function runSummary(r: CheckRun): SubmissionDetail['runs'][number] {
  return { id: r.id, number: r.number, version: r.version, state: r.state, verdict: r.verdict, counts: r.counts, startedAt: r.startedAt, finishedAt: r.finishedAt };
}

function currentRunOf(sub: Submission): CheckRun | undefined {
  const runId = sub.versions[sub.versions.length - 1]?.runId;
  if (!runId) return undefined;
  const s = getStore();
  if (runId in s.liveRuns) return localRun(runId);
  return s.runs.find((r) => r.id === runId);
}

function localList(): SubmissionListItem[] {
  return getStore().submissions.map((sub) => {
    const run = currentRunOf(sub);
    return {
      id: sub.id,
      appName: sub.appName,
      partnerName: sub.partnerName,
      version: sub.versions[sub.versions.length - 1]?.version ?? '—',
      status: sub.status,
      sourceType: sub.sourceType,
      updatedAt: sub.updatedAt,
      verdict: run?.state === 'done' ? run.verdict : undefined,
      counts: run?.state === 'done' ? run.counts : undefined,
      runState: run?.state,
    };
  });
}

function localDetail(id: string): SubmissionDetail {
  const s = getStore();
  const sub = s.submissions.find((x) => x.id === id);
  if (!sub) throw new ApiError(404, 'Заявка не найдена');
  const currentRun = currentRunOf(sub);
  const runs = s.runs.filter((r) => r.submissionId === id).sort((a, b) => a.number - b.number)
    .map((r) => (r.id === currentRun?.id ? runSummary(currentRun) : runSummary(r)));
  return { submission: structuredClone(sub), currentRun: currentRun && structuredClone(currentRun), runs };
}

function localDecide(id: string, input: DecisionInput): Submission {
  const s = getStore();
  const sub = s.submissions.find((x) => x.id === id);
  if (!sub) throw new ApiError(404, 'Заявка не найдена');
  if (sub.status !== 'in_review') throw new ApiError(409, 'Решение можно принять только по заявке в статусе «На ревью»');
  const run = currentRunOf(sub);
  if (!run || run.state !== 'done') throw new ApiError(409, 'Автопроверка ещё не завершена');
  if (input.outcome === 'approved') {
    if (run.findings.some((f) => f.severity === 'critical')) {
      throw new ApiError(409, 'Нельзя одобрить: в прогоне есть критичные находки');
    }
    const risks = new Set((input.acceptedRisks ?? []).filter((r) => r.justification.trim() && r.fixDeadline).map((r) => r.findingId));
    const missing = run.findings.filter((f) => f.severity === 'high' && !risks.has(f.id));
    if (missing.length) throw new ApiError(409, `Нужно принять риск по каждой высокой находке: ${missing.map((f) => f.title).join('; ')}`);
  }
  if (!input.comment.trim() && input.outcome !== 'approved') throw new ApiError(400, 'Комментарий партнёру обязателен');
  if (input.outcome === 'rejected' && !input.reasonCode) throw new ApiError(400, 'Укажите код причины');
  const now = new Date().toISOString();
  sub.decision = {
    outcome: input.outcome,
    reviewer: input.reviewer,
    decidedAt: now,
    runId: run.id,
    comment: input.comment,
    internalNote: input.internalNote,
    acceptedRisks: input.acceptedRisks ?? [],
    resubmitDeadline: input.resubmitDeadline,
    reasonCode: input.reasonCode,
  };
  sub.status = input.outcome;
  sub.updatedAt = now;
  sub.history.push({ at: now, status: input.outcome, actor: 'reviewer', note: input.comment || undefined });
  return structuredClone(sub);
}

// ───────────── Публичный интерфейс ─────────────

export const reviewerData = {
  listSubmissions: () => withFallback(() => api.listSubmissions(), localList),
  getSubmission: (id: string) => withFallback(() => api.getSubmission(id), () => localDetail(id)),
  getRun: (id: string) => withFallback(() => api.getRun(id), () => structuredClone(localRun(id))),
  // Решение не уходит в резервный стор при сбое живого API: иначе «Заявка одобрена» покажется, а на сервере ничего не изменится.
  decide: async (id: string, input: DecisionInput) => (offline ? localDecide(id, input) : api.decide(id, input)),
};
