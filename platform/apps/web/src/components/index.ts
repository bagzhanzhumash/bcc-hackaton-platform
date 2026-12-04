/**
 * Общие компоненты BCC Preflight (портал партнёра и консоль проверяющего).
 * Витрина: /dev/components. Руководство по bcc-design: docs/research/bcc-design-usage.md
 */
import './components.css';

export { StatusTag, SeverityTag, STATUS_COLOR, SEVERITY_COLOR } from './StatusTag';
export type { StatusTagProps, SeverityTagProps } from './StatusTag';
export { VerdictBanner } from './VerdictBanner';
export type { VerdictBannerProps } from './VerdictBanner';
export { ServiceProgressCard } from './ServiceProgressCard';
export type { ServiceProgressCardProps } from './ServiceProgressCard';
export { RunLiveView } from './RunLiveView';
export type { RunLiveViewProps } from './RunLiveView';
export { FindingCard } from './FindingCard';
export type { FindingCardProps, FindingAudience } from './FindingCard';
export { EvidenceViewer } from './EvidenceViewer';
export type { EvidenceViewerProps } from './EvidenceViewer';
export { FindingsBySeverity } from './FindingsBySeverity';
export type { FindingsBySeverityProps } from './FindingsBySeverity';
export { CodeBlock } from './CodeBlock';
export type { CodeBlockProps } from './CodeBlock';
export { PageHeader, EmptyState } from './PageHeader';
export type { PageHeaderProps, EmptyStateProps, Crumb } from './PageHeader';
export { formatDate, formatTime, formatDuration, plural, PLATFORM_LABEL } from './format';
export * from './icons';
