/**
 * Дополнительные сценарии консоли и каркаса:
 *  - одобрение с принятием риска по высоким находкам (форма обоснования и срока);
 *  - «Сбросить демо» из шапки возвращает сидовые данные.
 */
import { expect, test } from '@playwright/test';
import type { SubmissionDetail } from '@preflight/shared';
import { API, resetDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('одобрение с принятием риска: без обоснования нельзя, с обоснованием и сроком — «Одобрена»', async ({ page, request }) => {
  // SUB-1004 Kino.kz: вердикт «с замечаниями», одна высокая находка
  await page.goto('/reviewer/submissions/SUB-1004');
  await expect(page.getByTestId('reviewer-workspace')).toBeVisible();
  await expect(page.getByTestId('gate-risk')).toBeVisible();

  await page.getByTestId('decision-approve').click();
  const modal = page.getByTestId('approve-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Принятие риска');

  // Попытка без обоснования — модалка остаётся открытой
  await page.getByTestId('approve-submit').click();
  await expect(modal).toBeVisible();

  const risks = modal.locator('[data-pw^="risk-"]:not([data-pw^="risk-justification-"])');
  await expect(risks).toHaveCount(1);
  await risks.first().locator('textarea').fill('E2E: влияние ограничено, исправят в 3.2.2.');
  await risks.first().getByText('30 дней').click();
  await page.getByTestId('approve-submit').click();
  await expect(modal).toBeHidden();
  await expect(page.getByTestId('status-approved').first()).toBeVisible();

  const detail = (await (await request.get(`${API}/submissions/SUB-1004`)).json()) as SubmissionDetail;
  expect(detail.submission.status).toBe('approved');
  expect(detail.submission.decision?.acceptedRisks).toHaveLength(1);
  expect(detail.submission.decision?.acceptedRisks[0].justification).toContain('E2E');
});

test('«Сбросить демо» в шапке возвращает сидовые данные', async ({ page, request }) => {
  // Меняем состояние через API: SUB-1001 → на доработку
  const r = await request.post(`${API}/submissions/SUB-1001/decision`, {
    data: { outcome: 'changes_requested', reviewer: 'E2E', comment: 'E2E: временная правка' },
  });
  expect(r.ok()).toBeTruthy();

  await page.goto('/partner');
  await page.getByTestId('reset-demo').click();
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await page.waitForLoadState('load');

  await expect.poll(async () => {
    const d = (await (await request.get(`${API}/submissions/SUB-1001`)).json()) as SubmissionDetail;
    return d.submission.status;
  }).toBe('in_review');
  await expect(page.getByTestId('partner-submissions')).toBeVisible();
});

test('встроенные алерты не исчезают сами (bcc-design Alert закрывается через 5 с по умолчанию)', async ({ page }) => {
  await page.goto('/partner');
  await page.evaluate(() => window.localStorage.clear());
  await page.goto('/partner/new');
  await page.getByTestId('wizard-fill-demo').click();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('ownership-get-token').click();
  await page.getByTestId('ownership-verify').click();
  const verified = page.getByText(/Владение доменом .+ подтверждено/);
  await expect(verified).toBeVisible();
  await page.waitForTimeout(6_000);
  await expect(verified).toBeVisible();
});
