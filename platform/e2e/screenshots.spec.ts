/**
 * Снимки ключевых экранов для презентации (1440×900) → docs/screenshots/*.png.
 * Не входит в обычный прогон: PREFLIGHT_SCREENSHOTS=1 npx playwright test screenshots
 * Проект v1 пишет в docs/screenshots, v2 — в docs/screenshots/v2 (снимки v1 не перезаписываются);
 * PREFLIGHT_SCREENSHOTS_DIR переопределяет каталог.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Submission } from '@preflight/shared';
import { API, clearStorage, field, resetDemo } from './helpers';

test.skip(!process.env.PREFLIGHT_SCREENSHOTS, 'снимки экранов — только с PREFLIGHT_SCREENSHOTS=1');
test.describe.configure({ mode: 'serial' });

const dir = () =>
  process.env.PREFLIGHT_SCREENSHOTS_DIR ?? (test.info().project.name === 'v2' ? 'docs/screenshots/v2' : 'docs/screenshots');
const shot = (page: Page, name: string) => page.screenshot({ path: `${dir()}/${name}.png` });

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

test.beforeAll(async ({ request }) => {
  await resetDemo(request);
});

test.afterAll(async ({ request }) => {
  await resetDemo(request);
});

test('консоль проверяющего', async ({ page }) => {
  await page.goto('/reviewer');
  await expect(page.getByTestId('reviewer-queue')).toBeVisible();
  await settle(page);
  await shot(page, 'reviewer-queue');

  await page.goto('/reviewer/submissions/SUB-1001');
  await expect(page.getByTestId('reviewer-workspace')).toBeVisible();
  await settle(page);
  await shot(page, 'reviewer-submission');

  await page.locator('#rv-tabs').getByText('Доказательства').click();
  await expect(page.getByTestId('tab-evidence')).toBeVisible();
  await page.getByTestId('tab-evidence').getByText('Скриншоты и видео').click();
  const firstImg = page.locator('[data-pw="tab-evidence"] img').first();
  await expect.poll(() => firstImg.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await page.getByTestId('tab-evidence').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 150));
  await settle(page);
  await shot(page, 'reviewer-evidence');

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId('decision-changes').click();
  const modal = page.getByTestId('changes-modal');
  await expect(modal).toBeVisible();
  await field(modal, 'decision-comment').fill('Устраните критичные находки ИБ: ключ в бандле, ПДн в журнале и доступ к чужим заказам. Остальное — по желанию.');
  await settle(page);
  await shot(page, 'reviewer-decision');
});

test('портал партнёра', async ({ page, request }) => {
  await clearStorage(page);
  await page.goto('/partner');
  await expect(page.getByTestId('partner-submissions')).toBeVisible();
  await settle(page);
  await shot(page, 'partner-list');

  await page.goto('/partner/new');
  await page.getByTestId('wizard-fill-demo').click();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('ownership-get-token').click();
  await expect(page.getByText(/PF-[A-Z0-9]{4}-[A-Z0-9]{4}/).first()).toBeVisible();
  await page.getByTestId('ownership-verify').click();
  await expect(page.getByText(/Владение доменом .+ подтверждено/)).toBeVisible();
  // ждём, пока уйдёт snackbar «Форма заполнена демо-данными»
  await page.waitForTimeout(6000);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await shot(page, 'partner-wizard');

  // Живой прогон: подаём заявку через API и снимаем экран посреди прогона
  const domain = 'coffee-go.demo.bcc.kz';
  const { token } = await (await request.post(`${API}/ownership/token`, { data: { domain } })).json();
  const created = await request.post(`${API}/submissions`, {
    data: {
      appName: 'Coffee Go', partnerName: 'ТОО «Coffee Go Kazakhstan»', partnerContact: 'partner@coffee-go.demo', category: 'food',
      description: 'Демо-приложение: заказ кофе с самовывозом.', sourceType: 'h5', h5Url: `https://${domain}`, ownershipToken: token,
      version: '1.0.4', changelog: 'Зимнее меню', platforms: ['ios', 'android'], permissions: ['payment', 'auth', 'geo'],
      testClients: [{ label: 'A', login: 'demo-a', password: 'demo-a-sandbox' }, { label: 'B', login: 'demo-b', password: 'demo-b-sandbox' }],
      scenarios: 'Выбрать капучино, оплатить, открыть заказ в истории.',
    },
  });
  expect(created.ok()).toBeTruthy();
  const sub = (await created.json()) as Submission;
  await page.goto(`/partner/submissions/${sub.id}`);
  await expect(page.getByTestId('run-live-view')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.getByTestId('run-live-view').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));
  await page.waitForTimeout(300);
  await shot(page, 'partner-live-run');

  // Отчёт о доработке по SUB-1001
  const decided = await request.post(`${API}/submissions/SUB-1001/decision`, {
    data: {
      outcome: 'changes_requested', reviewer: 'Демо Проверяющий (ИБ/QA)', resubmitDeadline: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10),
      comment: 'Устраните критичные находки ИБ: ключ в бандле, ПДн в журнале и доступ к чужим заказам. Высокие — тоже до повторной подачи.',
      internalNote: 'Внутренняя заметка — партнёр не видит',
    },
  });
  expect(decided.ok()).toBeTruthy();
  await page.goto('/partner/submissions/SUB-1001');
  await expect(page.getByTestId('partner-submission')).toHaveAttribute('data-status', 'changes_requested');
  await settle(page);
  await page.getByTestId('changes-banner').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -100));
  await settle(page);
  await shot(page, 'partner-report');
});

test('слайды ИБ и QA для презентации (1920×1080)', async ({ browser }) => {
  test.skip(test.info().project.name === 'v2', 'слайды есть только в v1');
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, baseURL: test.info().project.use.baseURL });
  const out = process.env.PREFLIGHT_SCREENSHOTS_DIR ?? 'docs/screenshots/presentation';
  for (const [id, name] of [
    ['SUB-1001', 'overview-coffee-go'],
    ['SUB-1008', 'overview-hackathon-starter'],
    ['SUB-1004', 'overview-approve-with-risk'],
    ['SUB-1003', 'overview-approved'],
  ] as const) {
    await page.goto(`/reviewer/submissions/${id}/showcase`);
    await expect(page.getByTestId('showcase')).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
  for (const [id, svc, name] of [
    ['SUB-1001', 'security', 'slide-security-coffee-go'],
    ['SUB-1001', 'qa', 'slide-qa-coffee-go'],
    ['SUB-1008', 'qa', 'slide-qa-hackathon-starter'],
  ] as const) {
    await page.goto(`/reviewer/submissions/${id}/slide/${svc}`);
    await expect(page.getByTestId(`slide-${svc}`)).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
  await page.close();
});
