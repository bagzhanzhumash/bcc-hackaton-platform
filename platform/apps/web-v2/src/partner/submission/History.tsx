import { History as HistoryIcon, ListChecks } from 'lucide-react';
import type { StatusEvent, SubmissionDetail } from '@preflight/shared';
import { Panel, StatusBadge, Tag, cn, formatDate, formatDuration } from '../../components';
import { ACTOR_LABEL } from '../labels';
import { RunSummary } from '../ui';

type RunRow = SubmissionDetail['runs'][number];

export function RunsHistory({ runs, currentRunId }: { runs: RunRow[]; currentRunId?: string }) {
  const sorted = [...runs].sort((a, b) => b.number - a.number);
  return (
    <Panel title="История прогонов" icon={<ListChecks size={18} />} data-pw="runs-history">
      {sorted.length === 0 ? (
        <p className="text-sm text-ink-3">Прогонов пока не было.</p>
      ) : (
        <ol className="-mx-1 space-y-1">
          {sorted.map((r) => (
            <li key={r.id} className={cn('space-y-2 rounded-md px-3 py-3', r.id === currentRunId ? 'bg-cobalt-soft/50' : 'hover:bg-sunken')}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">Прогон №{r.number}</span>
                <span className="font-mono text-xs text-ink-3">v{r.version}</span>
                {r.id === currentRunId && <Tag tone="cobalt" size="xs">Текущий</Tag>}
              </div>
              <RunSummary verdict={r.verdict} counts={r.counts} running={r.state === 'running'} />
              <p className="text-xs text-ink-3">
                {formatDate(r.startedAt)}
                {r.finishedAt ? `, заняло ${formatDuration(Date.parse(r.finishedAt) - Date.parse(r.startedAt))}` : ''}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export function StatusHistory({ history }: { history: StatusEvent[] }) {
  // reverse: события с одинаковым временем (черновик и подача) — от нового к старому
  const sorted = [...history].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <Panel title="История заявки" icon={<HistoryIcon size={18} />} data-pw="status-history">
      <ol className="relative">
        <span aria-hidden className="absolute bottom-3 left-[5px] top-3 w-px bg-line" />
        {sorted.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative flex gap-3.5 pb-4 last:pb-0">
            <span aria-hidden className={cn('relative z-[1] mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full ring-[3px] ring-surface', i === 0 ? 'bg-cobalt' : 'bg-line-strong')} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={e.status} size="xs" />
                <span className="text-xs text-ink-3">{ACTOR_LABEL[e.actor]}, {formatDate(e.at)}</span>
              </div>
              {e.note && <p className="mt-1 text-sm text-ink-2">{e.note}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
