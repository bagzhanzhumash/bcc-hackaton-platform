import type { CSSProperties, ReactNode } from 'react';
import { CircleCheckBig, OctagonX, Radar, TriangleAlert } from 'lucide-react';
import { SEVERITY_ORDER, VERDICT_LABEL, type CheckRun, type RunVerdict, type Severity } from '@preflight/shared';
import { cn } from '../utils/cn';
import { SEVERITY_PLURAL } from './SeverityBadge';

/** Пояснение к вердикту по умолчанию. */
export const VERDICT_TEXT: Record<RunVerdict, string> = {
  blocked: 'Есть критичные находки. Публикация невозможна, пока они не исправлены.',
  ready_with_warnings: 'Критичных находок нет. Есть замечания — их стоит исправить в ближайших версиях.',
  ready: 'Автопроверка не нашла проблем. Окончательное решение принимает проверяющий банка.',
};

const PENDING_TITLE = 'Автопроверка идёт';
const PENDING_TEXT = 'Сервисы ИБ и QA проверяют мини-приложение. Вердикт появится по завершении.';

type Mode = RunVerdict | 'pending';

const MODE: Record<Mode, { icon: (s: number) => ReactNode; lamp: string; strip: string; soft: string; ink: string }> = {
  blocked: { icon: (s) => <OctagonX size={s} />, lamp: 'bg-critical text-white', strip: 'bg-critical', soft: 'bg-critical-soft', ink: 'text-critical-ink' },
  ready_with_warnings: { icon: (s) => <TriangleAlert size={s} />, lamp: 'bg-medium text-ink', strip: 'bg-medium', soft: 'bg-medium-soft', ink: 'text-medium-ink' },
  ready: { icon: (s) => <CircleCheckBig size={s} />, lamp: 'bg-ok text-white', strip: 'bg-ok', soft: 'bg-ok-soft', ink: 'text-ok-ink' },
  pending: { icon: (s) => <Radar size={s} />, lamp: 'bg-cobalt text-white', strip: 'bg-cobalt', soft: 'bg-cobalt-soft', ink: 'text-cobalt-ink' },
};

/** Цвет «горящей» ячейки табло и её свечение. */
const LIT: Record<Severity | 'passed', { cell: string; glow: string }> = {
  critical: { cell: 'bg-critical text-white', glow: 'rgb(200 16 46 / 0.65)' },
  high: { cell: 'bg-high text-white', glow: 'rgb(200 65 12 / 0.6)' },
  medium: { cell: 'bg-medium text-board', glow: 'rgb(214 152 0 / 0.55)' },
  low: { cell: 'bg-low text-white', glow: 'rgb(90 107 126 / 0.5)' },
  passed: { cell: 'bg-ok text-white', glow: 'rgb(18 128 92 / 0.55)' },
};

export interface VerdictHeroProps {
  /** Вердикт платформы. Без него — состояние «Автопроверка идёт». */
  verdict?: RunVerdict;
  /** Счётчики из CheckRun.counts — рисуются табло из пяти ячеек. */
  counts?: CheckRun['counts'];
  /** Строка над заголовком: «Прогон №3, версия 1.0.3». */
  eyebrow?: ReactNode;
  /** Свой поясняющий текст вместо стандартного. */
  text?: ReactNode;
  /** Правый слот (кнопки). На тёмном фоне используйте Button variant="primary" или "secondary". */
  actions?: ReactNode;
  /** Компактный светлый вариант без табло — для шапок карточек. */
  compact?: boolean;
  className?: string;
}

/**
 * Вердикт автопроверки — «табло» на тёмном корпусе: лампа вердикта, заголовок VERDICT_LABEL
 * и ряд ячеек по серьёзности. Ненулевые ячейки загораются по очереди (один раз; уважает reduced-motion).
 * data-pw="verdict-banner".
 */
export function VerdictHero({ verdict, counts, eyebrow, text, actions, compact, className }: VerdictHeroProps) {
  const mode: Mode = verdict ?? 'pending';
  const m = MODE[mode];
  const title = verdict ? VERDICT_LABEL[verdict] : PENDING_TITLE;
  const body = text ?? (verdict ? VERDICT_TEXT[verdict] : PENDING_TEXT);

  if (compact) {
    return (
      <section className={cn('flex items-center gap-3 rounded-lg border border-line bg-surface p-3 pr-4', className)} data-pw="verdict-banner" data-verdict={mode}>
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-md', m.lamp, mode === 'pending' && 'animate-beat')}>{m.icon(20)}</span>
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-sm text-ink-3">{eyebrow}</p>}
          <h2 className={cn('text-lg font-semibold leading-6', m.ink)}>{title}</h2>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </section>
    );
  }

  const cells: { key: Severity | 'passed'; label: string; value: number; of?: number }[] = counts
    ? [
        ...SEVERITY_ORDER.map((s) => ({ key: s, label: SEVERITY_PLURAL[s], value: counts[s] })),
        { key: 'passed' as const, label: 'Проверок пройдено', value: counts.passed, of: counts.total },
      ]
    : [];

  return (
    <section
      className={cn('relative overflow-hidden rounded-xl bg-board text-board-ink shadow-raised', className)}
      data-pw="verdict-banner"
      data-verdict={mode}
      aria-live="polite"
    >
      {/* Полоса цвета вердикта по верхнему краю корпуса */}
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-1', m.strip)} />
      {/* Тонкая сетка «приборной панели» */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{ backgroundImage: 'linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)', backgroundSize: '24px 24px' }}
      />

      <div className="relative flex flex-col gap-4 px-5 pb-5 pt-6 md:flex-row md:items-start md:gap-5 md:px-7">
        <div className="flex min-w-0 flex-1 items-start gap-4 md:gap-5">
          <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-lg shadow-[0_0_32px_-6px_currentColor] md:h-14 md:w-14', m.lamp, mode === 'pending' && 'animate-beat')}>
            {m.icon(28)}
          </span>
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="text-sm font-medium text-board-mute">{eyebrow}</p>}
            <h2 className="mt-0.5 text-2xl font-bold tracking-[-0.02em] text-white md:text-3xl">{title}</h2>
            <p className="mt-1.5 max-w-[68ch] text-md text-board-ink/80">{body}</p>
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 md:self-center">{actions}</div>}
      </div>

      {cells.length > 0 && (
        <div className="relative flex flex-wrap gap-px border-t border-white/10 bg-white/10">
          {cells.map((c, i) => {
            const lit = c.value > 0;
            const tone = LIT[c.key];
            return (
              <div
                key={c.key}
                className={cn(
                  'relative flex min-h-[92px] flex-[1_1_108px] flex-col justify-between gap-2 px-4 py-4 transition-colors xl:px-5',
                  lit ? cn(tone.cell, 'animate-lamp-on') : 'bg-board-2 text-board-mute',
                )}
                style={lit ? ({ animationDelay: `${120 + i * 90}ms`, boxShadow: `inset 0 0 28px -6px ${tone.glow}` } as CSSProperties) : undefined}
                aria-label={`${c.label}: ${c.value}${c.of !== undefined ? ` из ${c.of}` : ''}`}
                role="group"
              >
                <span className="tabular whitespace-nowrap text-[34px] font-bold leading-none tracking-[-0.03em]">
                  {c.value}
                  {c.of !== undefined && <span className="ml-1 whitespace-nowrap text-lg font-semibold opacity-75">/ {c.of}</span>}
                </span>
                <span className={cn('text-sm font-semibold', lit ? 'opacity-95' : 'opacity-80')}>{c.label}</span>
                {/* Индикатор «лампы» в углу ячейки */}
                <span aria-hidden className={cn('absolute right-4 top-4 h-2 w-2 rounded-full', lit ? 'bg-white shadow-[0_0_8px_2px_rgb(255_255_255/0.6)]' : 'bg-white/15')} />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
