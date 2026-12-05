import type { Platform } from '@preflight/shared';

/** Подписи платформ (профилей). */
export const PLATFORM_LABEL: Record<Platform, string> = { ios: 'iOS', android: 'Android' };

const dateTimeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const relFmt = new Intl.RelativeTimeFormat('ru-RU', { numeric: 'auto' });

function toDate(value: string | number | Date | undefined | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Дата по-русски.
 * formatDate(iso) → «5 дек. 2026 г., 14:30»; formatDate(iso, { time: false }) → «5 декабря 2026 г.»;
 * formatDate(iso, { short: true }) → «5 дек.». Пустое/некорректное значение → «—».
 */
export function formatDate(value: string | number | Date | undefined | null, opts: { time?: boolean; short?: boolean } = {}): string {
  const d = toDate(value);
  if (!d) return '—';
  if (opts.short) return shortDateFmt.format(d);
  return opts.time === false ? dateFmt.format(d) : dateTimeFmt.format(d);
}

/** Время с секундами: «14:30:05» — для ленты событий. */
export function formatTime(value: string | number | Date | undefined | null): string {
  const d = toDate(value);
  return d ? timeFmt.format(d) : '—';
}

/** Относительное время: «5 минут назад», «вчера», «через 3 дня». */
export function formatRelative(value: string | number | Date | undefined | null, now: number = Date.now()): string {
  const d = toDate(value);
  if (!d) return '—';
  const diffSec = Math.round((d.getTime() - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 45) return 'только что';
  if (abs < 3600) return relFmt.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86_400) return relFmt.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86_400 * 30) return relFmt.format(Math.round(diffSec / 86_400), 'day');
  return formatDate(d, { time: false });
}

/** Длительность: 850 → «0,9 с», 65000 → «1 мин 5 с». */
export function formatDuration(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || Number.isNaN(ms)) return '—';
  if (ms < 60_000) return `${(ms / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с`;
  const min = Math.floor(ms / 60_000);
  const sec = Math.round((ms % 60_000) / 1000);
  return sec ? `${min} мин ${sec} с` : `${min} мин`;
}

/** Склонение: plural(3, ['находка', 'находки', 'находок']) → «находки». */
export function plural(n: number, forms: [string, string, string]): string {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
  return forms[2];
}

/** Число со словом: countLabel(3, ['находка','находки','находок']) → «3 находки». */
export function countLabel(n: number, forms: [string, string, string]): string {
  return `${n.toLocaleString('ru-RU')} ${plural(n, forms)}`;
}

/** Дата через N дней в формате YYYY-MM-DD (для сроков исправления/повторной подачи). */
export function isoDateInDays(days: number, from: Date = new Date()): string {
  const d = new Date(from.getTime() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}
