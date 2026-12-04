import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Breadcrumbs, WidgetEmpty } from 'bcc-design';

export interface Crumb {
  title: string;
  /** Путь внутри приложения (react-router). Последняя крошка — текущая страница, link можно не указывать. */
  link?: string;
}

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  breadcrumbs?: Crumb[];
  /** Правый слот: кнопки действий, статус. */
  actions?: ReactNode;
  /** Слот рядом с заголовком (например, <StatusTag size="md" />). */
  titleAddon?: ReactNode;
  className?: string;
}

/** Заголовок страницы: хлебные крошки, H1, подзаголовок и правый слот действий. */
export function PageHeader({ title, subtitle, breadcrumbs, actions, titleAddon, className }: PageHeaderProps) {
  const navigate = useNavigate();
  return (
    <header className={`pf-page-header ${className ?? ''}`}>
      <div className="pf-page-header__main">
        {breadcrumbs && breadcrumbs.length > 0 && (
          // Не передавайте className в Breadcrumbs: restProps перетирает родной класс компонента.
          <div className="pf-page-header__crumbs">
            <Breadcrumbs
              size="sm"
              breadcrumbs={breadcrumbs.map((b, i) => ({ id: i, title: b.title, link: b.link ?? '' }))}
              // Тип onClick пересекается с нативным onClick списка — сужаем через 'link' in b.
              onClick={(b) => { if ('link' in b && b.link) navigate(b.link); }}
            />
          </div>
        )}
        <div className="pf-row" style={{ gap: 12 }}>
          <h1 className="pf-page-header__title">{title}</h1>
          {titleAddon}
        </div>
        {subtitle && <p className="pf-page-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="pf-page-header__actions">{actions}</div>}
    </header>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  /** Картинка: 'no-data' (пусто), 'nothing-found' (фильтр ничего не нашёл), 'error' (ошибка загрузки). */
  type?: 'no-data' | 'nothing-found' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  size?: 's' | 'm' | 'l';
  className?: string;
}

/** Пустое состояние на базе WidgetEmpty (с картинкой BCC). */
export function EmptyState({ title, description, type = 'no-data', actionLabel, onAction, size = 'm', className }: EmptyStateProps) {
  return (
    <div className={`pf-empty ${className ?? ''}`}>
      <WidgetEmpty
        type={type}
        size={size}
        title={title}
        // Пробел скрывает предустановленное описание WidgetEmpty.
        description={description ?? ' '}
        showActionButton={Boolean(actionLabel && onAction)}
        actionButtonLabel={actionLabel}
        actionButtonHandler={onAction}
        autoCenter
      />
    </div>
  );
}
