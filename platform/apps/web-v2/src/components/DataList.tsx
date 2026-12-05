import type { ReactNode } from 'react';
import { cn } from '../utils/cn';

export interface DataListItem {
  label: ReactNode;
  value: ReactNode;
  /** Растянуть на всю ширину сетки. */
  wide?: boolean;
}

/** Список «подпись — значение» (паспорт заявки, сводка решения). columns — 1, 2 или 3. */
export function DataList({ items, columns = 2, className }: { items: DataListItem[]; columns?: 1 | 2 | 3; className?: string }) {
  const cols = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3' }[columns];
  return (
    <dl className={cn('grid grid-cols-1 gap-x-8 gap-y-4', cols, className)}>
      {items.map((it, i) => (
        <div key={i} className={cn('min-w-0', it.wide && 'sm:col-span-full')}>
          <dt className="text-sm text-ink-3">{it.label}</dt>
          <dd className="mt-0.5 break-words text-md text-ink">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
