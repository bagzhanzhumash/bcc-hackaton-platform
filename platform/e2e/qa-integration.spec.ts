/**
 * Интеграция с QA-сервисом Диаса (QA/, issue #13): провайдер preflight-qa импортирует реальный прогон
 * QA/runs/<id>/report.json, медиа-доказательства отдаёт /api/qa-media/:run/:file.
 *
 * Сид SUB-1008 «BCC Hackathon Starter» — завершённый прогон с реальными находками QA (BUG-01…BUG-10).
 * QA_PROVIDER=auto (по умолчанию): заявка с mpaasAppId «bcc-hackathon-starter» идёт через preflight-qa.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Finding, SubmissionDetail } from '@preflight/shared';
import { API, clearStorage, expectPartnerStatus, field, resetDemo } from './helpers';

const STARTER = 'SUB-1008';
const PAID_BILL = 'Оплаченный счёт в ресторане можно оплатить ещё раз';

const qaFindings = (d: SubmissionDetail) => d.currentRun!.findings.filter((f) => f.service === 'qa');
const bug = (fs: Finding[], id: string) => fs.find((f) => f.id.endsWith(`-${id}`));

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ request }) => {
  await resetDemo(request);
});

test('qa1. SUB-1008: находки QA Диаса (BUG-01…), критичные по деньгам, счётчики по проверкам', async ({ request }) => {
  const res = await request.get(`${API}/submissions/${STARTER}`);
  expect(res.status()).toBe(200);
  const detail = (await res.json()) as SubmissionDetail;
  expect(detail.submission.appName).toBe('BCC Hackathon Starter');
  expect(detail.submission.mpaasAppId).toBe('bcc-hackathon-starter');
  expect(detail.submission.status).toBe('in_review');

  const run = detail.currentRun!;
  expect(run.state).toBe('done');
  const qaChecks = run.checks.filter((c) => c.service === 'qa');
  expect(qaChecks).toHaveLength(136);
  expect(qaChecks.filter((c) => c.status === 'failed')).toHaveLength(22);
  expect(run.counts!.total).toBe(run.checks.length);
  expect(run.counts!.passed).toBe(run.checks.filter((c) => c.status === 'passed').length);

  const fs = qaFindings(detail);
  for (const id of ['BUG-01', 'BUG-02', 'BUG-03', 'BUG-05', 'BUG-10']) expect(bug(fs, id), id).toBeTruthy();
  // Деньги + high у Диаса → critical у нас; остальные — как у Диаса
  expect(bug(fs, 'BUG-01')!.severity).toBe('critical');
  expect(bug(fs, 'BUG-02')!.severity).toBe('critical');
  expect(bug(fs, 'BUG-03')!.severity).toBe('high');
  expect(bug(fs, 'BUG-10')!.severity).toBe('medium');
  expect(run.verdict).toBe('blocked');

  const b1 = bug(fs, 'BUG-01')!;
  expect(b1.title).toContain(PAID_BILL);
  expect(b1.checkId).toBe('bill-05-ios');
  expect(b1.platforms).toEqual(['ios', 'android']);
  expect(b1.reproSteps.length).toBeGreaterThan(2);
  expect(b1.codeLocation?.file).toBe('cases/t1-payments/pages/bill/index.ts');
  expect(b1.codeLocation?.line).toBe(72);
  expect(b1.guidelineRef).toBe('QA Preflight · сценарий bill-05');
  expect(b1.internalNote).toMatch(/хоста/);
  expect(b1.evidence.some((e) => e.kind === 'video' && e.platform === 'android')).toBe(true);
  expect(b1.evidence.every((e) => e.url?.startsWith('/api/qa-media/'))).toBe(true);
  // Проваленная проверка ведёт к находке
  expect(qaChecks.find((c) => c.id === 'bill-05-android')?.findingId).toBe(b1.id);
  // Наблюдения — низкая серьёзность, «Не покрыто» — в ленте
  expect(fs.some((f) => f.severity === 'low' && f.title.startsWith('Наблюдение QA'))).toBe(true);
  expect(run.timeline.some((t) => t.level === 'warn' && t.message.startsWith('Не покрыто QA'))).toBe(true);
});

test('qa2. /api/qa-media отдаёт скриншот и видео, path traversal → 404', async ({ request }) => {
  const detail = (await (await request.get(`${API}/submissions/${STARTER}`)).json()) as SubmissionDetail;
  const shot = bug(qaFindings(detail), 'BUG-01')!.evidence.find((e) => e.kind === 'screenshot')!;
  const png = await request.get(`http://localhost:8787${shot.url}`);
  expect(png.status()).toBe(200);
  expect(png.headers()['content-type']).toBe('image/png');
  expect((await png.body()).length).toBeGreaterThan(1000);

  const run = shot.url!.split('/')[3];
  const video = await request.get(`${API}/qa-media/${run}/bill-05-ios.webm`);
  expect(video.status()).toBe(200);
  expect(video.headers()['content-type']).toBe('video/webm');

  for (const bad of [
    `${run}/..%2F..%2Freport.json`,
    `${run}/%2E%2E%2Freport.json`,
    `${run}/report.json`,
    `${run}/bugs.json`,
    `${run}/missing.png`,
    `..%2F${run}/bill-05-ios-1.png`,
    `..%2F..%2F..%2Fplatform%2Fapps%2Fapi%2Fdata/db.json`,
  ]) {
    const r = await request.get(`${API}/qa-media/${bad}`);
    expect(r.status(), bad).toBe(404);
  }
});

async function openReviewer(page: Page, id: string, appName: string) {
  await page.goto('/reviewer?tab=all');
  const row = page.getByRole('row').filter({ hasText: appName });
  await expect(row).toBeVisible();
  await row.getByText(id, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/reviewer/submissions/${id}`));
  await expect(page.getByTestId('reviewer-workspace')).toBeVisible();
  await expect(page.getByTestId('offline-badge')).toHaveCount(0);
}

test('qa3. проверяющий открывает BCC Hackathon Starter: находка «Оплаченный счёт…», скриншот грузится, одобрение заблокировано', async ({ page }) => {
  await openReviewer(page, STARTER, 'BCC Hackathon Starter');

  await expect(page.getByTestId('gate-blocked')).toBeVisible();
  await expect(page.getByTestId('decision-approve')).toBeDisabled();

  await page.locator('#rv-tabs').getByText('Работоспособность (QA)').click();
  const tab = page.getByTestId('tab-qa');
  await expect(tab).toBeVisible();
  const finding = tab.locator('[data-pw^="finding-"][data-pw$="-BUG-01"]');
  await expect(finding).toContainText(PAID_BILL);
  await expect(finding).toContainText('QA Preflight · сценарий bill-05');

  const img = finding.locator('[data-pw="evidence-viewer"] img').first();
  await img.scrollIntoViewIfNeeded();
  await expect(img).toHaveAttribute('src', /\/api\/qa-media\/.+\.png$/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await expect(finding.locator('video').first()).toHaveAttribute('src', /\/api\/qa-media\/.+\.webm$/);
});

test('qa4. партнёр подаёт mPaaS bcc-hackathon-starter → живой прогон QA Диаса доходит до «На ревью»', async ({ page, request }) => {
  await clearStorage(page);
  await page.goto('/partner/new');
  await page.getByTestId('wizard-fill-demo').click();
  await field(page, 'field-appName').fill('BCC Hackathon Starter');
  await page.getByTestId('wizard-next').click();

  await page.getByTestId('source-mpaas').click();
  await field(page, 'field-mpaasAppId').fill('bcc-hackathon-starter');
  await page.getByTestId('mpaas-find').click();
  await expect(page.getByTestId('mpaas-package')).toBeVisible();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByText('Шаг 3 из 5')).toBeVisible();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByText('Шаг 4 из 5')).toBeVisible();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByText('Шаг 5 из 5')).toBeVisible();
  await page.getByText('Согласен с правилами размещения мини-приложений в супераппе BCC').click();
  await page.getByTestId('wizard-submit').click();

  await expect(page).toHaveURL(/\/partner\/submissions\/SUB-\d+/);
  const id = page.url().match(/SUB-\d+/)![0];
  await expect(page.getByTestId('run-live-view')).toBeVisible();
  await expect(page.getByTestId('service-qa')).toBeVisible();
  // Живой экран показывает сценарии QA-сервиса
  await expect(page.getByTestId('service-qa')).toContainText(/Сценарий [a-z]+-\d{2} · (iOS|Android)/);

  await expectPartnerStatus(page, 'in_review');
  await expect(page.getByTestId('verdict-banner')).toContainText('Не готово к публикации');
  await expect(page.getByText(PAID_BILL).first()).toBeVisible();

  const detail = (await (await request.get(`${API}/submissions/${id}`)).json()) as SubmissionDetail;
  const fs = qaFindings(detail);
  expect(bug(fs, 'BUG-01')?.severity).toBe('critical');
  expect(detail.currentRun!.checks.filter((c) => c.service === 'qa')).toHaveLength(136);
  // Партнёр не видит внутренних заметок (host-конфиг QA)
  const partnerRaw = await (await request.get(`${API}/submissions/${id}/report`)).text();
  expect(partnerRaw).not.toContain('internalNote');
  expect(partnerRaw).toContain('/api/qa-media/');
});
