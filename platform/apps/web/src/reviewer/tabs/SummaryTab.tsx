import { ProgressBar } from 'bcc-design';
import { SERVICE_LABEL, type CheckRun, type Finding, type ServiceKind } from '@preflight/shared';
import { SeverityTag, PLATFORM_LABEL, plural, IconShield, IconChecklist, IconChevronRight, IconCheckCircle } from '../../components';
import { SeverityCounts } from '../ui';
import { categoryMatrix, serviceStats, sortFindings, type CategoryRow } from '../helpers';

function barType(row: CategoryRow): 'success' | 'error' | 'warning' | 'info' {
  if (!row.failed) return 'success';
  if (row.worst === 'critical' || row.worst === 'high') return 'error';
  if (row.worst === 'medium') return 'warning';
  return 'info';
}

function ServiceMatrix({ run, service, onOpenService }: { run: CheckRun; service: ServiceKind; onOpenService: (s: ServiceKind) => void }) {
  const stats = serviceStats(run, service);
  const rows = categoryMatrix(run, service);
  return (
    <section className="pf-panel rv-matrix" data-pw={`matrix-${service}`}>
      <header className="rv-matrix__head">
        <span className={`pf-svc__icon pf-svc__icon--${service}`}>{service === 'security' ? <IconShield /> : <IconChecklist />}</span>
        <div className="rv-matrix__titles">
          <h3 className="rv-matrix__title">{SERVICE_LABEL[service]}</h3>
          <span className="rv-matrix__sub">
            {stats.passed} из {stats.total} проверок пройдено
            {stats.failed ? ` · ${stats.failed} провалено` : ''}
            {stats.skipped ? ` · ${stats.skipped} пропущено` : ''}
          </span>
        </div>
        <SeverityCounts counts={stats.counts} compact />
      </header>
      <ul className="rv-matrix__rows">
        {rows.map((r) => (
          <li key={r.category} className={`rv-matrix__row ${r.failed ? 'rv-matrix__row--failed' : ''}`}>
            <span className="rv-matrix__cat">{r.category}</span>
            <span className="rv-matrix__bar">
              <ProgressBar progress={r.total ? Math.round((r.passed / Math.max(1, r.total - r.skipped)) * 100) : 0} type={barType(r)} />
            </span>
            <span className="rv-matrix__val">{r.passed}/{r.total - r.skipped}</span>
            <span className="rv-matrix__res">
              {r.worst ? <SeverityTag severity={r.worst} count={r.findings.length > 1 ? r.findings.length : undefined} /> : <span className="rv-ok"><IconCheckCircle size={16} /> ОК</span>}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="rv-link" onClick={() => onOpenService(service)}>
        Все находки и проверки {service === 'security' ? 'ИБ' : 'QA'} <IconChevronRight size={16} />
      </button>
    </section>
  );
}

export function SummaryTab({ run, onOpenFinding, onOpenService }: {
  run: CheckRun;
  onOpenFinding: (f: Finding) => void;
  onOpenService: (s: ServiceKind) => void;
}) {
  const blockers = sortFindings(run.findings.filter((f) => f.severity === 'critical' || f.severity === 'high'));
  return (
    <div className="rv-tab-stack" data-pw="tab-summary">
      <section className="pf-panel rv-blockers">
        <header className="rv-section-head">
          <h3 className="rv-section-title">Главное для решения</h3>
          <span className="rv-section-sub">
            {blockers.length ? 'Критичные и высокие находки — по ним принимается решение' : 'Критичных и высоких находок нет'}
          </span>
        </header>
        {blockers.length ? (
          <ol className="rv-blockers__list">
            {blockers.map((f) => (
              <li key={f.id}>
                <button type="button" className={`rv-blocker rv-blocker--${f.severity}`} onClick={() => onOpenFinding(f)} data-pw={`blocker-${f.id}`}>
                  <SeverityTag severity={f.severity} />
                  <span className="rv-blocker__main">
                    <span className="rv-blocker__title">{f.title}</span>
                    <span className="rv-blocker__meta">
                      {f.service === 'security' ? 'ИБ' : 'QA'}
                      {f.platforms.length > 0 && ` · ${f.platforms.map((p) => PLATFORM_LABEL[p]).join(', ')}`}
                      {` · ${f.evidence.length} ${plural(f.evidence.length, ['доказательство', 'доказательства', 'доказательств'])}`}
                    </span>
                  </span>
                  <span className="rv-blocker__go"><IconChevronRight size={18} /></span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="rv-empty-line"><IconCheckCircle size={18} /> Решение зависит только от средних и низких замечаний — их партнёр исправит в следующей версии.</p>
        )}
      </section>

      <div className="rv-matrices">
        <ServiceMatrix run={run} service="security" onOpenService={onOpenService} />
        <ServiceMatrix run={run} service="qa" onOpenService={onOpenService} />
      </div>
    </div>
  );
}
