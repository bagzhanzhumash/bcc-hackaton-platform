import { Tag } from 'bcc-design';
import type { StatusEvent, SubmissionDetail } from '@preflight/shared';
import { StatusTag, formatDate, formatDuration } from '../../components';
import { RunSummary } from '../RunSummary';
import { ACTOR_LABEL } from '../labels';

type RunRow = SubmissionDetail['runs'][number];

export function RunsHistory({ runs, currentRunId }: { runs: RunRow[]; currentRunId?: string }) {
  const sorted = [...runs].sort((a, b) => b.number - a.number);
  return (
    <section className="pf-panel pp-side-panel" data-pw="runs-history">
      <h3 className="pp-panel-title">История прогонов</h3>
      {sorted.length === 0 ? (
        <p className="pf-muted pp-small">Прогонов пока не было.</p>
      ) : (
        <ol className="pp-runs">
          {sorted.map((r) => (
            <li key={r.id} className="pp-runs__item">
              <div className="pp-runs__head">
                <span className="pp-runs__title">Прогон №{r.number} · версия {r.version}</span>
                {r.id === currentRunId && <Tag size="sm" color="info" type="tertiary">Текущий</Tag>}
              </div>
              <RunSummary verdict={r.verdict} counts={r.counts} running={r.state === 'running'} />
              <span className="pf-muted pp-small">
                {formatDate(r.startedAt)}
                {r.finishedAt ? ` · заняло ${formatDuration(Date.parse(r.finishedAt) - Date.parse(r.startedAt))}` : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function StatusHistory({ history }: { history: StatusEvent[] }) {
  // reverse: события с одинаковым временем (черновик и подача) — от нового к старому
  const sorted = [...history].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <section className="pf-panel pp-side-panel" data-pw="status-history">
      <h3 className="pp-panel-title">История заявки</h3>
      <ol className="pp-events">
        {sorted.map((e, i) => (
          <li key={`${e.at}-${i}`} className="pp-events__item">
            <span className="pp-events__dot" aria-hidden="true" />
            <div className="pp-events__body">
              <div className="pf-row">
                <StatusTag status={e.status} />
                <span className="pf-muted pp-small">{ACTOR_LABEL[e.actor]} · {formatDate(e.at)}</span>
              </div>
              {e.note && <p className="pp-events__note">{e.note}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
