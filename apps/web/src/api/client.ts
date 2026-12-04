import type {
  CheckRun, CreateSubmissionInput, DecisionInput, PartnerReport, ResubmitInput,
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

const post = <T,>(path: string, body?: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });

export const api = {
  listSubmissions: () => req<SubmissionListItem[]>('/submissions'),
  getSubmission: (id: string) => req<SubmissionDetail>(`/submissions/${id}`),
  getPartnerReport: (id: string) => req<PartnerReport>(`/submissions/${id}/report`),
  createSubmission: (input: CreateSubmissionInput) => post<Submission>('/submissions', input),
  resubmit: (id: string, input: ResubmitInput) => post<Submission>(`/submissions/${id}/resubmit`, input),
  decide: (id: string, input: DecisionInput) => post<Submission>(`/submissions/${id}/decision`, input),
  publish: (id: string) => post<Submission>(`/submissions/${id}/publish`),
  getRun: (id: string) => req<CheckRun>(`/runs/${id}`),
  ownershipToken: (domain: string) => post<{ token: string; fileUrl: string; dnsRecord: string }>('/ownership/token', { domain }),
  verifyOwnership: (domain: string, token: string) => post<{ verified: boolean; method: 'file' | 'dns'; checkedAt: string }>('/ownership/verify', { domain, token }),
  resetDemo: () => post<{ ok: true }>('/demo/reset'),
};
