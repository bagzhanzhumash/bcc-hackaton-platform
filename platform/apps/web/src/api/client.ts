import type {
  CheckRun, CreateSubmissionInput, DecisionInput, OwnershipTokenResponse, OwnershipVerifyResponse, PartnerReport, ResubmitInput,
  Submission, SubmissionDetail, SubmissionListItem,
} from '@preflight/shared';
import { API_BASE } from '@preflight/shared';

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API_BASE + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const partnerQuery = (partner?: string) => (partner ? `?partner=${encodeURIComponent(partner)}` : '');

const post = <T,>(path: string, body?: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });

export const api = {
  /** Без partner — все заявки (проверяющий); с partner — только заявки этого партнёра. */
  listSubmissions: (partner?: string) =>
    req<SubmissionListItem[]>(partner ? `/submissions?partner=${encodeURIComponent(partner)}` : '/submissions'),
  /** С partner — представление для портала партнёра (без внутренних заметок банка, чужая заявка → 404). */
  getSubmission: (id: string, partner?: string) => req<SubmissionDetail>(`/submissions/${id}${partnerQuery(partner)}`),
  getPartnerReport: (id: string, partner?: string) => req<PartnerReport>(`/submissions/${id}/report${partnerQuery(partner)}`),
  createSubmission: (input: CreateSubmissionInput) => post<Submission>('/submissions', input),
  resubmit: (id: string, input: ResubmitInput) => post<Submission>(`/submissions/${id}/resubmit`, input),
  decide: (id: string, input: DecisionInput) => post<Submission>(`/submissions/${id}/decision`, input),
  publish: (id: string) => post<Submission>(`/submissions/${id}/publish`),
  getRun: (id: string, partner?: string) => req<CheckRun>(`/runs/${id}${partnerQuery(partner)}`),
  ownershipToken: (domain: string) => post<OwnershipTokenResponse>('/ownership/token', { domain }),
  verifyOwnership: (domain: string, token: string) => post<OwnershipVerifyResponse>('/ownership/verify', { domain, token }),
  resetDemo: () => post<{ ok: true }>('/demo/reset'),
};
