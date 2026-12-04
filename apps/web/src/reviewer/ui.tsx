import { useEffect, useState } from 'react';
import { Tag, Tooltip } from 'bcc-design';
import { SEVERITY_LABEL, SEVERITY_ORDER, type CheckRun, type RunVerdict, type Severity, type SourceType } from '@preflight/shared';
import { IconAlert, IconBlock, IconCheckCircle, IconClock } from '../components';
import { isOffline, subscribeOffline } from './data';

export function useOffline() {
  const [v, setV] = useState(isOffline());
  useEffect(() => subscribeOffline(setV), []);
  return v;
}

/** Плашка «Демо-данные»: API недоступен, показаны резервные данные. */
export function OfflineBadge() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <Tooltip content="Сервер API (порт 8787) не отвечает. Показаны резервные демо-данные, решения сохраняются только в этой вкладке." position="bottom">
      <span data-pw="offline-badge">
        <Tag size="sm" color="warning" type="secondary">Демо-данные · API недоступен</Tag>
      </span>
    </Tooltip>
  );
}

export const SOURCE_LABEL: Record<SourceType, string> = { h5: 'H5', mpaas: 'mPaaS' };

export function SourceTag({ source }: { source: SourceType }) {
  return <Tag size="sm" color="neutral" type="secondary">{SOURCE_LABEL[source]}</Tag>;
}

const VERDICT_SHORT: Record<RunVerdict, string> = {
  blocked: 'Не готово',
  ready_with_warnings: 'С замечаниями',
  ready: 'Готово',
};

/** Короткий вердикт платформы для таблиц: иконка + подпись (не только цвет). */
export function VerdictMini({ verdict, running }: { verdict?: RunVerdict; running?: boolean }) {
  if (running || !verdict) {
    return (
      <span className="rv-verdict-mini rv-verdict-mini--pending">
        <IconClock size={16} /> {running ? 'Идёт проверка' : '—'}
      </span>
    );
  }
  const icon = verdict === 'blocked' ? <IconBlock size={16} /> : verdict === 'ready' ? <IconCheckCircle size={16} /> : <IconAlert size={16} />;
  return (
    <span className={`rv-verdict-mini rv-verdict-mini--${verdict}`}>
      {icon} {VERDICT_SHORT[verdict]}
    </span>
  );
}

/** Четыре счётчика находок; критичные ненулевые — красной заливкой. */
export function SeverityCounts({ counts, compact }: { counts?: CheckRun['counts'] | Record<Severity, number>; compact?: boolean }) {
  if (!counts) return <span className="pf-muted">—</span>;
  return (
    <span className={`rv-sevcounts ${compact ? 'rv-sevcounts--compact' : ''}`}>
      {SEVERITY_ORDER.map((s) => (
        <span
          key={s}
          className={`rv-sevcount rv-sevcount--${s} ${counts[s] ? '' : 'rv-sevcount--zero'}`}
          title={`${SEVERITY_LABEL[s]}: ${counts[s]}`}
          aria-label={`${SEVERITY_LABEL[s]}: ${counts[s]}`}
        >
          {counts[s]}
        </span>
      ))}
    </span>
  );
}
