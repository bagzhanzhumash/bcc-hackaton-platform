import { Check, RotateCcw, X } from 'lucide-react';
import type { StatusEvent, Submission, SubmissionStatus } from '@preflight/shared';
import { cn, formatDate } from '../../components';

export function lastEvent(history: StatusEvent[], ...statuses: SubmissionStatus[]): StatusEvent | undefined {
  return [...history].reverse().find((e) => statuses.includes(e.status));
}

type StationState = 'done' | 'current' | 'warning' | 'error' | 'todo';
interface Station { title: string; note?: string; state: StationState }

const short = (iso?: string) => (iso ? formatDate(iso, { short: true }) : undefined);

function stationsFor(submission: Submission): Station[] {
  const { status, history, createdAt, versions } = submission;
  const versionNote = versions.length > 1 ? `подача №${versions.length}` : undefined;
  const autoAt = lastEvent(history, 'auto_check')?.at;
  const reviewAt = lastEvent(history, 'in_review')?.at;
  const decisionAt = lastEvent(history, 'approved', 'changes_requested', 'rejected')?.at;
  const publishedAt = lastEvent(history, 'published')?.at;

  const s: Station[] = [
    { title: 'Черновик', note: short(createdAt), state: 'done' },
    { title: 'Автопроверка', note: [short(autoAt), versionNote].filter(Boolean).join(', ') || undefined, state: 'done' },
    { title: 'На ревью', note: short(reviewAt), state: 'done' },
    { title: 'Решение', state: 'todo' },
    { title: 'Опубликована', state: 'todo' },
  ];

  switch (status) {
    case 'draft':
      s[0].state = 'current';
      s[1] = { title: 'Автопроверка', state: 'todo' };
      s[2] = { title: 'На ревью', state: 'todo' };
      break;
    case 'auto_check':
      s[1] = { title: 'Автопроверка', note: versionNote ? `идёт сейчас, ${versionNote}` : 'идёт сейчас', state: 'current' };
      s[2] = { title: 'На ревью', state: 'todo' };
      break;
    case 'in_review':
      s[2] = { title: 'На ревью', note: 'изучает проверяющий', state: 'current' };
      break;
    case 'changes_requested':
      s[3] = { title: 'На доработке', note: short(decisionAt), state: 'warning' };
      break;
    case 'rejected':
      s[3] = { title: 'Отклонена', note: short(decisionAt), state: 'error' };
      s.pop(); // решение окончательное — шага «Опубликована» нет
      break;
    case 'approved':
      s[3] = { title: 'Одобрена', note: short(decisionAt), state: 'done' };
      s[4] = { title: 'Опубликована', note: 'ждёт вашей публикации', state: 'current' };
      break;
    case 'published':
      s[3] = { title: 'Одобрена', note: short(decisionAt), state: 'done' };
      s[4] = { title: 'Опубликована', note: short(publishedAt), state: 'done' };
      break;
  }
  return s;
}

const DOT: Record<StationState, string> = {
  done: 'bg-ok text-white',
  current: 'bg-cobalt text-white shadow-[0_0_0_5px_rgb(var(--c-cobalt)/0.16)]',
  warning: 'bg-high text-white shadow-[0_0_0_5px_rgb(var(--c-high)/0.16)]',
  error: 'bg-critical text-white shadow-[0_0_0_5px_rgb(var(--c-critical)/0.16)]',
  todo: 'bg-surface ring-2 ring-line-strong',
};

function DotIcon({ state }: { state: StationState }) {
  if (state === 'done') return <Check size={13} strokeWidth={3.2} />;
  if (state === 'warning') return <RotateCcw size={12} strokeWidth={3} />;
  if (state === 'error') return <X size={13} strokeWidth={3.2} />;
  if (state === 'current') return <span className="h-2 w-2 rounded-full bg-white animate-beat" />;
  return null;
}

/** Путь заявки: Черновик → Автопроверка → На ревью → Решение → Опубликована. Пройденный отрезок — зелёный. */
export function StatusPath({ submission }: { submission: Submission }) {
  const stations = stationsFor(submission);
  const reachedIdx = stations.reduce((acc, st, i) => (st.state !== 'todo' ? i : acc), 0);
  return (
    <nav aria-label="Путь заявки" className="panel px-5 py-5 print:hidden" data-pw="status-path">
      <ol className="flex flex-col gap-4 sm:flex-row sm:gap-0">
        {stations.map((st, i) => {
          const segDone = i < reachedIdx;
          return (
            <li key={st.title} className="relative flex items-start gap-3 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:text-center" aria-current={['current', 'warning'].includes(st.state) ? 'step' : undefined}>
              {i < stations.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute left-[11px] top-7 h-[calc(100%-4px)] w-[2px] sm:left-[calc(50%+18px)] sm:top-[11px] sm:h-[2px] sm:w-[calc(100%-36px)]',
                    segDone ? 'bg-ok' : 'bg-line',
                  )}
                />
              )}
              <span className={cn('relative z-[1] grid h-6 w-6 shrink-0 place-items-center rounded-full', DOT[st.state])}>
                <DotIcon state={st.state} />
              </span>
              <span className="min-w-0">
                <span className={cn('block text-base font-semibold', st.state === 'todo' ? 'text-ink-3' : st.state === 'warning' ? 'text-high-ink' : st.state === 'error' ? 'text-critical-ink' : 'text-ink')}>
                  {st.title}
                </span>
                {st.note && <span className="block text-sm text-ink-3">{st.note}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
