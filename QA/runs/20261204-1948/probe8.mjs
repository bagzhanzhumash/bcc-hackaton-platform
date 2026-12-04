// Разведка 8: как вести себя с полями ввода, шторками, календарём и двойным нажатием.
// Один запуск IDE; вывод — в probe8.log. Запуск: node probe8.mjs > probe8.log 2>&1
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 420 с'); process.exit(2); }, 420_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
sim.setDefaultTimeout(8000);
const con = h.watchConsole(sim);
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | ')); } };
const data = (expr = 'd') => h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();var d=p[p.length-1].data;return JSON.stringify(${expr})})()`);
const text = async (path) => (await h.screenText(app, sim, path)).replace(/\n+/g, ' ¦ ');
const field = (page, label) => page.locator(`xpath=//*[normalize-space(text())="${label}"]/ancestor::*[.//input or .//textarea][1]//*[self::input or self::textarea]`).first();
const inputs = (path) => h.evalInFrame(app, sim, path, `JSON.stringify([].slice.call(document.querySelectorAll('input,textarea')).map(function(e){return (e.className||'').split(' ')[0]+'|type='+e.type+'|mode='+e.inputMode+'|max='+e.maxLength+'|ro='+e.readOnly+'|val='+e.value+'|vis='+(e.offsetWidth>0)}))`);
const backHome = async () => { for (let i = 0; i < 5 && (await h.currentRoute(app, sim)) !== 'demo/home/index'; i++) { await h.tapBack(sim).catch(() => {}); await sim.waitForTimeout(900); } };
const P = { pay: 'cases/t1-payments/pages/pay/index', bridges: 'cases/t3-platform/pages/bridges/index', ai: 'cases/t2-ai/pages/assistant/index', consent: 'cases/t3-platform/pages/consent/index', form: 'tools/examples/form/index', booking: 'tools/examples/booking/index', cart: 'tools/examples/cart/index', basket: 'tools/examples/basket/index', loan: 'tools/examples/loan/index', catalog: 'tools/examples/catalog/index', payConfirm: 'tools/examples/pay-confirm/index' };
const pays = async () => (await h.hostLog(app, sim)).filter((c) => c.type === 'MINIAPP_PAYMENT_REQUEST');

try {
  await h.cleanStart(app, sim);
  await h.installFakeHost(app, sim, { payment: 'held', platform: 'ios' });

  await sec('A. сумма на оплате', async () => {
    const page = await h.openPage(app, sim, P.pay);
    await sim.waitForTimeout(1200);
    console.log('inputs:', await inputs(P.pay));
    const input = field(page, 'Сумма');
    console.log('поле по подписи найдено:', await input.count());
    const btn = page.getByText('Оплатить', { exact: true });
    console.log('кнопка html:', (await btn.evaluate((e) => { let p = e; for (let i = 0; i < 4 && p.parentElement; i++) p = p.parentElement; return p.outerHTML.replace(/<!--.*?-->/g, '').slice(0, 700); })));
    for (const v of ['777', '', '0', '100.5', '99999999999999999999']) {
      await input.fill(v).catch((e) => console.log(`fill(${v}):`, e.message.split('\n')[0]));
      await sim.waitForTimeout(400);
      console.log(`fill("${v}") → amount=${await data('d.amount')} value=${await input.inputValue().catch(() => '?')} экран: ${(await text(P.pay)).slice(0, 90)}`);
      if (v === '' || v === '0') console.log('   кнопка class:', await btn.evaluate((e) => { let p = e, out = []; for (let i = 0; i < 4 && p; i++, p = p.parentElement) out.push(p.className); return out.join(' < '); }));
    }
    await sim.screenshot({ path: dir + 'probe8-amount-big.png' });
    await input.fill('');
    await input.pressSequentially('12abc3');
    await sim.waitForTimeout(400);
    console.log(`type("12abc3") → amount=${await data('d.amount')} value=${await input.inputValue()}`);
    await input.fill('');
    await input.focus();
    await sim.keyboard.insertText('1 500,75 тг');
    await sim.waitForTimeout(400);
    console.log(`insertText("1 500,75 тг") → amount=${await data('d.amount')} value=${await input.inputValue()}`);
    await input.fill('');
    await input.pressSequentially('1500,75');
    await sim.waitForTimeout(400);
    console.log(`type("1500,75") → amount=${await data('d.amount')} value=${await input.inputValue()}`);
    await input.fill('');
    await input.pressSequentially('1500.75');
    await sim.waitForTimeout(400);
    console.log(`type("1500.75") → amount=${await data('d.amount')} value=${await input.inputValue()} экран: ${(await text(P.pay)).slice(0, 90)}`);
    await btn.click();
    await sim.waitForTimeout(2500);
    console.log('оплата дробной суммы → экран:', (await text(P.pay)).slice(0, 300), '| запрос:', JSON.stringify((await pays()).at(-1)?.params));
    await sim.screenshot({ path: dir + 'probe8-amount-fraction.png' });
    await backHome();
  });

  await sec('B. двойное нажатие там, где защиты нет (мосты)', async () => {
    const page = await h.openPage(app, sim, P.bridges);
    const before = (await pays()).length;
    await page.getByText('Оплатить 100 ₸', { exact: true }).dblclick();
    await sim.waitForTimeout(2500);
    console.log('запросов оплаты после dblclick:', (await pays()).length - before, '| журнал:', (await text(P.bridges)).split('Журнал')[1]?.slice(0, 300));
    await backHome();
  });

  await sec('C. AI: ввод и отправка', async () => {
    const page = await h.openPage(app, sim, P.ai);
    await sim.waitForTimeout(1000);
    console.log('inputs:', await inputs(P.ai));
    const input = field(page, 'Сообщение');
    console.log('поле по подписи:', await input.count());
    await input.fill('привет');
    await sim.waitForTimeout(400);
    console.log('draft:', await data('d.draft'));
    console.log('кнопки:', await h.evalInFrame(app, sim, P.ai, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=button]')).map(function(e){return e.className.slice(0,140)}))`));
    await page.locator('.composer [class*="button"]').last().click();
    await sim.waitForTimeout(2000);
    console.log('после отправки:', (await text(P.ai)).slice(0, 300), '| draft:', await data('d.draft'), '| value:', await input.inputValue());
    await backHome();
  });

  await sec('D. анкета', async () => {
    const page = await h.openPage(app, sim, P.form);
    await sim.waitForTimeout(1000);
    console.log('inputs:', await inputs(P.form));
    for (const [label, v] of [['Фамилия и имя', 'Иванов Иван'], ['Телефон', '7011234567'], ['ИИН', '900101300123'], ['Дата рождения', '01011990']]) {
      const f = field(page, label);
      await f.fill(v).catch((e) => console.log(`fill ${label}:`, e.message.split('\n')[0]));
      await f.blur().catch(() => {});
      await sim.waitForTimeout(300);
    }
    console.log('form:', await data('d.form'), '| errors:', await data('d.errors'));
    console.log('экран:', (await text(P.form)).slice(0, 300));
    await sim.screenshot({ path: dir + 'probe8-form1.png' });
    await page.getByText('Дальше', { exact: true }).click();
    await sim.waitForTimeout(800);
    console.log('step:', await data('d.step'), '| inputs:', await inputs(P.form));
    await page.getByText('Город', { exact: true }).first().click();
    await sim.waitForTimeout(1200);
    await sim.screenshot({ path: dir + 'probe8-select.png' });
    console.log('после тапа по «Город»:', (await text(P.form)).slice(0, 400));
    await page.getByText('Алматы', { exact: true }).last().click();
    await sim.waitForTimeout(1200);
    console.log('city:', await data('d.form.city'), '| экран:', (await text(P.form)).slice(0, 200));
    const income = field(page, 'Доход в месяц');
    await income.fill('300000'); await income.blur().catch(() => {});
    await page.getByText('Дальше', { exact: true }).click();
    await sim.waitForTimeout(800);
    console.log('step:', await data('d.step'), '| экран:', (await text(P.form)).slice(0, 300));
    await sim.screenshot({ path: dir + 'probe8-form3.png' });
    await h.evalInFrame(app, sim, 'app', 'my.removeStorageSync({key:"example-loan-application"}), 1');
    await backHome();
  });

  await sec('E. бронь: календарь', async () => {
    const page = await h.openPage(app, sim, P.booking);
    await sim.waitForTimeout(1000);
    console.log('экран:', (await text(P.booking)).slice(0, 300));
    console.log('чипы:', await h.evalInFrame(app, sim, P.booking, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=chip]')).filter(function(e){return /^\\d\\d:\\d\\d$/.test(e.innerText.trim())}).slice(0,8).map(function(e){return e.innerText.trim()+':'+e.className}))`));
    await page.locator('#date-picker-wrapper').click();
    await sim.waitForTimeout(1500);
    await sim.screenshot({ path: dir + 'probe8-calendar.png' });
    console.log('дни:', await h.evalInFrame(app, sim, P.booking, `JSON.stringify([].slice.call(document.querySelectorAll('[data-date]')).filter(function(e){return e.getAttribute('data-date')}).slice(0,40).map(function(e){return e.getAttribute('data-date')+'|'+e.innerText.trim()+'|'+e.className.replace(/bcc-date-picker-/g,'').slice(0,60)}))`));
    console.log('minDate/maxDate:', await data('[d.minDate,d.maxDate]'));
    const t = new Date(Date.now() + 24 * 3600 * 1000);
    const iso = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const cell = page.locator(`[data-date*="${iso}"]`);
    console.log('ячейка завтра по ISO:', await cell.count());
    if (await cell.count()) await cell.first().click(); else await page.locator('.bcc-date-picker-knob__text').filter({ hasText: new RegExp(`^${t.getDate()}$`) }).first().click();
    await sim.waitForTimeout(1500);
    console.log('date:', await data('d.date'), '| slots:', await data('d.slots.map(function(s){return s.text+(s.disabled?"x":"")})'));
    await sim.screenshot({ path: dir + 'probe8-booking-date.png' });
    console.log('чипы после даты:', await h.evalInFrame(app, sim, P.booking, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=chip]')).filter(function(e){return /^\\d\\d:\\d\\d$/.test(e.innerText.trim())}).slice(0,8).map(function(e){return e.innerText.trim()+':'+e.className}))`));
    console.log('экран:', (await text(P.booking)).slice(0, 400));
    console.log('inputs:', await inputs(P.booking));
    await backHome();
  });

  await sec('F. меню и корзина', async () => {
    const page = await h.openPage(app, sim, P.cart);
    await sim.waitForTimeout(1000);
    await page.getByText('Капучино', { exact: true }).click();
    await sim.waitForTimeout(1500);
    await sim.screenshot({ path: dir + 'probe8-sheet.png' });
    console.log('шторка, экран:', (await text(P.cart)).slice(0, 500));
    console.log('inputs:', await inputs(P.cart), '| степперы:', await page.locator('.input-2-amount__stepper').count());
    await page.locator('.input-2-amount__stepper').last().click();
    await sim.waitForTimeout(500);
    console.log('после «плюс»: draftQty', await data('d.draftQty'));
    const qty = field(page, 'Количество');
    console.log('поле «Количество»:', await qty.count());
    await qty.fill('999').catch((e) => console.log('fill qty:', e.message.split('\n')[0]));
    await sim.waitForTimeout(500);
    console.log('после 999: draftQty', await data('d.draftQty'), '| value', await qty.inputValue().catch(() => '?'));
    await qty.fill('2').catch(() => {});
    await sim.waitForTimeout(400);
    console.log('кнопка шторки:', await page.getByText(/В корзину ·/).count(), (await page.getByText(/В корзину ·/).first().innerText().catch(() => '?')));
    await page.getByText(/В корзину ·/).first().click();
    await sim.waitForTimeout(1200);
    console.log('после добавления:', await data('[d.count,d.sumText]'), '| экран:', (await text(P.cart)).slice(0, 300));
    await sim.screenshot({ path: dir + 'probe8-cart.png' });
    await page.getByText(/Корзина ·/).click();
    const basket = await h.waitPage(sim, P.basket);
    await sim.waitForTimeout(1200);
    console.log('корзина:', (await text(P.basket)).slice(0, 600));
    console.log('inputs:', await inputs(P.basket), '| «Оплатить» точное до открытия окна:', await basket.getByText('Оплатить', { exact: true }).count(), 'видим:', await basket.getByText('Оплатить', { exact: true }).first().isVisible().catch(() => false));
    const promo = field(basket, 'Промокод');
    await promo.fill('BCC10');
    await sim.waitForTimeout(500);
    console.log('иконки у промокода:', await h.evalInFrame(app, sim, P.basket, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=icon]')).slice(0,30).map(function(e){return e.className.slice(0,70)}))`));
    await sim.screenshot({ path: dir + 'probe8-basket.png' });
    await h.evalInFrame(app, sim, 'app', 'my.clearStorageSync(), 1');
    await backHome();
  });

  await sec('G. калькулятор', async () => {
    const page = await h.openPage(app, sim, P.loan);
    await sim.waitForTimeout(1000);
    console.log('экран:', (await text(P.loan)).slice(0, 400));
    console.log('inputs:', await inputs(P.loan));
    const amount = field(page, 'Сумма');
    for (const v of ['0', '999999999', '2000000']) {
      await amount.fill(v).catch((e) => console.log(`fill(${v}):`, e.message.split('\n')[0]));
      await amount.blur().catch(() => {});
      await sim.waitForTimeout(600);
      console.log(`fill("${v}") → amount=${await data('d.amount')} платёж=${await data('d.paymentText')} переплата=${await data('d.overpayText')} value=${await amount.inputValue().catch(() => '?')}`);
    }
    await sim.screenshot({ path: dir + 'probe8-loan.png' });
    await page.getByText('График платежей', { exact: true }).first().click();
    await sim.waitForTimeout(1500);
    console.log('строк графика в DOM:', await page.getByText(/^\d+\. [а-я]{3} \d{4}$/).count(), '| видима первая:', await page.getByText(/^1\. [а-я]{3} \d{4}$/).first().isVisible().catch(() => false));
    await sim.screenshot({ path: dir + 'probe8-schedule.png' });
    await backHome();
  });

  await sec('H. каталог', async () => {
    const page = await h.openPage(app, sim, P.catalog);
    await sim.waitForTimeout(1000);
    console.log('inputs:', await inputs(P.catalog));
    const search = page.locator('input').first();
    await search.fill('зерно');
    await sim.waitForTimeout(500);
    console.log('поиск «зерно»:', await data('d.foundText'), '| экран:', (await text(P.catalog)).slice(0, 200));
    await search.fill('');
    await sim.waitForTimeout(400);
    console.log('после очистки:', await data('d.foundText'));
    await page.locator('.bcc-filter-sort').click();
    await sim.waitForTimeout(1200);
    await sim.screenshot({ path: dir + 'probe8-sort.png' });
    await page.getByText('По алфавиту', { exact: true }).click();
    await sim.waitForTimeout(1200);
    console.log('sort:', await data('d.sort'), '| первый:', await data('d.items[0].name'));
    await page.getByText('Кэшбэк', { exact: true }).first().click();
    await sim.waitForTimeout(1200);
    await sim.screenshot({ path: dir + 'probe8-cashback.png' });
    console.log('шторка кэшбэка:', (await text(P.catalog)).slice(-300), '| inputs:', await inputs(P.catalog));
    const slider = field(page, 'Кэшбэк');
    console.log('поле слайдера:', await slider.count());
    await slider.fill('10').catch((e) => console.log('fill slider:', e.message.split('\n')[0]));
    await slider.blur().catch(() => {});
    await sim.waitForTimeout(600);
    console.log('draft:', await data('[d.draftCashback,d.draftCount]'));
    await page.getByText(/Показать \d/).click();
    await sim.waitForTimeout(1200);
    console.log('после применения:', await data('[d.minCashback,d.foundText]'), '| экран:', (await text(P.catalog)).slice(0, 200));
    await backHome();
  });

  await sec('I. неактивная кнопка и окна', async () => {
    const consent = await h.openPage(app, sim, P.consent);
    await sim.waitForTimeout(800);
    console.log('«Подключить» (неактивна) class:', await consent.getByText('Подключить', { exact: true }).evaluate((e) => { let p = e, out = []; for (let i = 0; i < 4 && p; i++, p = p.parentElement) out.push(p.className); return out.join(' < '); }));
    console.log('чекбоксы:', await h.evalInFrame(app, sim, P.consent, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=checkbox]')).slice(0,6).map(function(e){return e.className.slice(0,90)}))`));
    await backHome();
    const pc = await h.openPage(app, sim, P.payConfirm);
    await sim.waitForTimeout(800);
    console.log('pay-confirm: «Оплатить» точное до окна:', await pc.getByText('Оплатить', { exact: true }).count(), '| «Оплачено»:', await pc.getByText('Оплачено', { exact: true }).count(), '| кнопка страницы:', await pc.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).count());
    await pc.getByText(/^\s*Оплатить 1\s500 ₸\s*$/).first().click();
    await sim.waitForTimeout(1000);
    console.log('окно открыто: «Оплатить» точное:', await pc.getByText('Оплатить', { exact: true }).count(), '| вопрос:', await pc.getByText(/Оплатить 1\s500 ₸\?/).count());
    await sim.screenshot({ path: dir + 'probe8-modal.png' });
    await pc.getByText('Оплатить', { exact: true }).dblclick();
    await sim.waitForTimeout(3000);
    console.log('после dblclick в окне: запросов оплаты всего', (await pays()).length, '| экран:', (await text(P.payConfirm)).slice(0, 200));
    await sim.screenshot({ path: dir + 'probe8-paid.png' });
  });
} finally {
  console.log('\nконсоль:', con.length, JSON.stringify(con.map((c) => c.type + ': ' + c.text.slice(0, 140)).slice(0, 25), null, 1));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
