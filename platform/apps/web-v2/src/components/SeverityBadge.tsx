import type { ReactNode } from 'react';
import { CircleAlert, Info, OctagonX, TriangleAlert } from 'lucide-react';
import { SEVERITY_LABEL, type Severity } from '@preflight/shared';
import { cn } from '../utils/cn';
import { Tag } from './ui/Tag';

/** Иконка серьёзности: критичная — восьмиугольник «стоп», высокая — треугольник, средняя — круг, низкая — «i». */
export const SEVERITY_ICON: Record<Severity, (size: number, className?: string) => ReactNode> = {
  critical: (s, c) => <OctagonX size={s} className={c} />,
  high: (s, c) => <TriangleAlert size={s} className={c} />,
  medium: (s, c) => <CircleAlert size={s} className={c} />,
  low: (s, c) => <Info size={s} className={c} />,
};

/** Множественное число для заголовков групп и счётчиков. */
export const SEVERITY_PLURAL: Record<Severity, string> = { critical: 'Критичные', high: 'Высокие', medium: 'Средние', low: 'Низкие' };

/** Что означает уровень для решения — подсказка рядом с группой. */
export const SEVERITY_HINT: Record<Severity, string> = {
  critical: 'Блокируют публикацию',
  high: 'Одобрение только с принятием риска',
  medium: 'Исправить в следующей версии',
  low: 'Рекомендации',
};

export interface SeverityBadgeProps {
  severity: Severity;
  size?: 'xs' | 'sm' | 'md';
  /** Число рядом с подписью (в отдельной ячейке). */
  count?: number;
  /** Множественное число подписи: «Критичные». */
  pluralLabel?: boolean;
  className?: string;
}

/**
 * Серьёзность находки: цвет + иконка + подпись. Критичная — сплошная красная, остальные — тонированные.
 * data-pw="severity-<severity>".
 */
export function SeverityBadge({ severity, size = 'sm', count, pluralLabel, className }: SeverityBadgeProps) {
  return (
    <Tag
      tone={severity}
      variant={severity === 'critical' ? 'solid' : 'soft'}
      size={size}
      icon={SEVERITY_ICON[severity](size === 'md' ? 15 : 13)}
      className={cn(count !== undefined && 'pr-1', className)}
      data-pw={`severity-${severity}`}
    >
      {pluralLabel ? SEVERITY_PLURAL[severity] : SEVERITY_LABEL[severity]}
      {count !== undefined && (
        <span className={cn('tabular ml-0.5 rounded-xs px-1.5 py-0.5 text-2xs font-bold', severity === 'critical' ? 'bg-white/20' : 'bg-ink/10')}>{count}</span>
      )}
    </Tag>
  );
}
