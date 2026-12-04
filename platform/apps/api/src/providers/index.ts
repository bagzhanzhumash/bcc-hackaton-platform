/**
 * Выбор реализаций провайдеров по env:
 *   SECURITY_PROVIDER=mock|http (по умолчанию mock), SECURITY_API_URL, SECURITY_API_TOKEN
 *   QA_PROVIDER=auto|mock|preflight-qa|http (по умолчанию auto), QA_API_URL, QA_API_TOKEN
 *     auto         — preflight-qa (QA-сервис Диаса, импорт прогона из QA_DIR) для заявок-целей прогона
 *                    (mpaasAppId/h5Url содержит «bcc-hackathon-starter»), остальные — mock;
 *     preflight-qa — все заявки через импорт прогона QA_DIR/runs/<QA_RUN> (+ QA_LIVE=1 — живой режим, заготовка);
 *     mock / http  — как раньше.
 * Чтобы подключить реальный сервис — допишите маппинг в src/providers/http/index.ts и переключите env.
 */
import { HttpQaProvider, HttpSecurityProvider } from './http/index.js';
import { MockQaProvider, MockSecurityProvider } from './mock/index.js';
import { AutoQaProvider, PreflightQaProvider } from './preflightQa/index.js';
import type { QaTestProvider, SecurityScanProvider } from './types.js';

export type { QaTestProvider, SecurityScanProvider } from './types.js';

function requireUrl(name: string): string {
  const url = process.env[name];
  if (!url) throw new Error(`Задан http-провайдер, но не указан ${name}`);
  return url.replace(/\/+$/, '');
}

export function createSecurityProvider(): SecurityScanProvider {
  if ((process.env.SECURITY_PROVIDER ?? 'mock') === 'http') {
    return new HttpSecurityProvider(requireUrl('SECURITY_API_URL'), process.env.SECURITY_API_TOKEN);
  }
  return new MockSecurityProvider();
}

export function createQaProvider(): QaTestProvider {
  const mode = (process.env.QA_PROVIDER ?? 'auto').trim().toLowerCase();
  if (mode === 'http') return new HttpQaProvider(requireUrl('QA_API_URL'), process.env.QA_API_TOKEN);
  if (mode === 'mock') return new MockQaProvider();
  if (mode === 'preflight-qa') return new PreflightQaProvider();
  if (mode !== 'auto') console.warn(`[qa] неизвестный QA_PROVIDER=${mode} — используем auto`);
  return new AutoQaProvider(new MockQaProvider(), new PreflightQaProvider());
}
