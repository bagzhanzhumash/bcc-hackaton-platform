/**
 * Какой ответ SecGate показывать для заявки (детерминированно, см. apps/api/README.md, «SecGate»).
 *
 * Реальный код есть только у демо Coffee Go (apps/demo-miniapp) — его можно просканировать живьём (SECGATE_URL).
 * Остальные заявки получают запись реального ответа SecGate. Вымышленные сидовые приложения
 * (Kino.kz, Аптека Плюс, Подписка, QuickLoan…) переиспользуют записи реальных сканов — это указано
 * во внутренней заметке находки (только для банка).
 */
import type { Submission } from '@preflight/shared';
import { normalizeName } from '../../lib/util.js';
import { DEMO_MINIAPP_DIR, type RecordingKey } from './source.js';
import { join } from 'node:path';

export interface SecgateSource {
  recording: RecordingKey;
  /** Подмножество находок записи (id находок SecGate). */
  pick?: string[];
  /** Код для живой проверки (POST /scan), если заявка соответствует известному коду. */
  live?: { clientPath: string; serverFile?: string; declaredDomains: string[] };
}

/** Подмножества находок записи hackathon-starter: high без critical для вымышленных приложений. */
export const STARTER_SUBSETS = {
  /** Kino.kz: одна высокая — запрос к незаявленному домену (принятие риска). */
  kino: ['F-005'],
  /** Аптека Плюс: HTTP без шифрования, незаявленный домен, ПДн в журнале. */
  pharmacy: ['F-001', 'F-003', 'F-010'],
  /** Подписка: одна высокая — запрос по HTTP (принятый риск в решении). */
  subscription: ['F-001'],
} satisfies Record<string, string[]>;

const STARTER_KEY = 'bcc-hackathon-starter';

function hostOf(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return undefined;
  }
}

/** H5-ссылка ведёт на демо Coffee Go (apps/demo-miniapp на :5180 или его демо-домен). */
export function isDemoCoffeeGo(sub: Submission): boolean {
  const host = hostOf(sub.h5Url);
  if (!host) return false;
  return host.endsWith(':5180') || host === 'coffee-go.demo.bcc.kz';
}

export function selectSecgateSource(sub: Submission, version: string, isResubmission: boolean): SecgateSource {
  const name = normalizeName(sub.appName);
  const changelog = sub.versions.find((v) => v.version === version)?.changelog ?? '';
  const fixed = isResubmission || /исправ/i.test(changelog);
  const isStarter = [sub.mpaasAppId, sub.h5Url].some((v) => !!v && v.toLowerCase().includes(STARTER_KEY));

  if (isStarter) return { recording: 'hackathon-starter' };
  if (isDemoCoffeeGo(sub)) {
    // Живая проверка сканирует реальный код демо Coffee Go; запись — фолбэк.
    const host = hostOf(sub.h5Url)!;
    return {
      recording: fixed ? 'clean-h5' : 'coffee-go',
      live: {
        clientPath: join(DEMO_MINIAPP_DIR, 'public'),
        serverFile: join(DEMO_MINIAPP_DIR, 'server.mjs'),
        declaredDomains: host.startsWith('localhost') || host.startsWith('127.0.0.1') ? [] : [host.replace(/:\d+$/, '')],
      },
    };
  }
  // После доработки: запись чистой сборки (единственный реальный скан без находок).
  if (fixed) return { recording: 'clean-h5' };
  if (name.includes('подписка')) return { recording: 'hackathon-starter', pick: STARTER_SUBSETS.subscription };
  if (name.startsWith('kino.kz')) return { recording: 'hackathon-starter', pick: STARTER_SUBSETS.kino };
  if (name.startsWith('аптека')) return { recording: 'hackathon-starter', pick: STARTER_SUBSETS.pharmacy };
  if (name.startsWith('taxigo')) return { recording: 'clean-h5' };
  if (name.startsWith('quickloan')) return { recording: 'zerno-1.2.0' };
  if (name.startsWith('coffee go')) return { recording: 'coffee-go' }; // Coffee Go, Бизнес-ланч
  // Неизвестное приложение: H5 — запись Coffee Go, mPaaS — запись Hackathon Starter.
  return { recording: sub.sourceType === 'mpaas' ? 'hackathon-starter' : 'coffee-go' };
}
