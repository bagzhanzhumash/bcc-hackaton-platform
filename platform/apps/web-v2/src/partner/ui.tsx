import type { ReactNode } from 'react';
import { CalendarClock, Check, Copy, Loader2 } from 'lucide-react';
import { VERDICT_LABEL, type CheckRun, type RunVerdict } from '@preflight/shared';
import { Button, CountsInline, cn, formatDate, plural, toast } from '../components';

/** Знак мини-приложения: инициалы на плашке «борта». Цвет стабилен для одного названия. */
const MARK_TONES = ['bg-board text-board-ink', 'bg-cobalt text-white', 'bg-board-3 text-white', 'bg-ok text-white'];
export function AppMark({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  const tone = MARK_TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % MARK_TONES.length];
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0 place-items-center rounded-md font-bold tracking-[-0.02em]', tone)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {initials}
    </span>
  );
}

const VERDICT_DOT: Record<RunVerdict, string> = {
  blocked: 'bg-critical',
  ready_with_warnings: 'bg-medium',
  ready: 'bg-ok',
};

/** Вердикт прогона одной строкой + мини-табло К·В·С·Н — для таблиц и истории прогонов. */
export function RunSummary({ verdict, counts, running }: { verdict?: RunVerdict; counts?: CheckRun['counts']; running?: boolean }) {
  if (running) {
    return (
      <span className="inline-flex items-center gap-2 text-sm font-medium text-cobalt-ink">
        <Loader2 size={14} className="animate-spin" />
        Идёт автопроверка
      </span>
    );
  }
  if (!verdict && !counts) return <span className="text-sm text-ink-3">Нет данных</span>;
  return (
    <span className="flex flex-col gap-1.5">
      {verdict && (
        <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', VERDICT_DOT[verdict])} />
          {VERDICT_LABEL[verdict]}
        </span>
      )}
      {counts && <CountsInline counts={counts} />}
    </span>
  );
}

export function daysLeft(iso?: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

/** Срок с обратным отсчётом: «до 19 декабря 2026 г. · осталось 14 дней». Близкий срок подсвечен. */
export function Deadline({ iso, prefix, onDark }: { iso?: string; prefix: string; onDark?: boolean }) {
  const d = daysLeft(iso);
  if (d === null) return null;
  const tail = d < 0 ? 'срок прошёл' : d === 0 ? 'сегодня' : `осталось ${d} ${plural(d, ['день', 'дня', 'дней'])}`;
  const urgent = d <= 2;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-sm px-2.5 py-1 text-sm font-medium',
        onDark ? (urgent ? 'bg-critical text-white' : 'bg-white/10 text-board-ink') : urgent ? 'bg-critical-soft text-critical-ink' : 'bg-ink/[0.05] text-ink-2',
      )}
    >
      <CalendarClock size={15} />
      {prefix} {formatDate(iso, { time: false })}, {tail}
    </span>
  );
}

/** Значение моноширинным шрифтом с кнопкой «Скопировать». */
export function CopyValue({ value, label, pw }: { value: string; label: string; pw?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Скопировано', { description: label });
    } catch {
      toast.error('Не удалось скопировать', { description: 'Выделите текст и скопируйте вручную' });
    }
  };
  return (
    <div className="flex min-w-0 items-center gap-2 rounded border border-line bg-sunken py-1 pl-3 pr-1" data-pw={pw}>
      <code className="min-w-0 flex-1 truncate font-mono text-sm text-ink" title={value}>{value}</code>
      <Button variant="ghost" size="sm" onClick={copy} aria-label={`Скопировать: ${label}`} iconLeft={<Copy size={14} />}>
        Скопировать
      </Button>
    </div>
  );
}

/** Подсказка «что дальше» — пункты с галочкой (не нумерованы: это не последовательность). */
export function CheckList({ items, tone = 'ok' }: { items: ReactNode[]; tone?: 'ok' | 'cobalt' }) {
  return (
    <ul className="space-y-2">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5 text-base text-ink">
          <Check size={16} className={cn('mt-0.5 shrink-0', tone === 'ok' ? 'text-ok' : 'text-cobalt')} strokeWidth={2.5} />
          <span className="min-w-0">{t}</span>
        </li>
      ))}
    </ul>
  );
}
