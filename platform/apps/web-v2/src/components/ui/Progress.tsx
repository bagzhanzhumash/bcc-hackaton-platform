import { cn } from '../../utils/cn';

export type ProgressTone = 'cobalt' | 'ok' | 'critical' | 'high' | 'board';

const TONE: Record<ProgressTone, string> = {
  cobalt: 'bg-cobalt',
  ok: 'bg-ok',
  critical: 'bg-critical',
  high: 'bg-high',
  board: 'bg-board',
};

/** Полоса прогресса (0–100). indeterminate — бегущая полоса для «в очереди». */
export function Progress({ value, tone = 'cobalt', indeterminate, className, label }: { value: number; tone?: ProgressTone; indeterminate?: boolean; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(pct)}
      className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]', className)}
    >
      {indeterminate ? (
        <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-ink-3/50 to-transparent" />
      ) : (
        <div className={cn('h-full origin-left rounded-full transition-transform duration-500 ease-out', TONE[tone])} style={{ transform: `scaleX(${pct / 100})` }} />
      )}
    </div>
  );
}
