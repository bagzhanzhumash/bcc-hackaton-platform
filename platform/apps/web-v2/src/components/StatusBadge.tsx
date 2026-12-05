import type { ReactNode } from 'react';
import { Ban, BadgeCheck, CheckCheck, Hourglass, PencilLine, RotateCcw, ScanSearch } from 'lucide-react';
import { STATUS_LABEL, type SubmissionStatus } from '@preflight/shared';
import { Tag, type TagTone } from './ui/Tag';

/** Тон и иконка статуса заявки. Экспортируется, чтобы раскрашивать что-то кроме бейджа (полосы, точки). */
export const STATUS_TONE: Record<SubmissionStatus, { tone: TagTone; variant: 'soft' | 'solid'; icon: (size: number) => ReactNode }> = {
  draft: { tone: 'neutral', variant: 'soft', icon: (s) => <PencilLine size={s} /> },
  auto_check: { tone: 'cobalt', variant: 'soft', icon: (s) => <ScanSearch size={s} /> },
  in_review: { tone: 'medium', variant: 'soft', icon: (s) => <Hourglass size={s} /> },
  changes_requested: { tone: 'high', variant: 'soft', icon: (s) => <RotateCcw size={s} /> },
  approved: { tone: 'ok', variant: 'soft', icon: (s) => <CheckCheck size={s} /> },
  rejected: { tone: 'critical', variant: 'solid', icon: (s) => <Ban size={s} /> },
  published: { tone: 'ok', variant: 'solid', icon: (s) => <BadgeCheck size={s} /> },
};

export interface StatusBadgeProps {
  status: SubmissionStatus;
  /** sm — таблицы (по умолчанию), md — заголовки страниц. */
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

/**
 * Статус заявки: цвет + иконка + подпись STATUS_LABEL (не только цвет).
 * data-pw="status-<status>", текст — ровно подпись статуса (e2e: toHaveText('На ревью')).
 */
export function StatusBadge({ status, size = 'sm', className }: StatusBadgeProps) {
  const s = STATUS_TONE[status];
  return (
    <Tag tone={s.tone} variant={s.variant} size={size} icon={s.icon(size === 'md' ? 15 : 13)} className={className} data-pw={`status-${status}`}>
      {STATUS_LABEL[status]}
    </Tag>
  );
}
