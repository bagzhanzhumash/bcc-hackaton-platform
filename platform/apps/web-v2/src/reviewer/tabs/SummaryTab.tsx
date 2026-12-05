import { ChevronRight, CircleCheckBig } from 'lucide-react';
import { SERVICE_LABEL, type CheckRun, type Finding, type ServiceKind, type Severity } from '@preflight/shared';
import { CountsInline, PLATFORM_LABEL, SERVICE_ICON, SeverityBadge, cn, plural } from '../../components';
import { ServiceTag } from '../ui';
import { categoryMatrix, countFindings, serviceStats, sortFindings, type CategoryRow } from '../helpers';

const FAIL_BAR: Record<Severity, string> = {
  critical: 'bg-critical',
  high: 'bg-high',
  medium: 'bg-medium',
  low: 'bg-low',
};

/** Полоса категории: пройдено / провалено (цвет худшей находки) / пропущено. */
function CategoryBar({ row }: { row: CategoryRow }) {
  const total = Math.max(1, row.total);
  return (
    <span className="flex h-2 w-full overflow-hidden rounded-full bg-ink/[0.06]" aria-hidden>
      <span className="h-full bg-ok" style={{ width: `${(row.passed / total) * 100}%` }} />
      {row.failed > 0 && <span className={cn('h-full', row.worst ? FAIL_BAR[row.worst] : 'bg-critical')} style={{ width: `${(row.failed / total) * 100}%` }} />}
      {row.skipped > 0 && <span className="hatch h-full" style={{ width: `${(row.skipped / total) * 100}%` }} />}
    </span>
  );
}

function ServiceMatrix({ run, service, onOpenService }: { run: CheckRun; service: ServiceKind; onOpenService: (s: ServiceKind) => void }) {
  const stats = serviceStats(run, service);
  const rows = categoryMatrix(run, service);
  return (
    <section className="panel overflow-hidden" data-pw={`matrix-${service}`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="grid h-9 w-9 place-items-center rounded-md bg-board text-board-ink">{SERVICE_ICON[service](18)}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-6">{SERVICE_LABEL[service]}</h3>
          <p className="text-sm text-ink-3">
            <span className="tabular font-semibold text-ink-2">{stats.passed} из {stats.total}</span> проверок пройдено
            {stats.failed ? ` · ${stats.failed} провалено` : ''}
            {stats.skipped ? ` · ${stats.skipped} пропущено` : ''}
          </p>
        </div>
        <CountsInline counts={{ ...stats.counts, passed: stats.passed, total: stats.total }} />
      </header>
      <ul aria-label={`Категории проверок ${SERVICE_LABEL[service]}`}>
        {rows.map((r) => (
          <li
            key={r.category}
            className={cn('grid grid-cols-[minmax(0,1.3fr)_minmax(96px,1fr)_44px_minmax(0,128px)] items-center gap-x-4 border-b border-line py-2.5 pl-5 pr-5 last:border-0', r.failed > 0 && 'bg-sunken/70')}
          >
            <span className="min-w-0 text-base font-medium leading-5 text-ink">{r.category}</span>
            <CategoryBar row={r} />
            <span className="tabular text-right text-sm text-ink-2" aria-label={`Пройдено ${r.passed} из ${r.total - r.skipped}`}>{r.passed}/{r.total - r.skipped}</span>
            <span className="flex justify-end">
              {r.worst ? (
                <SeverityBadge severity={r.worst} size="xs" count={r.findings.length > 1 ? r.findings.length : undefined} />
              ) : (
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-ok-ink"><CircleCheckBig size={14} /> Норма</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-5 py-2.5">
        <button type="button" className="inline-flex items-center gap-1 text-base font-semibold text-cobalt hover:text-cobalt-hover" onClick={() => onOpenService(service)}>
          Все находки и проверки {service === 'security' ? 'ИБ' : 'QA'} <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}

const BLOCKER_TONE: Record<'critical' | 'high', string> = {
  critical: 'before:bg-critical hover:bg-critical-soft/60',
  high: 'before:bg-high hover:bg-high-soft/60',
};

export function SummaryTab({ run, onOpenFinding, onOpenService }: {
  run: CheckRun;
  onOpenFinding: (f: Finding) => void;
  onOpenService: (s: ServiceKind) => void;
}) {
  const blockers = sortFindings(run.findings.filter((f) => f.severity === 'critical' || f.severity === 'high'));
  const c = countFindings(run.findings);
  const minor = c.medium + c.low;
  return (
    <div className="flex flex-col gap-5" data-pw="tab-summary">
      <section className="panel overflow-hidden">
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
          <h3 className="text-lg font-semibold">Главное для решения</h3>
          <span className="text-sm text-ink-3">
            {blockers.length ? 'Критичные и высокие находки — по ним принимается решение' : 'Критичных и высоких находок нет'}
          </span>
        </header>
        {blockers.length ? (
          <ol>
            {blockers.map((f) => (
              <li key={f.id} className="border-b border-line last:border-0">
                <button
                  type="button"
                  onClick={() => onOpenFinding(f)}
                  data-pw={`blocker-${f.id}`}
                  className={cn('group relative flex w-full items-center gap-3 py-3 pl-5 pr-4 text-left transition-colors before:absolute before:inset-y-0 before:left-0 before:w-1', BLOCKER_TONE[f.severity as 'critical' | 'high'])}
                >
                  <SeverityBadge severity={f.severity} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-md font-semibold leading-[22px] text-ink">{f.title}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-3">
                      <ServiceTag service={f.service} />
                      {f.platforms.length > 0 && <span>{f.platforms.map((p) => PLATFORM_LABEL[p]).join(', ')}</span>}
                      <span>{f.evidence.length} {plural(f.evidence.length, ['доказательство', 'доказательства', 'доказательств'])}</span>
                      <span className="font-mono text-xs">{f.checkId}</span>
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-sm font-semibold text-cobalt opacity-0 transition-opacity group-hover:opacity-100 sm:inline">Открыть</span>
                  <ChevronRight size={18} className="shrink-0 text-ink-3 group-hover:text-cobalt" />
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="flex items-start gap-2.5 px-5 py-4 text-base text-ink-2">
            <CircleCheckBig size={18} className="mt-0.5 shrink-0 text-ok" />
            Решение зависит только от средних и низких замечаний — их партнёр исправит в следующей версии.
          </p>
        )}
        {blockers.length > 0 && minor > 0 && (
          <p className="border-t border-line bg-sunken px-5 py-2.5 text-sm text-ink-3">
            Ещё {minor} {plural(minor, ['замечание', 'замечания', 'замечаний'])} средней и низкой серьёзности — во вкладках сервисов.
          </p>
        )}
      </section>

      <ServiceMatrix run={run} service="security" onOpenService={onOpenService} />
      <ServiceMatrix run={run} service="qa" onOpenService={onOpenService} />
    </div>
  );
}
