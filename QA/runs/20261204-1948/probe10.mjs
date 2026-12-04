// Разведка 10: (A) как ввести сумму на оплате; (B) доходит ли нажатие «плюс» до страницы; (C) пустая шторка сортировки после поиска.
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
const P = { pay: 'cases/t1-payments/pages/pay/index', cart: 'tools/examples/cart/index', catalog: 'tools/examples/catalog/index' };
// Считаем вызовы обработчика страницы: доходит ли событие компонента до экрана.
const spy = (name) => h.evalInFrame(app, sim, 'app', `(function(){var p=getCurrentPages();p=p[p.length-1];var o=p.${name};self.__spy=self.__spy||{};self.__spy.${name}=[];p.${name}=function(){self.__spy.${name}.push([].slice.call(arguments).map(function(a){return typeof a==='object'?'[obj]':a}));return o.apply(this,arguments)};return 'spy ${name}'})()`);
const spied = (name) => h.evalInFrame(app, sim, 'app', `JSON.stringify((self.__spy||{}).${name}||null)`);

try {
  await h.cleanStart(app, sim);
  await h.installFakeHost(app, sim, { payment: 'held', platform: 'ios' });

  await sec('A. сумма на оплате', async () => {
    const page = await h.openPage(app, sim, P.pay);
    await sim.waitForTimeout(1200);
    console.log(await spy('onAmount'));
    const input = field(page, 'Сумма');
    const st = async (label) => console.log(`${label} → amount=${await data('d.amount')} value=${await input.inputValue()} onAmount=${await spied('onAmount')} экран=${(await text(P.pay)).slice(38, 72)}`);
    console.log('box input:', JSON.stringify(await input.boundingBox()), '| box overlay:', JSON.stringify(await page.locator('.input-2-masked-overlay').boundingBox().catch(() => null)));
    await input.click({ force: true });
    await sim.waitForTimeout(400);
    await st('клик по полю');
    await sim.keyboard.press('Backspace');
    await sim.waitForTimeout(300);
    await st('Backspace');
    await sim.keyboard.type('7');
    await sim.waitForTimeout(300);
    await st('цифра 7');
    await input.fill('777');
    await sim.waitForTimeout(300);
    await st('fill 777');
    // событие input вручную, как его шлёт браузер при наборе
    await input.evaluate((e) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, '1234'); e.dispatchEvent(new InputEvent('input', { bubbles: true, data: '4', inputType: 'insertText' })); });
    await sim.waitForTimeout(300);
    await st('native setter + InputEvent');
    await sim.screenshot({ path: dir + 'probe10-amount.png' });
    await backHome();
  });

  await sec('B. «плюс» в шторке товара', async () => {
    const page = await h.openPage(app, sim, P.cart);
    await sim.waitForTimeout(1000);
    await page.getByText('Капучино', { exact: true }).click();
    await sim.waitForTimeout(2000);
    console.log(await spy('onInc'), await spy('onDec'), await spy('onQtyInput'));
    const plus = page.locator('.input-2-amount__stepper').nth(1);
    console.log('box плюс:', JSON.stringify(await plus.boundingBox()));
    await plus.click();
    await sim.waitForTimeout(700);
    console.log(`click: draftQty=${await data('d.draftQty')} onInc=${await spied('onInc')} onQtyInput=${await spied('onQtyInput')}`);
    await plus.locator('span').click({ force: true });
    await sim.waitForTimeout(700);
    console.log(`click по иконке: draftQty=${await data('d.draftQty')} onInc=${await spied('onInc')} onQtyInput=${await spied('onQtyInput')}`);
    // настоящее касание через CDP
    const box = await plus.boundingBox();
    const cdp = await app.context().newCDPSession(sim);
    const pt = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await sim.waitForTimeout(700);
    console.log(`касание CDP: draftQty=${await data('d.draftQty')} onInc=${await spied('onInc')} onQtyInput=${await spied('onQtyInput')}`);
    await sim.screenshot({ path: dir + 'probe10-plus.png' });
    await h.evalInFrame(app, sim, 'app', 'my.clearStorageSync(), 1');
    await backHome();
  });

  await sec('C. каталог: поиск, затем сортировка', async () => {
    const page = await h.openPage(app, sim, P.catalog);
    await sim.waitForTimeout(1500);
    const search = page.locator('input').first();
    await search.fill('зерно');
    await sim.waitForTimeout(600);
    await search.fill('');
    await sim.waitForTimeout(600);
    console.log('после поиска и очистки:', await data('d.foundText'), '| фокус:', await h.evalInFrame(app, sim, P.catalog, 'document.activeElement.tagName'));
    await page.locator('.bcc-filter-sort').click();
    await sim.waitForTimeout(2500);
    console.log(`сортировка после поиска: sheetMode=${await data('d.sheetMode')} «Сортировка» в DOM=${await page.getByText('Сортировка', { exact: true }).count()} видима=${await page.getByText('Сортировка', { exact: true }).first().isVisible().catch(() => false)} «По алфавиту»=${await page.getByText('По алфавиту').count()}`);
    await sim.screenshot({ path: dir + 'probe10-sort-after-search.png' });
    console.log('хвост экрана:', (await text(P.catalog)).slice(-160));
  });
} finally {
  console.log('\nконсоль:', con.length, JSON.stringify(con.map((c) => c.type + ': ' + c.text.slice(0, 260)).slice(0, 25), null, 1));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
