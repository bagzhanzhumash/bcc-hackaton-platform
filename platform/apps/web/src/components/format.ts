import type { Platform } from '@preflight/shared';

/** Подписи платформ (профилей). */
export const PLATFORM_LABEL: Record<Platform, string> = { ios: 'iOS', android: 'Android' };

const dateTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function toDate(value: string | number | Date | undefined | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Форматирует дату по-русски.
 * formatDate('2026-12-05T09:30:00Z') → «5 дек. 2026 г., 14:30»
 * formatDate(iso, { time: false })   → «5 декабря 2026 г.»
 * Пустое/некорректное значение → «—».
 */
export function formatDate(value: string | number | Date | undefined | null, opts: { time?: boolean } = {}): string {
  const d = toDate(value);
  if (!d) return '—';
  return opts.time === false ? dateFmt.format(d) : dateTimeFmt.format(d);
}

/** Время с секундами: «14:30:05» — для ленты событий. */
export function formatTime(value: string | number | Date | undefined | null): string {
  const d = toDate(value);
  return d ? timeFmt.format(d) : '—';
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
