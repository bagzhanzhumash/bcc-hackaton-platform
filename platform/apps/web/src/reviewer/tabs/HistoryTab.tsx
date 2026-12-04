import { Tag } from 'bcc-design';
import { VERDICT_LABEL, type CheckRun, type SubmissionDetail } from '@preflight/shared';
import { StatusTag, formatDate, formatDuration } from '../../components';
import { DecisionSummary } from '../DecisionPanel';
import { SeverityCounts, VerdictMini } from '../ui';

const ACTOR_LABEL = { partner: 'Партнёр', reviewer: 'Проверяющий', system: 'Платформа' } as const;

export function HistoryTab({ detail, run }: { detail: SubmissionDetail; run?: CheckRun }) {
  const { submission, runs } = detail;
  const versions = new Map(submission.versions.map((v) => [v.runId, v]));
  const sortedRuns = [...runs].sort((a, b) => b.number - a.number);
  // reverse: события с одинаковым временем (черновик и подача) — от нового к старому
  const events = [...submission.history].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <div className="rv-history" data-pw="tab-history">
      <div className="rv-tab-stack">
        <section className="pf-panel rv-runs">
          <header className="rv-section-head">
            <h3 className="rv-section-title">Прогоны · {runs.length}</h3>
            <span className="rv-section-sub">Каждая подача версии — новый прогон автопроверки</span>
          </header>
          <ul className="rv-runs__list">
            {sortedRuns.map((r) => {
              const v = versions.get(r.id);
              const dur = r.finishedAt ? Date.parse(r.finishedAt) - Date.parse(r.startedAt) : undefined;
              return (
                <li key={r.id} className={`rv-run ${r.id === run?.id ? 'rv-run--current' : ''}`}>
                  <div className="rv-run__num">№{r.number}</div>
                  <div className="rv-run__main">
                    <div className="rv-run__title">
                      Версия {r.version}
                      {r.id === run?.id && <Tag size="xs" color="info" type="secondary">Текущий</Tag>}
                    </div>
                    <div className="rv-run__meta">{formatDate(r.startedAt)}{dur !== undefined ? ` · ${formatDuration(dur)}` : ''}</div>
                    {v?.changelog && <div className="rv-run__changelog">{v.changelog}</div>}
                  </div>
                  <div className="rv-run__res">
                    <span title={r.verdict ? VERDICT_LABEL[r.verdict] : undefined}><VerdictMini verdict={r.verdict} running={r.state === 'running'} /></span>
                    <SeverityCounts counts={r.counts} compact />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {submission.decision && (
          <section className="pf-panel rv-hist-decision">
            <header className="rv-section-head">
              <h3 className="rv-section-title">Последнее решение</h3>
              {submission.decision.runId !== run?.id && <span className="rv-section-sub">по прошлому прогону</span>}
            </header>
            <DecisionSummary decision={submission.decision} run={submission.decision.runId === run?.id ? run : undefined} />
          </section>
        )}
      </div>

      <section className="pf-panel rv-events">
        <header className="rv-section-head">
          <h3 className="rv-section-title">События статуса</h3>
        </header>
        <ol className="rv-events__list">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="rv-event">
              <span className={`rv-event__dot rv-event__dot--${e.actor}`} />
              <div className="rv-event__body">
                <div className="rv-event__head">
                  <StatusTag status={e.status} />
                  <span className="rv-event__actor">{ACTOR_LABEL[e.actor]}</span>
                </div>
                {e.note && <div className="rv-event__note">{e.note}</div>}
                <div className="rv-event__time">{formatDate(e.at)}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
