// Разведка 11: шторка товара и шторка сортировки — первое и повторное открытие, где лежит содержимое.
import { homedir } from 'os';
import * as h from '../../harness/ide.mjs';

const dir = new URL('.', import.meta.url).pathname;
setTimeout(() => { console.log('СТОРОЖ: 240 с'); process.exit(2); }, 240_000).unref();
const profile = process.argv[2] || 'ios';
const { app, sim } = await h.launchSim(`${homedir()}/Downloads/bcc-hackathon-starter`, { profile });
sim.setDefaultTimeout(8000);
const sec = async (name, fn) => { try { console.log(`\n##### ${name}`); await fn(); } catch (e) { console.log('ОШИБКА', String(e.message || e).split('\n').slice(0, 3).join(' | ')); } };
const P = { cart: 'tools/examples/cart/index', catalog: 'tools/examples/catalog/index' };
// Прямоугольник элемента в координатах страницы (экран 390×844 или 360×800) и высота окна.
const rect = (path, selector) => h.evalInFrame(app, sim, path, `(function(){var e=document.querySelector(${JSON.stringify(selector)});if(!e)return 'нет '+${JSON.stringify(selector)};var r=e.getBoundingClientRect();var chain=[];for(var p=e;p&&chain.length<9;p=p.parentElement){var s=getComputedStyle(p);chain.push((p.className||p.tagName).toString().slice(0,48)+' top='+Math.round(p.getBoundingClientRect().top)+' h='+Math.round(p.getBoundingClientRect().height)+' pos='+s.position+(s.transform!=='none'?' tr='+s.transform:''))}return 'top='+Math.round(r.top)+' bottom='+Math.round(r.bottom)+' окно='+innerHeight+'\\n    '+chain.join('\\n    ')})()`);
const backHome = async () => { for (let i = 0; i < 5 && (await h.currentRoute(app, sim)) !== 'demo/home/index'; i++) { await h.tapBack(sim).catch(() => {}); await sim.waitForTimeout(900); } };

try {
  await h.cleanStart(app, sim);
  await sec(`меню, профиль ${profile}`, async () => {
    const page = await h.openPage(app, sim, P.cart);
    await sim.waitForTimeout(1500);
    await page.getByText('Капучино', { exact: true }).click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe11-${profile}-sheet-open1.png` });
    console.log('1-е открытие, .sheet:', await rect(P.cart, '.sheet'));
    await page.locator('body').click({ position: { x: 180, y: 160 }, force: true });
    await sim.waitForTimeout(1500);
    await page.getByText('Капучино', { exact: true }).click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe11-${profile}-sheet-open2.png` });
    console.log('2-е открытие (тот же товар), .sheet:', (await rect(P.cart, '.sheet')).split('\n')[0]);
    await page.locator('body').click({ position: { x: 180, y: 160 }, force: true });
    await sim.waitForTimeout(1500);
    await page.getByText('Латте', { exact: true }).click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe11-${profile}-sheet-open3.png` });
    console.log('3-е открытие (другой товар), .sheet:', (await rect(P.cart, '.sheet')).split('\n')[0]);
    await backHome();
  });
  await sec(`каталог, профиль ${profile}`, async () => {
    const page = await h.openPage(app, sim, P.catalog);
    await sim.waitForTimeout(1500);
    await page.locator('.bcc-filter-sort').click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe11-${profile}-sort-open1.png` });
    console.log('1-е открытие сортировки, .sheet:', await rect(P.catalog, '.sheet'));
    await page.locator('body').click({ position: { x: 180, y: 160 }, force: true });
    await sim.waitForTimeout(1500);
    await page.locator('.bcc-filter-sort').click();
    await sim.waitForTimeout(2500);
    await sim.screenshot({ path: `${dir}probe11-${profile}-sort-open2.png` });
    console.log('2-е открытие сортировки, .sheet:', (await rect(P.catalog, '.sheet')).split('\n')[0]);
  });
} finally {
  await h.resetStorage(app, sim).catch(() => {});
  await h.closeSim(app);
  process.exit(0);
}
