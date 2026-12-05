import type {
  CheckRun, CreateSubmissionInput, DecisionInput, OwnershipTokenResponse, OwnershipVerifyResponse, PartnerReport, ResubmitInput,
  Submission, SubmissionDetail, SubmissionListItem,
} from '@preflight/shared';
import { API_BASE } from '@preflight/shared';

/** Ошибка API: status — HTTP-код (409 — нарушено правило домена, 404 — нет заявки/чужая заявка), message — текст сервера. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, 'Сервер недоступен');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    // Прокси vite отвечает 500 без тела, если API не запущен.
    if (!body.error && res.status >= 500) throw new ApiError(0, 'Сервер недоступен');
    throw new ApiError(res.status, body.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

const partnerQuery = (partner?: string) => (partner ? `?partner=${encodeURIComponent(partner)}` : '');
const post = <T,>(path: string, body?: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });

/** Клиент API (/api проксируется vite на http://localhost:8787). Методы совпадают с v1. */
export const api = {
  /** Без partner — все заявки (проверяющий); с partner — только заявки этого партнёра. */
  listSubmissions: (partner?: string) => req<SubmissionListItem[]>(`/submissions${partnerQuery(partner)}`),
  /** С partner — представление для портала партнёра (без внутренних заметок банка, чужая заявка → 404). */
  getSubmission: (id: string, partner?: string) => req<SubmissionDetail>(`/submissions/${id}${partnerQuery(partner)}`),
  getPartnerReport: (id: string, partner?: string) => req<PartnerReport>(`/submissions/${id}/report${partnerQuery(partner)}`),
  createSubmission: (input: CreateSubmissionInput) => post<Submission>('/submissions', input),
  resubmit: (id: string, input: ResubmitInput) => post<Submission>(`/submissions/${id}/resubmit`, input),
  /** 409 — одобрение при критичных или высокие без acceptedRisks. */
  decide: (id: string, input: DecisionInput) => post<Submission>(`/submissions/${id}/decision`, input),
  publish: (id: string) => post<Submission>(`/submissions/${id}/publish`),
  /** Полный прогон; с partner — санитизированный (для портала партнёра). Опрашивать раз в 1 с. */
  getRun: (id: string, partner?: string) => req<CheckRun>(`/runs/${id}${partnerQuery(partner)}`),
  ownershipToken: (domain: string) => post<OwnershipTokenResponse>('/ownership/token', { domain }),
  verifyOwnership: (domain: string, token: string) => post<OwnershipVerifyResponse>('/ownership/verify', { domain, token }),
  resetDemo: () => post<{ ok: true }>('/demo/reset'),
};

/** Понятный текст ошибки для интерфейса. */
export function errorMessage(e: unknown, fallback = 'Не удалось выполнить запрос'): string {
  if (e instanceof ApiError) return e.status === 0 ? 'Сервер недоступен. Проверьте, что API запущен (npm run dev:v2).' : e.message || fallback;
  return e instanceof Error ? e.message : fallback;
}
