/**
 * Общие компоненты BCC Preflight v2 (портал партнёра и консоль проверяющего).
 * Витрина: /dev/components. Дизайн-система «Табло»: docs/design-v2.md.
 */
export * from './ui';

export { StatusBadge, STATUS_TONE } from './StatusBadge';
export type { StatusBadgeProps } from './StatusBadge';
export { SeverityBadge, SEVERITY_ICON, SEVERITY_PLURAL, SEVERITY_HINT } from './SeverityBadge';
export type { SeverityBadgeProps } from './SeverityBadge';
export { CountsInline } from './CountsInline';
export type { CountsInlineProps } from './CountsInline';
export { VerdictHero, VERDICT_TEXT } from './VerdictHero';
export type { VerdictHeroProps } from './VerdictHero';
export { ServiceProgress, SERVICE_ICON, SERVICE_SHORT, SERVICE_SUB } from './ServiceProgress';
export type { ServiceProgressProps } from './ServiceProgress';
export { LiveRun } from './LiveRun';
export type { LiveRunProps } from './LiveRun';
export { FindingCard } from './FindingCard';
export type { FindingCardProps, FindingAudience } from './FindingCard';
export { EvidenceViewer } from './EvidenceViewer';
export type { EvidenceViewerProps } from './EvidenceViewer';
export { FindingsBySeverity } from './FindingsBySeverity';
export type { FindingsBySeverityProps } from './FindingsBySeverity';
export { CodeBlock } from './CodeBlock';
export type { CodeBlockProps } from './CodeBlock';
export { PageHeader } from './PageHeader';
export type { PageHeaderProps, Crumb } from './PageHeader';
export { EmptyState } from './EmptyState';
export type { EmptyStateProps } from './EmptyState';
export { DataList } from './DataList';
export type { DataListItem } from './DataList';

export { cn } from '../utils/cn';
export { formatDate, formatTime, formatRelative, formatDuration, plural, countLabel, isoDateInDays, PLATFORM_LABEL } from '../utils/format';
