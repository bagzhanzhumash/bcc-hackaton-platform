import { SEVERITY_ORDER, VERDICT_LABEL, type CheckRun, type RunVerdict } from '@preflight/shared';
import { SeverityTag, IconAlert, IconBlock, IconCheckCircle, IconClock } from '../components';

/** Компактный вердикт последнего прогона и ненулевые счётчики находок — для строк списка и истории прогонов. */
export function RunSummary({
  verdict,
  counts,
  running,
}: {
  verdict?: RunVerdict;
  counts?: CheckRun['counts'];
  running?: boolean;
}) {
  if (running || (!verdict && !counts)) {
    return (
      <span className="pp-verdict-inline pp-verdict-inline--pending">
        <IconClock size={16} />
        {running ? 'Идёт автопроверка' : 'Нет данных'}
      </span>
    );
  }
  const icon =
    verdict === 'blocked' ? <IconBlock size={16} /> :
    verdict === 'ready_with_warnings' ? <IconAlert size={16} /> :
    <IconCheckCircle size={16} />;
  const nonZero = counts ? SEVERITY_ORDER.filter((s) => counts[s] > 0) : [];
  return (
    <div className="pp-run-summary">
      {verdict && (
        <span className={`pp-verdict-inline pp-verdict-inline--${verdict}`}>
          {icon}
          {VERDICT_LABEL[verdict]}
        </span>
      )}
      {counts && (
        <span className="pp-run-summary__counts">
          {nonZero.length
            ? nonZero.map((s) => <SeverityTag key={s} severity={s} size="sm" count={counts[s]} />)
            : <span className="pf-muted">Находок нет</span>}
        </span>
      )}
    </div>
  );
}
