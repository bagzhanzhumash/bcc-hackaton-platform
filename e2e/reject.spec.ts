/**
 * e. Окончательный отказ: проверяющий отклоняет заявку с кодом причины → партнёр видит только
 * причину и комментарий, без технических деталей и без повторной подачи.
 */
import { expect, test } from '@playwright/test';
import { INTERNAL_NOTE, expectPartnerStatus, field, resetDemo } from './helpers';

const ID = 'SUB-1001';
const COMMENT = 'E2E: сервис нарушает правила размещения BCC.';

test.beforeAll(async ({ request }) => {
  await resetDemo(request);
});

test('e. окончательный отказ: партнёр видит только причину и комментарий', async ({ page }) => {
  await page.goto(`/reviewer/submissions/${ID}`);
  await expect(page.getByTestId('reviewer-workspace')).toBeVisible();

  await page.getByTestId('decision-reject').click();
  const modal = page.getByTestId('reject-modal');
  await expect(modal).toBeVisible();
  await modal.getByText('Нарушение правил размещения BCC').click();
  await field(modal, 'decision-comment').fill(COMMENT);
  await field(modal, 'decision-internal-note').fill(INTERNAL_NOTE);
  await page.getByTestId('reject-submit').click();
  await expect(modal).toBeHidden();
  await expect(page.getByTestId('status-rejected').first()).toBeVisible();

  await page.goto(`/partner/submissions/${ID}`);
  await expectPartnerStatus(page, 'rejected');
  const view = page.getByTestId('rejected-view');
  await expect(view).toContainText('Нарушение правил размещения BCC');
  await expect(view).toContainText(COMMENT);

  // Без технических деталей
  await expect(page.getByTestId('must-fix')).toHaveCount(0);
  await expect(page.getByTestId('can-fix-later')).toHaveCount(0);
  await expect(page.getByTestId('runs-history')).toHaveCount(0);
  await expect(page.getByTestId('verdict-banner')).toHaveCount(0);
  await expect(page.locator('[data-pw^="finding-"]')).toHaveCount(0);
  await expect(page.locator('[data-pw^="severity-"]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(INTERNAL_NOTE);
  // Повторная подача невозможна
  await expect(page.getByTestId('resubmit-open')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Подать исправленную версию/ })).toHaveCount(0);
});
