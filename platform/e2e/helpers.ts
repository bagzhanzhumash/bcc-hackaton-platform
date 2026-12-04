import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API = 'http://localhost:8787/api';

/** Сброс демо-данных к сиду. */
export async function resetDemo(request: APIRequestContext) {
  const res = await request.post(`${API}/demo/reset`);
  expect(res.ok()).toBeTruthy();
}

/** Чистый localStorage (черновик визарда, отметки «Исправлено») перед сценарием. */
export async function clearStorage(page: Page) {
  await page.goto('/partner');
  await page.evaluate(() => window.localStorage.clear());
}

/** Ждём, пока страница заявки партнёра покажет нужный статус (data-status обновляется после опроса API). */
export async function expectPartnerStatus(page: Page, status: string, timeout = 60_000) {
  await expect(page.getByTestId('partner-submission')).toHaveAttribute('data-status', status, { timeout });
}

/** Внутренняя заметка, по которой проверяем, что она не утекает партнёру. */
export const INTERNAL_NOTE = 'E2E-ВНУТРЕННЯЯ-ЗАМЕТКА: эскалировать в ИБ, не показывать партнёру';
export const CHANGES_COMMENT = 'E2E: устраните критичные находки ИБ и подайте новую версию.';

/**
 * Поле ввода по data-pw: bcc-design кладёт атрибут то на обёртку, то на сам input/textarea.
 */
export function field(scope: Page | import('@playwright/test').Locator, testId: string) {
  return scope
    .locator(`textarea[data-pw="${testId}"], input[data-pw="${testId}"], [data-pw="${testId}"] textarea, [data-pw="${testId}"] input`)
    .first();
}
