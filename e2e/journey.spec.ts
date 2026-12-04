/**
 * Сквозной путь заявки (a–d): партнёр подаёт → живой прогон → проверяющий видит критичные и
 * возвращает на доработку → партнёр видит отчёт и подаёт исправленную версию → проверяющий
 * одобряет → партнёр публикует.
 */
import { expect, test, type Page } from '@playwright/test';
import { CHANGES_COMMENT, INTERNAL_NOTE, clearStorage, expectPartnerStatus, field, resetDemo } from './helpers';

test.describe.configure({ mode: 'serial' });

let submissionId = '';

async function openReviewerCard(page: Page, id: string) {
  await page.goto('/reviewer?tab=all');
  // TableV2 не пробрасывает data-* на строки — ищем строку по номеру заявки
  const row = page.getByRole('row').filter({ hasText: id });
  await expect(row).toBeVisible();
  await row.getByText(id, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/reviewer/submissions/${id}`));
  await expect(page.getByTestId('reviewer-workspace')).toBeVisible();
  // Работаем с живым API, а не с резервными демо-данными консоли
  await expect(page.getByTestId('offline-badge')).toHaveCount(0);
}

test.beforeAll(async ({ request }) => {
  await resetDemo(request);
});

test('a. партнёр подаёт заявку через визард и видит живой прогон до статуса «На ревью»', async ({ page }) => {
  await clearStorage(page);
  await page.goto('/partner');
  await expect(page.getByTestId('partner-submissions')).toBeVisible();
  await page.getByTestId('new-submission').first().click();
  await expect(page).toHaveURL(/\/partner\/new/);

  await page.getByTestId('wizard-fill-demo').click();
  await expect(field(page, 'field-appName')).toHaveValue('Coffee Go');

  // Шаг 1 → 2
  await page.getByTestId('wizard-next').click();
  // Шаг «Источник»: подтверждение владения доменом
  await expect(page.getByTestId('ownership-block')).toBeVisible();
  await page.getByTestId('ownership-get-token').click();
  await expect(page.getByText(/PF-[A-Z0-9]{4}-[A-Z0-9]{4}/).first()).toBeVisible();
  await page.getByTestId('ownership-verify').click();
  // bcc-design Alert перезаписывает data-pw своим значением — ищем по тексту
  await expect(page.getByText(/Владение доменом .+ подтверждено/)).toBeVisible();
  await page.getByTestId('wizard-next').click();
  // Окружение → Сценарии → Проверка
  await expect(page.getByText('Шаг 3 из 5')).toBeVisible();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByText('Шаг 4 из 5')).toBeVisible();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByText('Шаг 5 из 5')).toBeVisible();

  await page.getByText('Согласен с правилами размещения мини-приложений в супераппе BCC').click();
  await page.getByTestId('wizard-submit').click();

  await expect(page).toHaveURL(/\/partner\/submissions\/SUB-\d+/);
  submissionId = page.url().match(/SUB-\d+/)![0];

  // Живой прогон
  await expect(page.getByTestId('run-live-view')).toBeVisible();
  await expect(page.getByTestId('service-security')).toBeVisible();
  await expect(page.getByTestId('service-qa')).toBeVisible();

  // Прогон завершается → заявка переходит на ревью
  await expectPartnerStatus(page, 'in_review');
  await expect(page.getByTestId('status-in_review').first()).toHaveText('На ревью');
  await expect(page.getByTestId('verdict-banner')).toContainText('Не готово к публикации');
});

test('b. проверяющий видит критичные находки и доказательства, одобрение заблокировано, возвращает на доработку', async ({ page }) => {
  test.skip(!submissionId, 'нет заявки из шага a');
  await openReviewerCard(page, submissionId);

  // Критичные находки: одобрение заблокировано
  await expect(page.getByTestId('gate-blocked')).toBeVisible();
  await expect(page.getByTestId('decision-approve')).toBeDisabled();
  await expect(page.getByTestId('approve-blocked-reason')).toContainText(/критичн/i);

  // Вкладка ИБ: группа критичных находок
  await page.locator('#rv-tabs').getByText('Безопасность (ИБ)').click();
  await expect(page.getByTestId('tab-security')).toBeVisible();
  const critical = page.getByTestId('tab-security').getByTestId('severity-group-critical');
  await expect(critical).toBeVisible();
  await expect(critical.locator('[data-pw^="finding-"]').first()).toBeVisible();

  // Доказательства: скриншот реально загружается
  await page.locator('#rv-tabs').getByText('Доказательства').click();
  await expect(page.getByTestId('tab-evidence')).toBeVisible();
  const img = page.locator('[data-pw="evidence-viewer"] img').first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await expect(page.getByTestId('evidence-pending')).toHaveCount(0);

  // Вернуть на доработку
  await page.getByTestId('decision-changes').click();
  const modal = page.getByTestId('changes-modal');
  await expect(modal).toBeVisible();
  await field(modal, 'decision-comment').fill(CHANGES_COMMENT);
  await field(modal, 'decision-internal-note').fill(INTERNAL_NOTE);
  await expect(modal.getByTestId('partner-preview')).toBeVisible();
  await page.getByTestId('changes-submit').click();
  await expect(modal).toBeHidden();

  await expect(page.getByTestId('status-changes_requested').first()).toBeVisible();
  await expect(page.getByTestId('decision-summary')).toContainText(CHANGES_COMMENT);
});

test('c. партнёр видит отчёт о доработке без внутренней заметки и подаёт исправленную версию', async ({ page }) => {
  test.skip(!submissionId, 'нет заявки из шага a');
  // Все ответы API, которые получает портал партнёра, проверим на утечку внутренних заметок
  const apiBodies: Promise<string>[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.request().method() === 'GET') apiBodies.push(r.text().catch(() => ''));
  });
  await page.goto(`/partner/submissions/${submissionId}`);
  await expectPartnerStatus(page, 'changes_requested');

  await expect(page.getByTestId('reviewer-comment')).toContainText(CHANGES_COMMENT);
  await expect(page.getByTestId('must-fix')).toContainText('Обязательно исправить');
  await expect(page.getByTestId('can-fix-later')).toContainText('Можно исправить позже');
  // Внутренняя заметка банка не попадает ни в DOM, ни в плашку «Только для банка»
  await expect(page.getByTestId('internal-note')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(INTERNAL_NOTE);
  await expect(page.locator('body')).not.toContainText('Только для банка');
  const bodies = await Promise.all(apiBodies);
  expect(bodies.length).toBeGreaterThan(0);
  for (const body of bodies) {
    expect(body).not.toContain('internalNote');
    expect(body).not.toContain(INTERNAL_NOTE);
  }

  await page.getByTestId('resubmit-open').click();
  const modal = page.getByTestId('resubmit-modal');
  await expect(modal).toBeVisible();
  await field(modal, 'resubmit-version').fill('1.0.5');
  await field(modal, 'resubmit-changelog').fill('Убрали ключ из бандла, закрыли IDOR, убрали ПДн из журнала.');
  await page.getByTestId('resubmit-confirm').click();
  await expect(modal).toBeHidden();

  await expectPartnerStatus(page, 'auto_check', 15_000);
  await expectPartnerStatus(page, 'in_review');
  await expect(page.getByTestId('verdict-banner')).toContainText('Можно публиковать с замечаниями');
  // Ход прогона, открытый партнёром, тоже идёт через санитизированное представление
  await page.getByTestId('toggle-checks').click();
  await expect(page.getByTestId('run-live-view')).toBeVisible();
  for (const body of await Promise.all(apiBodies)) expect(body).not.toContain('internalNote');
});

test('d. проверяющий одобряет (с принятием риска при высоких), партнёр публикует', async ({ page }) => {
  test.skip(!submissionId, 'нет заявки из шага a');
  await openReviewerCard(page, submissionId);

  const approve = page.getByTestId('decision-approve');
  await expect(approve).toBeEnabled();
  await approve.click();
  const modal = page.getByTestId('approve-modal');
  await expect(modal).toBeVisible();

  // Если есть высокие — заполняем обоснование по каждой
  const risks = modal.locator('[data-pw^="risk-"]:not([data-pw^="risk-justification-"])');
  const n = await risks.count();
  for (let i = 0; i < n; i++) {
    const risk = risks.nth(i);
    await risk.locator('textarea').first().fill('E2E: риск принят, исправят в следующем релизе.');
    await risk.getByText('30 дней').click();
  }
  await page.getByTestId('approve-submit').click();
  await expect(modal).toBeHidden();
  await expect(page.getByTestId('status-approved').first()).toBeVisible();

  // Партнёр публикует
  await page.goto(`/partner/submissions/${submissionId}`);
  await expectPartnerStatus(page, 'approved');
  await page.getByTestId('publish').click();
  await expectPartnerStatus(page, 'published');
  await expect(page.getByTestId('published-view')).toBeVisible();
  await expect(page.getByTestId('status-published').first()).toHaveText('Опубликована');
});
