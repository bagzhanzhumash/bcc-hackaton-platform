// Разведка 7: запрос геопозиции симулятора (Deny/Allow), ввод суммы, чипы AI, поля ввода.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 280 с, выхожу'); process.exit(2); }, 280_000).unref();
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile: 'ios' });
const con = h.watchConsole(sim);
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 4).join(' | ')); } };
const NEAR = 'tools/examples/nearby/index', PAY = 'cases/t1-payments/pages/pay/index', AI = 'cases/t2-ai/pages/assistant/index';
const plugin = () => sim.frameLocator('iframe[data-lyra-id="service-plugin"]');
try {
  await h.cleanStart(app, sim);
  await sec('гео: Deny', async () => {
    await h.openPage(app, sim, NEAR);
    await plugin().getByText('Deny').click({ timeout: 8000 });
    await sim.waitForTimeout(1500);
    console.log((await h.screenText(app, sim, NEAR)).replace(/\n+/g, ' ¦ ').slice(0, 400));
    await sim.screenshot({ path: dir + 'probe-geo-deny.png' });
    console.log('консоль:', JSON.stringify(con.slice(-2)).slice(0, 600));
    const page = await h.waitPage(sim, NEAR);
    await page.getByText('Повторить').click();
    await sim.waitForTimeout(1500);
    console.log('после «Повторить» запрос виден:', await plugin().getByText('Allow').isVisible().catch(() => false));
    await plugin().getByText('Allow').click({ timeout: 5000 });
    await sim.waitForTimeout(2500);
    console.log((await h.screenText(app, sim, NEAR)).replace(/\n+/g, ' ¦ ').slice(0, 500));
    await sim.screenshot({ path: dir + 'probe-geo-allow.png' });
    await h.tapBack(sim); await sim.waitForTimeout(1000);
    await h.openPage(app, sim, NEAR); await sim.waitForTimeout(2500);
    console.log('повторный вход, запрос виден:', await plugin().getByText('Allow').isVisible().catch(() => false));
    console.log((await h.screenText(app, sim, NEAR)).replace(/\n+/g, ' ¦ ').slice(0, 200));
    if (await plugin().getByText('Allow').isVisible().catch(() => false)) await plugin().getByText('Allow').click();
    await sim.waitForTimeout(800);
    await h.tapBack(sim); await sim.waitForTimeout(1000);
  });
  await sec('сумма на экране оплаты', async () => {
    const page = await h.openPage(app, sim, PAY);
    await sim.waitForTimeout(1500);
    console.log(await h.evalInFrame(app, sim, PAY, `(function(){var e=document.querySelector('[class*=input]');while(e&&!/Сумма/.test(e.innerText||''))e=e.parentElement;return (e||document.body).outerHTML.replace(/<!--.*?-->/g,'').slice(0,2500)})()`));
    console.log('inputs:', await h.evalInFrame(app, sim, PAY, `JSON.stringify([].slice.call(document.querySelectorAll('input,textarea')).map(function(e){return {cls:e.className,type:e.type,value:e.value,mode:e.inputMode,ro:e.readOnly,w:e.offsetWidth,h:e.offsetHeight}}))`));
    const input = page.locator('input').first();
    await input.click({ timeout: 5000 }).catch((e) => console.log('click input:', e.message.split('\n')[0]));
    await sim.waitForTimeout(500);
    await sim.keyboard.press('Meta+A'); await sim.keyboard.type('777');
    await sim.waitForTimeout(800);
    console.log('после ввода 777:', JSON.stringify(await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p[p.length-1].data.amount})()')), '| value:', await input.inputValue().catch(() => '?'));
    await sim.screenshot({ path: dir + 'probe-amount.png' });
    await input.fill('').catch((e) => console.log('fill "":', e.message.split('\n')[0]));
    await sim.waitForTimeout(500);
    console.log('после очистки:', JSON.stringify(await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p[p.length-1].data.amount})()')), '| кнопка:', await h.evalInFrame(app, sim, PAY, `(function(){var b=[].slice.call(document.querySelectorAll('[class*=button]')).filter(function(e){return /Оплатить/.test(e.innerText)})[0];return b?b.className+' disabled='+b.getAttribute('disabled')+' aria='+b.getAttribute('aria-disabled'):'нет'})()`));
    await input.fill('12abc.5').catch((e) => console.log('fill:', e.message.split('\n')[0]));
    await sim.waitForTimeout(500);
    console.log('после "12abc.5":', JSON.stringify(await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p[p.length-1].data.amount})()')), '| value:', await input.inputValue().catch(() => '?'));
    await input.fill('99999999999999999999').catch((e) => console.log('fill:', e.message.split('\n')[0]));
    await sim.waitForTimeout(500);
    console.log('после 20 девяток:', JSON.stringify(await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p[p.length-1].data.amount})()')), '| value:', await input.inputValue().catch(() => '?'));
    await sim.screenshot({ path: dir + 'probe-amount-big.png' });
    await h.tapBack(sim); await sim.waitForTimeout(1000);
  });
  await sec('AI: чип-подсказка и ввод', async () => {
    const page = await h.openPage(app, sim, AI);
    await sim.waitForTimeout(1500);
    await page.getByText('Как работает кэшбэк?').click();
    await sim.waitForTimeout(2500);
    console.log('после тапа по чипу:', (await h.screenText(app, sim, AI)).replace(/\n+/g, ' ¦ ').slice(0, 400));
    console.log('inputs:', await h.evalInFrame(app, sim, AI, `JSON.stringify([].slice.call(document.querySelectorAll('input,textarea')).map(function(e){return {cls:e.className,type:e.type,value:e.value,ph:e.placeholder}}))`));
    await page.locator('input, textarea').first().fill('привет');
    await sim.waitForTimeout(600);
    console.log('draft:', JSON.stringify(await h.evalInFrame(app, sim, 'app', '(function(){var p=getCurrentPages();return p[p.length-1].data.draft})()')));
    console.log('кнопки:', await h.evalInFrame(app, sim, AI, `JSON.stringify([].slice.call(document.querySelectorAll('[class*=button]')).map(function(e){return e.className.slice(0,120)+' | '+e.innerText}))`));
    await sim.screenshot({ path: dir + 'probe-ai.png' });
  });
} finally {
  console.log('\nконсоль всего:', con.length, JSON.stringify(con.map((c) => c.type + ': ' + c.text.slice(0, 160)), null, 1).slice(0, 2500));
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
}
