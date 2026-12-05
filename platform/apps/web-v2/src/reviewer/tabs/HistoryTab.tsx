import { VERDICT_LABEL, type CheckRun, type SubmissionDetail } from '@preflight/shared';
import { CountsInline, StatusBadge, Tag, cn, formatDate, formatDuration} from '../../components';
import { DecisionSummary } from '../DecisionPanel';
import { VerdictMini } from '../ui';

const ACTOR_LABEL = { partner: 'Партнёр', reviewer: 'Проверяющий', system: 'Платформа' } as const;
const ACTOR_DOT = { partner: 'bg-beacon', reviewer: 'bg-cobalt', system: 'bg-ink-3' } as const;

export function HistoryTab({ detail, run }: { detail: SubmissionDetail; run?: CheckRun }) {
  const { submission, runs } = detail;
  const versions = new Map(submission.versions.map((v) => [v.runId, v]));
  const sortedRuns = [...runs].sort((a, b) => b.number - a.number);
  // reverse: события с одинаковым временем (черновик и подача) — от нового к старому
  const events = [...submission.history].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" data-pw="tab-history">
      <div className="flex min-w-0 flex-col gap-5">
        <section className="panel overflow-hidden">
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
            <h3 className="text-lg font-semibold">Прогоны · {runs.length}</h3>
            <span className="text-sm text-ink-3">Каждая подача версии — новый прогон автопроверки</span>
          </header>
          <ol>
            {sortedRuns.map((r) => {
              const v = versions.get(r.id);
              const dur = r.finishedAt ? Date.parse(r.finishedAt) - Date.parse(r.startedAt) : undefined;
              const current = r.id === run?.id;
              return (
                <li key={r.id} className={cn('flex gap-4 border-b border-line px-5 py-3.5 last:border-0', current && 'bg-cobalt-soft/40')}>
                  <span className={cn('tabular grid h-10 w-10 shrink-0 place-items-center rounded-md text-sm font-bold', current ? 'bg-board text-white' : 'bg-sunken text-ink-2 ring-1 ring-inset ring-line')}>
                    №{r.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-md font-semibold">Версия {r.version}</span>
                      {current && <Tag size="xs" tone="cobalt">Текущий</Tag>}
                    </div>
                    <p className="mt-0.5 text-sm text-ink-3">{formatDate(r.startedAt)}{dur !== undefined ? ` · ${formatDuration(dur)}` : ''}</p>
                    {v?.changelog && <p className="mt-1.5 max-w-[68ch] text-sm text-ink-2">{v.changelog}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span title={r.verdict ? VERDICT_LABEL[r.verdict] : undefined}><VerdictMini verdict={r.verdict} running={r.state === 'running'} /></span>
                    <CountsInline counts={r.counts} />
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {submission.decision && (
          <section className="panel overflow-hidden">
            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
              <h3 className="text-lg font-semibold">Последнее решение</h3>
              {submission.decision.runId !== run?.id && <span className="text-sm text-ink-3">по прошлому прогону</span>}
            </header>
            <div className="p-5">
              <DecisionSummary decision={submission.decision} run={submission.decision.runId === run?.id ? run : undefined} />
            </div>
          </section>
        )}
      </div>

      <section className="panel h-fit overflow-hidden">
        <header className="border-b border-line px-5 py-3">
          <h3 className="text-lg font-semibold">События статуса</h3>
        </header>
        <ol className="relative px-5 py-4">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="relative flex gap-3 pb-5 last:pb-0">
              {i < events.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-line" />}
              <span aria-hidden className={cn('relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ring-[3px] ring-surface', ACTOR_DOT[e.actor])} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={e.status} size="xs" />
                  <span className="text-sm font-medium text-ink-2">{ACTOR_LABEL[e.actor]}</span>
                </div>
                {e.note && <p className="mt-1 text-sm text-ink">{e.note}</p>}
                <p className="mt-0.5 text-xs text-ink-3">{formatDate(e.at)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
