import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { cn } from '../utils/cn';

export interface Crumb {
  title: string;
  /** Путь внутри приложения. Последняя крошка — текущая страница, link можно не указывать. */
  link?: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumbs?: Crumb[];
  /** Правый слот: кнопки действий. */
  actions?: ReactNode;
  /** Рядом с заголовком (например, <StatusBadge size="md" />). */
  titleAddon?: ReactNode;
  /** Строка метаданных под подзаголовком (версия, даты, источник). */
  meta?: ReactNode;
  className?: string;
}

/** Заголовок страницы: хлебные крошки, H1, подзаголовок, мета и правый слот действий. */
export function PageHeader({ title, subtitle, breadcrumbs, actions, titleAddon, meta, className }: PageHeaderProps) {
  return (
    <header className={cn('mb-7 flex flex-wrap items-end gap-x-6 gap-y-4', className)}>
      <div className="min-w-0 flex-1">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Навигация по разделам" className="mb-2.5">
            <ol className="flex flex-wrap items-center gap-1 text-sm text-ink-3">
              {breadcrumbs.map((b, i) => {
                const last = i === breadcrumbs.length - 1;
                return (
                  <Fragment key={`${b.title}-${i}`}>
                    <li>
                      {b.link && !last ? (
                        <Link to={b.link} className="rounded-xs font-medium text-ink-2 hover:text-cobalt hover:underline hover:underline-offset-4">{b.title}</Link>
                      ) : (
                        <span aria-current={last ? 'page' : undefined} className={last ? 'text-ink-3' : undefined}>{b.title}</span>
                      )}
                    </li>
                    {!last && <li aria-hidden><ChevronRight size={14} className="text-ink-3/70" /></li>}
                  </Fragment>
                );
              })}
            </ol>
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-4xl font-bold tracking-[-0.025em]">{title}</h1>
          {titleAddon}
        </div>
        {subtitle && <p className="mt-2 max-w-[72ch] text-md text-ink-2">{subtitle}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink-3">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
