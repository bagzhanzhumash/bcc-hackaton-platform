/** Мелкие утилиты без зависимостей. */

/** Строковый хэш FNV-1a → uint32 (детерминированный). */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Детерминированный ГПСЧ mulberry32: возвращает функцию → [0, 1). */
export function seededRandom(seed: string | number): () => number {
  let a = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const iso = (d: Date | number) => new Date(d).toISOString();

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Время относительно «сейчас»: ago({ days: 2, hours: 3 }). */
export function ago(p: { days?: number; hours?: number; minutes?: number }, now = Date.now()): number {
  return now - (p.days ?? 0) * DAY - (p.hours ?? 0) * HOUR - (p.minutes ?? 0) * MIN;
}

export function addDays(ts: number, days: number): number {
  return ts + days * DAY;
}

/** Только дата YYYY-MM-DD. */
export const isoDate = (ts: number) => new Date(ts).toISOString().slice(0, 10);

/** Сравнение версий «1.0.10» > «1.0.9». */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.\-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export const normalizeName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export const PLATFORM_LABEL = { ios: 'iOS', android: 'Android' } as const;
