import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  /** Правый слот шапки. */
  actions?: ReactNode;
  /** Иконка слева от заголовка. */
  icon?: ReactNode;
  /** Без внутренних отступов у тела (для таблиц и списков на всю ширину). */
  flush?: boolean;
  as?: 'section' | 'div' | 'article' | 'aside';
  'data-pw'?: string;
}

/** Панель-поверхность с необязательной шапкой (заголовок, описание, действия). */
export function Panel({ title, description, actions, icon, flush, as: As = 'section', className, children, ...props }: PanelProps) {
  const hasHead = title || description || actions;
  return (
    <As className={cn('panel', className)} {...props}>
      {hasHead && (
        <header className={cn('flex items-start gap-3 px-5 pt-4', flush ? 'pb-3' : 'pb-0')}>
          {icon && <span className="mt-0.5 text-ink-2">{icon}</span>}
          <div className="min-w-0 flex-1">
            {title && <h3 className="text-lg font-semibold leading-6">{title}</h3>}
            {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn(!flush && 'p-5', !flush && hasHead && 'pt-3')}>{children}</div>
    </As>
  );
}
