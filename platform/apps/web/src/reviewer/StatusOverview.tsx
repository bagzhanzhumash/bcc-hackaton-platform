import type { CheckRun, ServiceKind, Submission, SubmissionStatus } from '@preflight/shared';
import { formatDate, plural, IconShield, IconChecklist, IconChevronRight } from '../components';
import { SeverityCounts } from './ui';
import { serviceStats } from './helpers';
import { TileStrip, tileRows } from './CheckTiles';

export type StepState = 'done' | 'current' | 'todo' | 'warn' | 'error';

export interface Step { key: string; title: string; note: string; state: StepState }

function lastAt(s: Submission, ...statuses: SubmissionStatus[]): string | undefined {
  const ev = [...s.history].reverse().find((e) => statuses.includes(e.status));
  return ev?.at;
}

export function trackSteps(s: Submission, run?: CheckRun): Step[] {
  const st = s.status;
  const at = (...x: SubmissionStatus[]) => { const v = lastAt(s, ...x); return v ? formatDate(v) : ''; };
  const submittedAt = s.history.find((e) => e.status === 'auto_check')?.at;
  const resubmits = s.versions.length - 1;

  const decided = st === 'approved' || st === 'published' || st === 'rejected' || st === 'changes_requested';
  const autoDone = st !== 'auto_check' && st !== 'draft';
  const reviewDone = decided;

  const decision: Step =
    st === 'changes_requested' ? { key: 'decision', title: 'Вернули на доработку', note: at('changes_requested'), state: 'warn' }
    : st === 'rejected' ? { key: 'decision', title: 'Отклонена', note: at('rejected'), state: 'error' }
    : st === 'approved' || st === 'published' ? { key: 'decision', title: 'Одобрена', note: at('approved'), state: 'done' }
    : { key: 'decision', title: 'Решение', note: 'одобрить, вернуть или отклонить', state: 'todo' };

  return [
    {
      key: 'submitted', title: resubmits ? `Подана версия ${s.versions[s.versions.length - 1]?.version}` : 'Подана',
      note: resubmits ? `повторная подача, ${submittedAt ? formatDate(lastAt(s, 'auto_check') ?? submittedAt) : ''}` : submittedAt ? formatDate(submittedAt) : '',
      state: 'done',
    },
    {
      key: 'auto', title: 'Автопроверка ИБ и QA',
      note: st === 'auto_check' ? 'идёт прогон' : run ? `прогон №${run.number}${run.finishedAt ? `, ${formatDate(run.finishedAt)}` : ''}` : '',
      state: autoDone ? 'done' : 'current',
    },
    {
      key: 'review', title: 'Ревью банка',
      note: st === 'in_review' ? 'ждёт вашего решения' : reviewDone ? (s.decision?.reviewer ?? '') : '',
      state: st === 'in_review' ? 'current' : reviewDone ? 'done' : 'todo',
    },
    decision,
    {
      key: 'publish', title: 'Публикация в супераппе',
      note: st === 'published' ? at('published') : st === 'approved' ? 'партнёр публикует сам' : '',
      state: st === 'published' ? 'done' : st === 'approved' ? 'current' : 'todo',
    },
  ];
}

/** Путь заявки от подачи до публикации: где она сейчас и когда прошла каждый этап. */
export function StatusTrack({ submission, run }: { submission: Submission; run?: CheckRun }) {
  const list = trackSteps(submission, run);
  return (
    <ol className="rv-track" aria-label="Путь заявки" data-pw="status-track">
      {list.map((st) => (
        <li key={st.key} className={`rv-track__step rv-track__step--${st.state}`} aria-current={st.state === 'current' ? 'step' : undefined}>
          <span className="rv-track__mark" aria-hidden />
          <span className="rv-track__title">{st.title}</span>
          {st.note && <span className="rv-track__note">{st.note}</span>}
        </li>
      ))}
    </ol>
  );
}

const SVC_SHORT: Record<ServiceKind, string> = { security: 'Безопасность', qa: 'QA' };

function serviceVerdict(run: CheckRun, service: ServiceKind): { text: string; tone: 'error' | 'warning' | 'success' } {
  const { counts } = serviceStats(run, service);
  if (counts.critical) return { text: 'Блокирует публикацию', tone: 'error' };
  if (counts.high) return { text: 'Нужно принять риск', tone: 'warning' };
  if (counts.medium || counts.low) return { text: 'Есть замечания', tone: 'success' };
  return { text: 'Без замечаний', tone: 'success' };
}

/** Карточка статуса сервиса: вывод, доля пройденных проверок и клетки по категориям. */
function ServiceStatus({ run, service, onOpen }: { run: CheckRun; service: ServiceKind; onOpen: () => void }) {
  const stats = serviceStats(run, service);
  const rows = tileRows(run, service);
  const v = serviceVerdict(run, service);
  const counted = stats.total - stats.skipped;
  return (
    <button type="button" className={`rv-svcstat rv-svcstat--${v.tone}`} onClick={onOpen} data-pw={`svc-status-${service}`}>
      <span className="rv-svcstat__head">
        <span className={`pf-svc__icon pf-svc__icon--${service}`}>{service === 'security' ? <IconShield /> : <IconChecklist />}</span>
        <span className="rv-svcstat__name">{SVC_SHORT[service]}</span>
        <span className={`rv-svcstat__verdict rv-svcstat__verdict--${v.tone}`}>{v.text}</span>
      </span>
      <span className="rv-svcstat__score">
        <b>{stats.passed}</b> из {counted} {plural(counted, ['проверки', 'проверок', 'проверок'])} пройдено
        {stats.skipped ? <span className="rv-svcstat__skip">{stats.skipped} пропущено</span> : null}
      </span>
      <span className="rv-svcstat__tiles">
        {rows.map((r) => <TileStrip key={r.category} checks={r.checks} size="xs" />)}
      </span>
      <span className="rv-svcstat__foot">
        <SeverityCounts counts={stats.counts} compact />
        <span className="rv-svcstat__go">Открыть <IconChevronRight size={16} /></span>
      </span>
    </button>
  );
}

export function ServiceStatusPair({ run, onOpen }: { run: CheckRun; onOpen: (s: ServiceKind) => void }) {
  return (
    <div className="rv-svcstats">
      <ServiceStatus run={run} service="security" onOpen={() => onOpen('security')} />
      <ServiceStatus run={run} service="qa" onOpen={() => onOpen('qa')} />
    </div>
  );
}
