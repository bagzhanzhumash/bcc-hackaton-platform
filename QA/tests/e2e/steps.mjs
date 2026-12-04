// Общие шаги тестов: адреса страниц, поля по подписи, «Назад», вызовы хоста.
import { expect } from './fixtures.mjs';

export const P = {
  home: 'demo/home/index',
  track: 'demo/track/index',
  pay: 'cases/t1-payments/pages/pay/index',
  bill: 'cases/t1-payments/pages/bill/index',
  ai: 'cases/t2-ai/pages/assistant/index',
  bridges: 'cases/t3-platform/pages/bridges/index',
  consent: 'cases/t3-platform/pages/consent/index',
  tools: 'tools/pages/index/index',
  examples: 'tools/pages/examples/index',
  tool: 'tools/pages/tool/index',
  states: 'tools/examples/states/index',
  payConfirm: 'tools/examples/pay-confirm/index',
  form: 'tools/examples/form/index',
  nearby: 'tools/examples/nearby/index',
  cart: 'tools/examples/cart/index',
  basket: 'tools/examples/basket/index',
  booking: 'tools/examples/booking/index',
  loan: 'tools/examples/loan/index',
  catalog: 'tools/examples/catalog/index'
};

/** Поле ввода по видимой подписи: ближайший блок с этой подписью, в котором есть поле. */
export const field = (page, label) =>
  page.locator(`xpath=//*[normalize-space(text())="${label}"]/ancestor::*[.//input or .//textarea][1]//*[self::input or self::textarea]`).first();

/** «Назад» стрелкой в шапке: ждём, что клиент оказался на экране route и прежний экран закрыт. */
export async function backTo(mini, route) {
  const from = await mini.route();
  await mini.back();
  await expect.poll(() => mini.route(), { message: `после «Назад» должен открыться ${route}` }).toBe(route);
  if (from !== route) await expect.poll(() => mini.sim.frames().some((f) => f.name().replace(/^\//, '') === from)).toBe(false);
}

/** Экран не шире окна: горизонтальной прокрутки нет. */
export async function expectNoSideScroll(mini, pagePath) {
  const [scroll, client] = await mini.evalPage(pagePath, '[document.documentElement.scrollWidth, document.documentElement.clientWidth]');
  expect(scroll, `ширина содержимого ${scroll} больше окна ${client}`).toBeLessThanOrEqual(client + 1);
}

/** Запросы оплаты и входа, которые получил фальшивый хост. */
export const payments = (mini) => mini.calls('MINIAPP_PAYMENT_REQUEST');
export const signIns = (mini) => mini.calls('MINIAPP_OPEN_AUTHORIZATION');

/** Сумма из запроса оплаты (SDK кладёт её в purchaseSum). */
export const paidSum = (call) => Number((JSON.stringify(call.params).match(/"purchaseSum":([\d.eE+-]+)/) || [])[1]);

/** Строки «Истории оплат» с таким названием. */
export const historyRows = (page, title) =>
  page.locator(`xpath=//*[normalize-space(text())="История оплат"]/following::*[normalize-space(text())="${title}"]`);

/** Быстрое двойное нажатие: два касания подряд без паузы. */
export const doubleTap = (locator) => locator.dblclick();

/** Сумма с пробелом между тысячами: в тексте экрана пробел может быть неразрывным. */
export const money = (n) => new RegExp(String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\\s'));

/** Ввести значение в поле. Поле суммы на оплате принимает ввод только после касания,
 *  поэтому, если значение не встало, касаемся поля и вводим ещё раз. */
export async function typeInto(input, value) {
  await input.fill(String(value));
  if ((await input.inputValue()) === String(value)) return;
  await input.click({ force: true });
  await input.fill(String(value));
}

/** Кнопка по названию. */
export const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });

/** Кнопка выглядит неактивной. */
export const expectDisabled = (locator) => expect(locator).toHaveClass(/bcc-button_disabled/);
export const expectEnabled = (locator) => expect(locator).not.toHaveClass(/bcc-button_disabled/);

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const two = (n) => String(n).padStart(2, '0');
/** Дата через daysAhead дней: объект Date и текст «ДД.ММ.ГГГГ», как его показывает приложение. */
export function dayAhead(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 24 * 3600 * 1000);
  return { date: d, text: `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` };
}
/** Выбрать день в календаре брони: открыть поле даты и нажать число в нужном месяце. */
export async function pickDate(page, date) {
  await page.locator('#date-picker-wrapper').click();
  const month = page.locator('.dp_month').filter({ hasText: `${MONTHS[date.getMonth()]} ${date.getFullYear()}` });
  const day = month.locator('.bcc-date-picker-knob__text').filter({ hasText: new RegExp(`^${date.getDate()}$`) });
  await expect(day).toBeInViewport();
  await day.click();
}

/** Выбрать значение в списке «Город»: открыть список, нажать вариант, убедиться, что он подставился.
 *  Нажатие сразу после появления списка может не засчитаться — тогда повторяем. */
export async function chooseCity(page, city) {
  const select = page.locator('[id^="select-"]');
  await expect(async () => {
    if (!(await page.locator('.overlay.show').count())) await select.click({ timeout: 3000 });
    const option = page.getByText(city, { exact: true }).last();
    await expect(option).toBeInViewport({ timeout: 3000 });
    await option.click({ timeout: 3000 });
    await expect(select).toContainText(city, { timeout: 2000 });
    // Список должен закрыться, а выбор — остаться: экран узнаёт о городе только после закрытия списка.
    await expect(page.locator('.overlay.show')).toHaveCount(0, { timeout: 3000 });
    await page.waitForTimeout(500);
    await expect(select).toContainText(city, { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
}

/** Нажать на строку длинного списка: сначала прокрутить её в середину экрана, чтобы она не оказалась под шапкой. */
export async function tapInList(locator) {
  await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await locator.click();
}
