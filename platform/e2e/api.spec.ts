/**
 * f. Контракт API: санитизированный отчёт партнёру и правила решений.
 */
import { expect, test } from '@playwright/test';
import type { CheckRun, PartnerReport, SubmissionDetail } from '@preflight/shared';
import { DEMO_PARTNER } from '@preflight/shared';
import { API, resetDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('f1. /report не содержит internalNote и маскирует секреты', async ({ request }) => {
  const detail = (await (await request.get(`${API}/submissions/SUB-1001`)).json()) as SubmissionDetail;
  // У проверяющего внутренние заметки есть — значит, тест осмысленный
  expect(detail.currentRun?.findings.some((f) => f.internalNote)).toBe(true);

  const res = await request.get(`${API}/submissions/SUB-1001/report`);
  expect(res.status()).toBe(200);
  const raw = await res.text();
  expect(raw).not.toContain('internalNote');
  expect(raw).not.toContain('cg_live_DEMO4f9a');

  const report = JSON.parse(raw) as PartnerReport;
  expect(report.mustFix.length).toBeGreaterThan(0);
  expect(report.mustFix.every((f) => f.severity === 'critical' || f.severity === 'high')).toBe(true);
  expect(report.canFixLater.every((f) => f.severity === 'medium' || f.severity === 'low')).toBe(true);
});

test('f2. approved при критичных находках → 409', async ({ request }) => {
  const res = await request.post(`${API}/submissions/SUB-1001/decision`, {
    data: { outcome: 'approved', reviewer: 'E2E', comment: 'Попытка одобрить с критичными' },
  });
  expect(res.status()).toBe(409);
  const body = await res.json();
  expect(body.error).toMatch(/критичн/i);

  const after = (await (await request.get(`${API}/submissions/SUB-1001`)).json()) as SubmissionDetail;
  expect(after.submission.status).toBe('in_review');
});

test('f3. approved при высоких без принятия риска → 409, с принятием риска → 200', async ({ request }) => {
  // SUB-1004 Kino.kz: ready_with_warnings, есть одна высокая
  const detail = (await (await request.get(`${API}/submissions/SUB-1004`)).json()) as SubmissionDetail;
  const highs = detail.currentRun!.findings.filter((f) => f.severity === 'high');
  expect(highs.length).toBeGreaterThan(0);

  const bad = await request.post(`${API}/submissions/SUB-1004/decision`, { data: { outcome: 'approved', reviewer: 'E2E', comment: '' } });
  expect(bad.status()).toBe(409);

  const ok = await request.post(`${API}/submissions/SUB-1004/decision`, {
    data: {
      outcome: 'approved',
      reviewer: 'E2E',
      comment: 'Одобрено с принятием риска',
      acceptedRisks: highs.map((f) => ({ findingId: f.id, justification: 'E2E', fixDeadline: '2027-01-31' })),
    },
  });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).status).toBe('approved');
});

test('f4. отчёт отклонённой заявки — без технических деталей', async ({ request }) => {
  const report = (await (await request.get(`${API}/submissions/SUB-1007/report`)).json()) as PartnerReport;
  expect(report.status).toBe('rejected');
  expect(report.reasonCode).toBeTruthy();
  expect(report.mustFix).toHaveLength(0);
  expect(report.canFixLater).toHaveLength(0);
  expect(report.verdict).toBeUndefined();
  expect(report.counts).toBeUndefined();
});

test('f5. представление для партнёра (?partner=) без внутренних заметок, чужая заявка → 404', async ({ request }) => {
  const q = `?partner=${encodeURIComponent(DEMO_PARTNER)}`;
  const res = await request.get(`${API}/submissions/SUB-1001${q}`);
  expect(res.status()).toBe(200);
  const raw = await res.text();
  expect(raw).not.toContain('internalNote');
  const detail = JSON.parse(raw) as SubmissionDetail;
  expect(detail.currentRun?.findings.length).toBeGreaterThan(0);

  const run = await request.get(`${API}/runs/${detail.currentRun!.id}${q}`);
  expect(run.status()).toBe(200);
  const runRaw = await run.text();
  expect(runRaw).not.toContain('internalNote');
  expect((JSON.parse(runRaw) as CheckRun).findings.length).toBe(detail.currentRun!.findings.length);

  const foreign = await request.get(`${API}/submissions/SUB-1004${q}`);
  expect(foreign.status()).toBe(404);
  const foreignReport = await request.get(`${API}/submissions/SUB-1004/report${q}`);
  expect(foreignReport.status()).toBe(404);
});

test('f6. отклонённая заявка в представлении партнёра — без находок, вердиктов и счётчиков', async ({ request }) => {
  const q = `?partner=${encodeURIComponent(DEMO_PARTNER)}`;
  const rejected = await request.post(`${API}/submissions/SUB-1001/decision`, {
    data: { outcome: 'rejected', reviewer: 'E2E', reasonCode: 'POLICY_VIOLATION', comment: 'E2E: отказ', internalNote: 'E2E-внутр' },
  });
  expect(rejected.status()).toBe(200);

  const res = await request.get(`${API}/submissions/SUB-1001${q}`);
  expect(res.status()).toBe(200);
  const raw = await res.text();
  expect(raw).not.toContain('E2E-внутр');
  const detail = JSON.parse(raw) as SubmissionDetail;
  expect(detail.currentRun).toBeUndefined();
  expect(detail.runs.every((r) => r.verdict === undefined && r.counts === undefined)).toBe(true);

  const runId = (await (await request.get(`${API}/submissions/SUB-1001`)).json() as SubmissionDetail).currentRun!.id;
  expect((await request.get(`${API}/runs/${runId}${q}`)).status()).toBe(404);

  const list = await (await request.get(`${API}/submissions${q}`)).json() as { id: string; verdict?: string; counts?: unknown }[];
  const row = list.find((i) => i.id === 'SUB-1001')!;
  expect(row.verdict).toBeUndefined();
  expect(row.counts).toBeUndefined();
});

test('f7. одобрить при критичных нельзя даже с «принятием риска» по каждой находке', async ({ request }) => {
  const detail = (await (await request.get(`${API}/submissions/SUB-1001`)).json()) as SubmissionDetail;
  const all = detail.currentRun!.findings;
  const res = await request.post(`${API}/submissions/SUB-1001/decision`, {
    data: {
      outcome: 'approved', reviewer: 'E2E', comment: '',
      acceptedRisks: all.map((f) => ({ findingId: f.id, justification: 'E2E', fixDeadline: '2027-01-31' })),
    },
  });
  expect(res.status()).toBe(409);
});

test('f8. сид: ИБ — ответы SecGate (правила MA-/SRV-), проверки по правилам, секреты замаскированы партнёру', async ({ request }) => {
  const detail = (await (await request.get(`${API}/submissions/SUB-1001`)).json()) as SubmissionDetail;
  const run = detail.currentRun!;
  const sec = run.findings.filter((f) => f.service === 'security');
  expect(sec.length).toBeGreaterThan(0);
  for (const f of sec) {
    expect(f.guidelineRef).toContain('MA-');
    expect(f.internalNote).toContain('SecGate');
  }
  const key = sec.find((f) => f.guidelineRef === 'SecGate MA-SEC-001')!;
  expect(key.severity).toBe('critical');
  expect(key.codeLocation?.file).toBe('client/main.js');
  expect(key.evidence[0]?.kind).toBe('code');

  // Каждое правило SecGate — проверка ИБ; проваленная ведёт к своей находке
  const checks = run.checks.filter((c) => c.service === 'security');
  expect(checks.length).toBeGreaterThanOrEqual(17);
  expect(checks.every((c) => /^(MA|SRV|AI)-[A-Z]+-\d{3}/.test(c.id))).toBe(true);
  for (const c of checks.filter((x) => x.status === 'failed')) expect(sec.some((f) => f.id === c.findingId)).toBe(true);
  expect(checks.find((c) => c.id === 'MA-SEC-001')?.category).toBe('Секреты и ключи');

  // Партнёр видит ключ только до префикса
  const report = (await (await request.get(`${API}/submissions/SUB-1001/report`)).json()) as PartnerReport;
  const partnerKey = report.mustFix.find((f) => f.guidelineRef === 'SecGate MA-SEC-001')!;
  expect(partnerKey.evidence[0].content).toContain('cg_live_DE…***');
  expect(partnerKey.codeLocation?.snippet).not.toContain('cg_live_DEMO4f9a');

  // TaxiGo — реальный скан чистого H5-примера: ни одной находки ИБ
  const taxi = (await (await request.get(`${API}/submissions/SUB-1005`)).json()) as SubmissionDetail;
  expect(taxi.currentRun!.findings.filter((f) => f.service === 'security')).toHaveLength(0);
  expect(taxi.currentRun!.checks.filter((c) => c.service === 'security').every((c) => c.status === 'passed')).toBe(true);
  expect(taxi.currentRun!.verdict).toBe('ready');
});
