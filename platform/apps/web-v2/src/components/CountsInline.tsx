import { SEVERITY_LABEL, SEVERITY_ORDER, type CheckRun, type Severity } from '@preflight/shared';
import { cn } from '../utils/cn';

const CELL: Record<Severity, string> = {
  critical: 'bg-critical text-white',
  high: 'bg-high text-white',
  medium: 'bg-medium text-ink',
  low: 'bg-low text-white',
};

export interface CountsInlineProps {
  counts?: CheckRun['counts'];
  /** Показывать «пройдено N/M». */
  showPassed?: boolean;
  className?: string;
}

/**
 * Мини-табло для строк таблиц: четыре ячейки К·В·С·Н, ненулевые «горят» цветом, нули приглушены.
 * У каждой ячейки есть доступная подпись («Критичных: 2»), смысл не передаётся только цветом.
 */
export function CountsInline({ counts, showPassed, className }: CountsInlineProps) {
  if (!counts) return <span className={cn('text-sm text-ink-3', className)}>—</span>;
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      {SEVERITY_ORDER.map((s) => {
        const n = counts[s];
        return (
          <span
            key={s}
            title={`${SEVERITY_LABEL[s]}: ${n}`}
            aria-label={`${SEVERITY_LABEL[s]}: ${n}`}
            className={cn('tabular grid h-6 min-w-[24px] place-items-center rounded-xs px-1 text-xs font-bold', n > 0 ? CELL[s] : 'bg-ink/[0.05] text-ink-3')}
          >
            {n}
          </span>
        );
      })}
      {showPassed && (
        <span className="tabular ml-1.5 text-sm text-ink-3">
          {counts.passed}/{counts.total}
        </span>
      )}
    </span>
  );
}
