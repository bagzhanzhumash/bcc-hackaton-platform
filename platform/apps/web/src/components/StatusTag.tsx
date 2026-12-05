import { Tag } from 'bcc-design';
import type { TagProps } from 'bcc-design';
import { SEVERITY_LABEL, STATUS_LABEL, type Severity, type SubmissionStatus } from '@preflight/shared';

type TagColor = NonNullable<TagProps['color']>;
type TagType = NonNullable<TagProps['type']>;

/** Цвет статуса заявки. Экспортируется, если нужно раскрасить что-то кроме тега. */
export const STATUS_COLOR: Record<SubmissionStatus, { color: TagColor; type: TagType }> = {
  draft: { color: 'neutral', type: 'secondary' },
  auto_check: { color: 'info', type: 'secondary' },
  in_review: { color: 'warning', type: 'secondary' },
  changes_requested: { color: 'error', type: 'secondary' },
  approved: { color: 'success', type: 'secondary' },
  rejected: { color: 'error', type: 'primary' },
  published: { color: 'success', type: 'primary' },
};

export interface StatusTagProps {
  status: SubmissionStatus;
  /** 'sm' (по умолчанию, для таблиц) или 'md' (для заголовков страниц). */
  size?: 'sm' | 'md';
  className?: string;
}

/** Статус заявки цветным тегом с подписью из STATUS_LABEL. */
export function StatusTag({ status, size = 'sm', className }: StatusTagProps) {
  const c = STATUS_COLOR[status];
  return (
    <Tag color={c.color} type={c.type} size={size} className={className} data-pw={`status-${status}`}>
      {STATUS_LABEL[status]}
    </Tag>
  );
}

export const SEVERITY_COLOR: Record<Severity, { color: TagColor; type: TagType }> = {
  critical: { color: 'error', type: 'primary' },
  high: { color: 'error', type: 'secondary' },
  medium: { color: 'warning', type: 'secondary' },
  low: { color: 'neutral', type: 'secondary' },
};

export interface SeverityTagProps {
  severity: Severity;
  size?: 'sm' | 'md';
  /** Показывать число рядом с подписью: «Критичная · 3». */
  count?: number;
  className?: string;
}

/** Серьёзность находки. Критичная — ярко-красная заливка, высокая — красная светлая, средняя — жёлтая, низкая — серая. */
export function SeverityTag({ severity, size = 'sm', count, className }: SeverityTagProps) {
  const c = SEVERITY_COLOR[severity];
  return (
    <Tag color={c.color} type={c.type} size={size} className={className} data-pw={`severity-${severity}`}>
      {SEVERITY_LABEL[severity]}
      {count !== undefined ? ` · ${count}` : ''}
    </Tag>
  );
}
