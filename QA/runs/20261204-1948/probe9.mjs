// Разведка 9: ввод суммы на оплате, «плюс» в шторке товара, выбор города, шторки каталога.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 300 с'); process.exit(2); }, 300_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const con = h.watchConsole(sim);
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | ')); } };
const data = (expr = 'd') => h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();var d=p[p.length-1].data;return JSON.stringify(${expr})})()`);
const text = async (path) => (await h.screenText(app, sim, path)).replace(/\n+/g, ' ¦ ');
const field = (page, label) => page.locator(`xpath=//*[normalize-space(text())="${label}"]/ancestor::*[.//input or .//textarea][1]//*[self::input or self::textarea]`).first();
const backHome = async () => { for (let i = 0; i < 5 && (await h.currentRoute(app, sim)) !== 'demo/home/index'; i++) { await h.tapBack(sim).catch(() => {}); await sim.waitForTimeout(900); } };
const P = { pay: 'cases/t1-payments/pages/pay/index', form: 'tools/examples/form/index', cart: 'tools/examples/cart/index', catalog: 'tools/examples/catalog/index' };

try {
  await h.cleanStart(app, sim);
  await h.installFakeHost(app, sim, { payment: 'held', platform: 'ios' });

  await sec('A. сумма: клик и клавиатура', async () => {
    const page = await h.openPage(app, sim, P.pay);
    await sim.waitForTimeout(1200);
    const input = field(page, 'Сумма');
    const st = async (label) => console.log(`${label} → amount=${await data('d.amount')} value=${await input.inputValue()} active=${await h.evalInFrame(app, sim, P.pay, 'document.activeElement.className')} caret=${await page.locator('.input-2-masked-overlay__caret_active').count()} экран=${(await text(P.pay)).slice(30, 75)}`);
    console.log('блок поля:', (await h.evalInFrame(app, sim, P.pay, `(function(){var e=document.querySelector('input');for(var i=0;i<5;i++)e=e.parentElement;return e.outerHTML.replace(/<!--.*?-->/g,'').slice(0,1800)})()`)));
    await st('старт');
    await page.locator('.input-2-masked-overlay').click();
    await sim.waitForTimeout(400);
    await st('клик по полю');
    await sim.keyboard.press('Backspace');
    await sim.waitForTimeout(300);
    await st('Backspace');
    await sim.keyboard.type('7');
    await sim.waitForTimeout(300);
    await st('цифра 7');
    await sim.keyboard.press('End');
    for (let i = 0; i < 6; i++) await sim.keyboard.press('Backspace');
    await sim.waitForTimeout(300);
    await st('End + 6×Backspace');
    await sim.keyboard.type('1500');
    await sim.waitForTimeout(300);
    await st('набрал 1500');
    await input.evaluate((e) => { e.focus(); e.select && e.select(); });
    await sim.keyboard.type('42');
    await sim.waitForTimeout(300);
    await st('select + 42');
    await sim.screenshot({ path: dir + 'probe9-amount.png' });
    await backHome();
  });

  await sec('B. «плюс» в шторке товара', async () => {
    const page = await h.openPage(app, sim, P.cart);
    await sim.waitForTimeout(1000);
    await page.getByText('Капучино', { exact: true }).click();
    await sim.waitForTimeout(2000);
    console.log('степперы html:', await h.evalInFrame(app, sim, P.cart, `(function(){var e=document.querySelector('.input-2-amount__steppers');return e?e.outerHTML.replace(/<!--.*?-->/g,'').slice(0,600):'нет'})()`));
    const steppers = page.locator('.input-2-amount__stepper');
    await steppers.nth(1).click();
    await sim.waitForTimeout(800);
    console.log('после плюс (nth 1): draftQty', await data('d.draftQty'));
    await steppers.nth(1).click();
    await sim.waitForTimeout(800);
    console.log('ещё плюс: draftQty', await data('d.draftQty'));
    await steppers.nth(0).click();
    await sim.waitForTimeout(800);
    console.log('минус (nth 0): draftQty', await data('d.draftQty'), '| кнопка:', await page.getByText(/В корзину ·/).first().innerText().catch(() => '?'));
    await sim.screenshot({ path: dir + 'probe9-sheet.png' });
    await h.evalInFrame(app, sim, 'app', 'my.clearStorageSync(), 1');
    await backHome();
  });

  await sec('C. анкета, шаг 2: город', async () => {
    const page = await h.openPage(app, sim, P.form);
    await sim.waitForTimeout(1000);
    for (const [label, v] of [['Фамилия и имя', 'Иванов Иван'], ['Телефон', '7011234567'], ['ИИН', '900101300123'], ['Дата рождения', '01011990']]) { await field(page, label).fill(v); }
    await page.getByText('Дальше', { exact: true }).click();
    await sim.waitForTimeout(1200);
    console.log('шаг 2, экран:', (await text(P.form)).slice(0, 500));
    await sim.screenshot({ path: dir + 'probe9-form2.png' });
    console.log('select html:', await h.evalInFrame(app, sim, P.form, `(function(){var e=document.querySelector('[id^=select-]');return e?e.outerHTML.replace(/<!--.*?-->/g,'').slice(0,1200):'нет select'})()`));
    await page.locator('[id^="select-"]').click();
    await sim.waitForTimeout(1500);
    await sim.screenshot({ path: dir + 'probe9-select.png' });
    console.log('после тапа, экран:', (await text(P.form)).slice(-400));
    await page.getByText('Алматы', { exact: true }).last().click();
    await sim.waitForTimeout(1500);
    console.log('city:', await data('d.form.city'), '| экран:', (await text(P.form)).slice(0, 260));
    const income = field(page, 'Доход в месяц');
    console.log('поле дохода:', await income.count());
    await income.fill('50000'); await income.blur().catch(() => {});
    await sim.waitForTimeout(500);
    console.log('income:', await data('d.form.income'), '| errors:', await data('d.errors'));
    await income.fill('300000'); await income.blur().catch(() => {});
    await page.getByText('Дальше', { exact: true }).click();
    await sim.waitForTimeout(1000);
    console.log('шаг:', await data('d.step'), '| экран:', (await text(P.form)).slice(0, 400));
    await sim.screenshot({ path: dir + 'probe9-form3.png' });
    await page.getByText('Отправить заявку', { exact: true }).click();
    await sim.waitForTimeout(800);
    console.log('без согласия:', await data('d.errors'), '| экран:', (await text(P.form)).slice(-200));
    await page.getByText('Согласен на проверку в кредитном бюро').click();
    await page.getByText('Отправить заявку', { exact: true }).click();
    await sim.waitForTimeout(2500);
    console.log('после отправки:', (await text(P.form)).slice(-200), '| route:', await h.currentRoute(app, sim));
    await page.getByText('Готово', { exact: true }).click().catch((e) => console.log('Готово:', e.message.split('\n')[0]));
    await sim.waitForTimeout(1200);
    console.log('после «Готово» route:', await h.currentRoute(app, sim));
    await h.evalInFrame(app, sim, 'app', 'my.clearStorageSync(), 1');
    await backHome();
  });

  await sec('D. каталог: шторки сортировки и кэшбэка (с чистого экрана)', async () => {
    const page = await h.openPage(app, sim, P.catalog);
    await sim.waitForTimeout(1500);
    await page.locator('.bcc-filter-sort').click();
    for (const ms of [1000, 3000, 6000]) {
      await sim.waitForTimeout(ms === 1000 ? 1000 : ms - (ms === 3000 ? 1000 : 3000));
      console.log(`через ${ms} мс: sheetMode=${await data('d.sheetMode')} «Сортировка» в DOM=${await page.getByText('Сортировка', { exact: true }).count()} видима=${await page.getByText('Сортировка', { exact: true }).first().isVisible().catch(() => false)} «По алфавиту»=${await page.getByText('По алфавиту').count()}`);
    }
    await sim.screenshot({ path: dir + 'probe9-sort.png' });
    console.log('шторка html:', await h.evalInFrame(app, sim, P.catalog, `(function(){var e=document.querySelector('[class*=bottom-sheet]');return e?e.outerHTML.replace(/<!--.*?-->/g,'').slice(0,1500):'нет bottom-sheet в DOM'})()`));
    console.log('хвост экрана:', (await text(P.catalog)).slice(-250));
  });
} finally {
  console.log('\nконсоль:', con.length, JSON.stringify(con.map((c) => c.type + ': ' + c.text.slice(0, 200)).slice(0, 25), null, 1));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
