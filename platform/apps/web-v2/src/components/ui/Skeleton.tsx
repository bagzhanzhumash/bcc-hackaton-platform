import type { CSSProperties } from 'react';
import { cn } from '../../utils/cn';

/** Блок-заглушка с мерцанием. <Skeleton className="h-6 w-40" /> */
export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      aria-hidden
      style={style}
      className={cn(
        'relative max-w-full overflow-hidden rounded bg-ink/[0.06] before:absolute before:inset-0 before:-translate-x-full before:animate-shimmer before:bg-gradient-to-r before:from-transparent before:via-white/60 before:to-transparent',
        className,
      )}
    />
  );
}

/** Несколько строк текста-заглушки. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3.5', i === lines - 1 ? 'w-3/5' : 'w-full')} />
      ))}
    </div>
  );
}

/** Заглушка страницы: шапка + панели. Для состояний загрузки маршрутов. */
export function PageSkeleton({ panels = 2 }: { panels?: number }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Загрузка">
      <div className="space-y-3">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-4 w-96" />
      </div>
      {Array.from({ length: panels }, (_, i) => (
        <div key={i} className="panel space-y-4 p-5">
          <Skeleton className="h-5 w-56" />
          <SkeletonText lines={3} />
        </div>
      ))}
    </div>
  );
}
