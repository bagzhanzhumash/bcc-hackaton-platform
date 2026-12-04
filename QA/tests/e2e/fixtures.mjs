// Фикстура для тестов мини-приложения в симуляторе BCCGalaxy.
// Каждый тест получает свежую IDE с чистым хранилищем и устройством своего профиля
// (проекты ios и android в playwright.config.mjs). После теста в папке результата
// остаются: скриншоты шагов (steps/), видео окна симулятора (video/), журнал
// фальшивого хоста (host-log.json) и консоль (console.json); они же приложены к отчёту.
import { test as base, expect } from '@playwright/test';
import { homedir } from 'os';
import { basename } from 'path';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs';
import {
  launchSim, closeSim, cleanStart, installFakeHost, hostLog, openPage, waitPage,
  screenText, currentRoute, tapBack, reloadApp, watchConsole, evalInFrame
} from '../../harness/ide.mjs';

export const PROJECT = process.env.PROJECT || `${homedir()}/Downloads/bcc-hackathon-starter`;

export const test = base.extend({
  // ios — iPhone 13, 390×844; android — своё устройство 360×800. Задаётся проектом Playwright.
  profile: ['ios', { option: true }],

  mini: async ({ profile }, use, testInfo) => {
    const videoDir = testInfo.outputPath('video');
    const { app, sim } = await launchSim(PROJECT, { video: videoDir, profile });
    const consoleLog = watchConsole(sim);
    const startedAt = Date.now();
    await cleanStart(app, sim);
    mkdirSync(testInfo.outputPath('steps'), { recursive: true });
    let step = 0;

    await use({
      app,
      sim,
      profile,
      /** Исходы фальшивого хоста; платформа по умолчанию — профиль теста. Можно звать повторно. */
      host: (scenario = {}) => installFakeHost(app, sim, { platform: profile, ...scenario }),
      /** Открыть страницу напрямую (my.navigateTo). */
      open: (pagePath) => openPage(app, sim, pagePath),
      /** Фрейм страницы, открытой тапом. */
      page: (pagePath) => waitPage(sim, pagePath),
      text: (pagePath) => screenText(app, sim, pagePath),
      log: () => hostLog(app, sim),
      /** Вызовы хоста одного вида: тип события (MINIAPP_PAYMENT_REQUEST) или имя вызова (bccShare, getLocation). */
      calls: async (kind) => (await hostLog(app, sim)).filter((c) => c.type === kind || c.name === kind),
      /** Маршрут страницы, которую сейчас видит клиент. */
      route: () => currentRoute(app, sim),
      /** Стрелка «Назад» в шапке. */
      back: () => tapBack(sim),
      /** Перезапуск мини-приложения. Фальшивый хост после него нужно поставить заново. */
      restart: () => reloadApp(app, sim),
      /** Скриншот шага: сохраняется в steps/ и прикладывается к отчёту. */
      shot: async (name) => {
        const path = testInfo.outputPath('steps', `${String(++step).padStart(2, '0')}-${name}.png`);
        await sim.screenshot({ path });
        await testInfo.attach(`step ${step}: ${name}`, { path, contentType: 'image/png' });
        return path;
      },
      /** Секунд от старта теста — время события на видео. */
      videoTime: () => Math.round((Date.now() - startedAt) / 1000),
      /** Выполнить выражение во фрейме логики (ES5). Для подготовки состояния, не для проверок экрана. */
      evalApp: (expression) => evalInFrame(app, sim, 'app', expression),
      /** Выполнить выражение во фрейме страницы (ES5): размеры, цвета — то, чего нет в локаторах. */
      evalPage: (pagePath, expression) => evalInFrame(app, sim, pagePath.replace(/^\//, ''), expression)
    });

    const finalShot = testInfo.outputPath('steps', 'final.png');
    await sim.screenshot({ path: finalShot }).then(() => testInfo.attach('screen', { path: finalShot, contentType: 'image/png' })).catch(() => {});
    const log = await hostLog(app, sim).catch(() => []);
    writeFileSync(testInfo.outputPath('host-log.json'), JSON.stringify(log, null, 1));
    writeFileSync(testInfo.outputPath('console.json'), JSON.stringify(consoleLog, null, 1));
    await testInfo.attach('host-log', { path: testInfo.outputPath('host-log.json'), contentType: 'application/json' });
    await testInfo.attach('console', { path: testInfo.outputPath('console.json'), contentType: 'application/json' });
    // Оставляем хранилище пустым: следующий запуск начнёт с чистого состояния без перезагрузки.
    await evalInFrame(app, sim, 'app', 'my.clearStorageSync(), "ok"').catch(() => {});
    const video = sim.video();
    await closeSim(app);
    if (video) {
      const path = await video.path().catch(() => null);
      if (path) {
        // IDE пишет видео всех своих окон — оставляем только окно симулятора.
        for (const f of readdirSync(videoDir)) if (f !== basename(path)) rmSync(`${videoDir}/${f}`, { force: true });
        await testInfo.attach('video', { path, contentType: 'video/webm' }).catch(() => {});
      }
    }
  }
});

export { expect };
