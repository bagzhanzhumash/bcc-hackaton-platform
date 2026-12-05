import type { ReactNode } from 'react';
import { CircleCheckBig, ClipboardList, SearchX, ServerCrash } from 'lucide-react';
import { cn } from '../utils/cn';
import { Button } from './ui/Button';

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  /** no-data — пусто, nothing-found — фильтр ничего не нашёл, error — ошибка загрузки, ok — «проблем нет». */
  type?: 'no-data' | 'nothing-found' | 'error' | 'ok';
  actionLabel?: string;
  onAction?: () => void;
  /** Произвольный слот действий вместо actionLabel/onAction. */
  action?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  'data-pw'?: string;
}

const ICON = {
  'no-data': { icon: ClipboardList, box: 'bg-cobalt-soft text-cobalt' },
  'nothing-found': { icon: SearchX, box: 'bg-ink/[0.06] text-ink-2' },
  error: { icon: ServerCrash, box: 'bg-critical-soft text-critical' },
  ok: { icon: CircleCheckBig, box: 'bg-ok-soft text-ok' },
} as const;

/** Пустое состояние: знак-плашка, заголовок, пояснение и действие. Пустой экран — приглашение действовать. */
export function EmptyState({ title, description, type = 'no-data', actionLabel, onAction, action, size = 'md', className, ...rest }: EmptyStateProps) {
  const { icon: Icon, box } = ICON[type];
  const pad = size === 'sm' ? 'py-8' : size === 'lg' ? 'py-20' : 'py-14';
  return (
    <div className={cn('flex flex-col items-center px-6 text-center', pad, className)} data-pw={rest['data-pw']}>
      <span className={cn('relative grid place-items-center rounded-xl', box, size === 'sm' ? 'h-12 w-12' : 'h-16 w-16')}>
        <Icon size={size === 'sm' ? 22 : 30} strokeWidth={1.75} />
      </span>
      <h3 className={cn('mt-4 font-semibold', size === 'sm' ? 'text-md' : 'text-xl')}>{title}</h3>
      {description && <p className="mt-1.5 max-w-[52ch] text-base text-ink-3">{description}</p>}
      {(action || (actionLabel && onAction)) && (
        <div className="mt-5">{action ?? <Button variant="primary" onClick={onAction}>{actionLabel}</Button>}</div>
      )}
    </div>
  );
}
