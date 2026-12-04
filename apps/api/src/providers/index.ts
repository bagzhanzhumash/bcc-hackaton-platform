/**
 * Выбор реализаций провайдеров по env:
 *   SECURITY_PROVIDER=mock|http (по умолчанию mock), SECURITY_API_URL, SECURITY_API_TOKEN
 *   QA_PROVIDER=mock|http       (по умолчанию mock), QA_API_URL, QA_API_TOKEN
 * Чтобы подключить реальный сервис — допишите маппинг в src/providers/http/index.ts и переключите env.
 */
import { HttpQaProvider, HttpSecurityProvider } from './http/index.js';
import { MockQaProvider, MockSecurityProvider } from './mock/index.js';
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
  if ((process.env.QA_PROVIDER ?? 'mock') === 'http') {
    return new HttpQaProvider(requireUrl('QA_API_URL'), process.env.QA_API_TOKEN);
  }
  return new MockQaProvider();
}
