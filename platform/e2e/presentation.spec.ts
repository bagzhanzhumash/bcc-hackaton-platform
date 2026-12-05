/** Консоль проверяющего v1: заявки в левой панели, путь заявки и слайды для презентации. */
import { expect, test } from '@playwright/test';
import { resetDemo } from './helpers';

test.beforeEach(async ({ request }, info) => {
  test.skip(info.project.name === 'v2', 'левая панель заявок и слайды — только в v1');
  await resetDemo(request);
});

test('p1. заявки в левой панели: переход к заявке, путь заявки и статусы сервисов', async ({ page }) => {
  await page.goto('/reviewer');
  const rail = page.getByTestId('reviewer-rail');
  await expect(rail).toBeVisible();
  await expect(rail.getByText('Ждут решения')).toBeVisible();
  await rail.getByTestId('rail-SUB-1008').click();
  await expect(page).toHaveURL(/\/reviewer\/submissions\/SUB-1008$/);
  await expect(rail.getByTestId('rail-SUB-1008')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('status-track')).toContainText('Ревью банка');
  await expect(page.getByTestId('svc-status-qa')).toContainText('Блокирует публикацию');
  // ИБ (запись SecGate hackathon-starter): 9 высоких без критичных — нужно принять риск
  await expect(page.getByTestId('svc-status-security')).toContainText('Нужно принять риск');
  await page.getByTestId('svc-status-qa').click();
  await expect(page.getByTestId('tab-qa')).toBeVisible();
});

test('p2. слайд ИБ и QA: вердикт крупно, клетки проверок, главные находки', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/reviewer/submissions/SUB-1001/slide/security');
  const sec = page.getByTestId('slide-security');
  // ИБ — ответ SecGate по Coffee Go 1.0.3: ключ API в main.js (critical), незаявленный домен (high), ПДн в логах (low)
  await expect(sec).toContainText('1 критичная уязвимость блокирует публикацию');
  await expect(sec).toContainText('14 из 17');
  await expect(sec.locator('.ct-tile--critical')).toHaveCount(1 + 1); // одна клетка + легенда
  await expect(page.getByTestId('reviewer-rail')).toHaveCount(0);

  await page.goto('/reviewer/submissions/SUB-1008/slide/qa');
  const qa = page.getByTestId('slide-qa');
  await expect(qa).toContainText('114 из 136');
  await expect(qa).toContainText('без ошибок');
  await expect(qa.locator('.sl-shot img')).toBeVisible();
});

test('p3. обзор для презентации: 4 заявки с разными статусами, вердикт, ИБ и QA', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/reviewer/submissions/SUB-1001/showcase');
  const sc = page.getByTestId('showcase');
  await expect(sc.locator('.sc-item')).toHaveCount(4);
  const statuses = await sc.locator('.sc-item .sc-status').allInnerTexts();
  expect(new Set(statuses).size).toBe(4);
  await expect(sc).toContainText('Не готово к публикации');
  await expect(page.getByTestId('showcase-security')).toContainText('Блокирует публикацию');
  await expect(page.getByTestId('showcase-qa')).toContainText('Нужно принять риск');
  await expect(page.getByTestId('showcase-timeline')).toContainText('Ревью банка');
  await expect(page.getByTestId('showcase-decision')).toContainText('Одобрение недоступно');

  await page.goto('/reviewer/submissions/SUB-1003/showcase');
  await expect(page.getByTestId('showcase-decision')).toContainText('Одобрена и опубликована');
});
