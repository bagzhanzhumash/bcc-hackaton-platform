// Механическая сверка цитаты с кодом. Находка, чью цитату нельзя найти в файле,
// до оператора не доходит — главный фильтр от галлюцинаций, и он не зависит от модели.
import type { Workspace } from './workspace';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Убирает «  12| » из строк, если модель скопировала вывод read_file вместе с номерами */
export function cleanEvidence(evidence: string): string {
  return String(evidence || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d+\|\s?/, ''))
    .join('\n')
    .trim();
}

export interface EvidenceCheck {
  ok: boolean;
  line: number;
  reason?: string;
}

export function checkEvidence(ws: Workspace, file: string, line: number, evidence: string): EvidenceCheck {
  if (!ws.has(file)) return { ok: false, line, reason: `файла ${file} нет в пакете` };
  const ev = cleanEvidence(evidence);
  const evLines = ev.split('\n').map(norm).filter((l) => l.length >= 4);
  if (evLines.length === 0) return { ok: false, line, reason: 'пустая цитата' };

  const all = ws.lines(file).map(norm);
  const first = evLines[0];

  // каждая строка цитаты должна быть в файле
  for (const e of evLines) {
    if (!all.some((l) => l.includes(e))) {
      return { ok: false, line, reason: `фрагмент не найден в ${file}: «${e.slice(0, 80)}»` };
    }
  }

  // ближайшее к заявленной строке вхождение первой строки цитаты
  let best = -1;
  let bestDist = Infinity;
  all.forEach((l, i) => {
    if (!l.includes(first)) return;
    const d = Math.abs(i + 1 - line);
    if (d < bestDist) {
      bestDist = d;
      best = i + 1;
    }
  });
  if (best < 0) return { ok: false, line, reason: 'фрагмент не найден' };
  return { ok: true, line: best };
}
