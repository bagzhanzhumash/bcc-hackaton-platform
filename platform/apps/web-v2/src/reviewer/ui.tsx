import { useEffect, useState, type ReactNode } from 'react';
import { CircleCheckBig, CloudOff, Loader, OctagonX, TriangleAlert } from 'lucide-react';
import { SEVERITY_LABEL, VERDICT_LABEL, type RunVerdict, type Severity, type SourceType } from '@preflight/shared';
import { Tag, Tooltip, cn } from '../components';
import { isOffline, subscribeOffline } from './data';

export function useOffline() {
  const [v, setV] = useState(isOffline());
  useEffect(() => subscribeOffline(setV), []);
  return v;
}

/** Плашка «Демо-данные»: API ни разу не ответил, показаны резервные данные. */
export function OfflineBadge() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <Tooltip content="Сервер API (порт 8787) не отвечает. Показаны резервные демо-данные, решения сохраняются только в этой вкладке.">
      <span data-pw="offline-badge" tabIndex={0} className="rounded-sm">
        <Tag tone="medium" variant="outline" size="md" icon={<CloudOff size={14} />}>Демо-данные · API недоступен</Tag>
      </span>
    </Tooltip>
  );
}

export const SOURCE_LABEL: Record<SourceType, string> = { h5: 'H5', mpaas: 'mPaaS' };

export function SourceTag({ source }: { source: SourceType }) {
  return <Tag size="xs" tone="neutral" variant="outline" className="font-mono">{SOURCE_LABEL[source]}</Tag>;
}

const VERDICT_SHORT: Record<RunVerdict, string> = {
  blocked: 'Не готово',
  ready_with_warnings: 'С замечаниями',
  ready: 'Готово',
};

const VERDICT_MINI: Record<RunVerdict, { icon: ReactNode; cls: string }> = {
  blocked: { icon: <OctagonX size={15} />, cls: 'text-critical-ink' },
  ready_with_warnings: { icon: <TriangleAlert size={15} />, cls: 'text-medium-ink' },
  ready: { icon: <CircleCheckBig size={15} />, cls: 'text-ok-ink' },
};

/** Короткий вердикт платформы для таблиц: иконка + подпись (не только цвет). */
export function VerdictMini({ verdict, running }: { verdict?: RunVerdict; running?: boolean }) {
  if (running || !verdict) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-cobalt-ink">
        {running ? <><Loader size={15} className="animate-spin [animation-duration:2.4s]" /> Идёт проверка</> : <span className="text-ink-3">—</span>}
      </span>
    );
  }
  const m = VERDICT_MINI[verdict];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm font-semibold', m.cls)} title={VERDICT_LABEL[verdict]}>
      {m.icon}
      {VERDICT_SHORT[verdict]}
    </span>
  );
}

const DOT: Record<Severity, string> = {
  critical: 'bg-critical',
  high: 'bg-high',
  medium: 'bg-medium',
  low: 'bg-low',
};

/** Точка серьёзности для плотных списков (всегда рядом с текстом, у точки есть подпись для экранных дикторов). */
export function SevDot({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span
      role="img"
      aria-label={SEVERITY_LABEL[severity]}
      className={cn('inline-block h-2 w-2 shrink-0 rounded-full', severity === 'critical' && 'rounded-[2px]', DOT[severity], className)}
    />
  );
}

/** Короткий ярлык сервиса: ИБ / QA. */
export function ServiceTag({ service }: { service: 'security' | 'qa' }) {
  return <Tag size="xs" tone="board" variant="outline">{service === 'security' ? 'ИБ' : 'QA'}</Tag>;
}
