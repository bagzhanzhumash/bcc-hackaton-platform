// Ручная проверка стенда: экран оплаты стартера с заданным исходом хоста.
// Запуск: node harness/chaos-pay.mjs [held|declined|cancelled|timeout] [ios|android]
import { homedir } from 'os';
import { launchSim, closeSim, resetStorage, installFakeHost, hostLog, openPage, screenText } from './ide.mjs';

const payment = process.argv[2] || 'declined';
const platform = process.argv[3] || 'ios';
const PAY_PAGE = 'cases/t1-payments/pages/pay/index';
const TITLES = ['Оплачено', 'Банк отказал', 'Оплата отменена', 'Платформа не ответила'];

const { app, sim } = await launchSim(process.env.PROJECT || `${homedir()}/Downloads/bcc-hackathon-starter`, { video: 'videos' });
try {
  await resetStorage(app, sim);
  console.log(await installFakeHost(app, sim, { payment, platform }));
  const page = await openPage(app, sim, PAY_PAGE);
  await page.getByText('Оплатить', { exact: true }).click();

  const limit = payment === 'timeout' ? 130 : 20; // у стартера таймаут оплаты 120 с
  let result = '';
  for (let i = 0; i < limit && !result; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const text = await screenText(app, sim, PAY_PAGE).catch(() => '');
    result = TITLES.find((t) => text.includes(t)) || '';
  }
  await sim.screenshot({ path: `pay-${payment}-${platform}.png` });
  console.log(`Сценарий ${payment}/${platform}. Экран показал: ${result || '(результата нет)'}`);
  console.log('Журнал хоста:', JSON.stringify(await hostLog(app, sim), null, 1));
} finally {
  const video = sim.video();
  await closeSim(app);
  if (video) console.log('Видео:', await video.path());
}
