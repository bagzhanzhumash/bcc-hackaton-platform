import { useEffect, useMemo } from 'react';
import { Tag } from 'bcc-design';
import { SERVICE_LABEL, type CheckResult, type CheckRun, type Finding, type Platform, type ServiceKind, type Severity } from '@preflight/shared';
import {
  FindingsBySeverity, SeverityTag, PLATFORM_LABEL, formatDuration,
  IconCheckCircle, IconXCircle, IconMinusCircle, IconClock, IconPhone, IconUser, IconChevronRight,
} from '../../components';
import { FindingNote } from '../FindingNote';
import { CHECK_STATUS_LABEL, countFindings, findingsWord, serviceStats } from '../helpers';
import { SeverityCounts } from '../ui';

function StatusIcon({ status }: { status: CheckResult['status'] }) {
  if (status === 'passed') return <IconCheckCircle size={18} />;
  if (status === 'failed') return <IconXCircle size={18} />;
  if (status === 'skipped') return <IconMinusCircle size={18} />;
  return <IconClock size={18} />;
}

function scrollToFinding(id: string) {
  const el = document.getElementById(`finding-${id}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.remove('rv-flash');
  void el.offsetWidth;
  el.classList.add('rv-flash');
}

function ChecksList({ run, service }: { run: CheckRun; service: ServiceKind }) {
  const checks = run.checks.filter((c) => c.service === service);
  const cats = Array.from(new Set(checks.map((c) => c.category)));
  const fById = new Map(run.findings.map((f) => [f.id, f]));
  return (
    <section className="pf-panel rv-checks" data-pw={`checks-${service}`}>
      <header className="rv-section-head">
        <h3 className="rv-section-title">Все проверки · {checks.length}</h3>
        <span className="rv-section-sub">Проваленная проверка ведёт к находке</span>
      </header>
      {cats.map((cat) => (
        <div key={cat} className="rv-checks__group">
          <p className="rv-checks__cat">{cat}</p>
          <ul className="rv-checks__list">
            {checks.filter((c) => c.category === cat).map((c) => {
              const f = c.findingId ? fById.get(c.findingId) : undefined;
              return (
                <li key={c.id} className={`rv-crow rv-crow--${c.status}`}>
                  <span className="rv-crow__icon"><StatusIcon status={c.status} /></span>
                  <span className="rv-crow__title">{c.title}</span>
                  <span className="rv-crow__id pf-mono">{c.id}</span>
                  <span className="rv-crow__plat">{c.platform ? PLATFORM_LABEL[c.platform] : 'Обе'}</span>
                  <span className="rv-crow__dur">{c.status === 'skipped' ? '—' : formatDuration(c.durationMs)}</span>
                  <span className="rv-crow__res">
                    {f ? (
                      <button type="button" className="rv-crow__link" onClick={() => scrollToFinding(f.id)}>
                        <SeverityTag severity={f.severity} /> <IconChevronRight size={14} />
                      </button>
                    ) : (
                      <span className="rv-crow__status">{CHECK_STATUS_LABEL[c.status]}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function QaBreakdown({ run }: { run: CheckRun }) {
  const qaChecks = run.checks.filter((c) => c.service === 'qa');
  const qaFindings = run.findings.filter((f) => f.service === 'qa');
  const profiles: Platform[] = ['ios', 'android'];
  const personaChecks = qaChecks.filter((c) => /персон/i.test(c.category));
  const personaFindings = qaFindings.filter((f) => f.persona);

  return (
    <div className="rv-qa-break" data-pw="qa-breakdown">
      {profiles.map((p) => {
        const list = qaChecks.filter((c) => c.platform === p);
        const fs = qaFindings.filter((f) => f.platforms.includes(p));
        const passed = list.filter((c) => c.status === 'passed').length;
        return (
          <section key={p} className="pf-panel rv-profile">
            <header className="rv-profile__head">
              <span className="rv-profile__icon"><IconPhone size={18} /></span>
              <div>
                <div className="rv-profile__title">{PLATFORM_LABEL[p]} <span className="pf-muted">{p === 'ios' ? '390×844' : '360×800'}</span></div>
                <div className="rv-profile__sub">{passed} из {list.length} проверок профиля пройдено</div>
              </div>
            </header>
            <SeverityCounts counts={countFindings(fs)} compact />
            {fs.length > 0 && (
              <ul className="rv-mini-findings">
                {fs.slice(0, 4).map((f) => (
                  <li key={f.id}><button type="button" onClick={() => scrollToFinding(f.id)}><span className={`rv-dot pf-sev-dot--${f.severity}`} />{f.title}</button></li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <section className="pf-panel rv-profile">
        <header className="rv-profile__head">
          <span className="rv-profile__icon"><IconUser size={18} /></span>
          <div>
            <div className="rv-profile__title">Агенты-персоны</div>
            <div className="rv-profile__sub">{personaChecks.filter((c) => c.status === 'passed').length} из {personaChecks.length} сценариев пройдено</div>
          </div>
        </header>
        <ul className="rv-personas">
          {personaChecks.map((c) => (
            <li key={c.id} className={`rv-persona rv-persona--${c.status}`}>
              <StatusIcon status={c.status} /> <span>{c.title}</span>
              {c.platform && <Tag size="xs" color="neutral" type="secondary">{PLATFORM_LABEL[c.platform]}</Tag>}
            </li>
          ))}
          {personaFindings.map((f) => (
            <li key={f.id} className="rv-persona rv-persona--failed">
              <IconXCircle size={18} />
              <button type="button" onClick={() => scrollToFinding(f.id)}><b>{f.persona}</b>: {f.title}</button>
            </li>
          ))}
          {!personaChecks.length && !personaFindings.length && <li className="pf-muted rv-small">Нет данных по персонам</li>}
        </ul>
      </section>
    </div>
  );
}

export function ServiceTab({ run, service, notes, onNote, focusFindingId }: {
  run: CheckRun;
  service: ServiceKind;
  notes: Record<string, string>;
  onNote: (id: string, v: string) => void;
  focusFindingId?: string | null;
}) {
  const findings: Finding[] = useMemo(() => run.findings.filter((f) => f.service === service), [run, service]);
  const stats = serviceStats(run, service);
  const focus = focusFindingId ? findings.find((f) => f.id === focusFindingId) : undefined;
  const expanded: Severity[] = Array.from(new Set<Severity>(['critical', 'high', ...(focus ? [focus.severity] : [])]));

  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => scrollToFinding(focus.id), 80);
    return () => clearTimeout(t);
  }, [focus]);

  return (
    <div className="rv-tab-stack" data-pw={`tab-${service}`}>
      <div className="rv-svc-strip">
        <span className="rv-svc-strip__title">{SERVICE_LABEL[service]}</span>
        <span>{stats.passed} из {stats.total} проверок пройдено</span>
        <span className="rv-svc-strip__sep" />
        <span>{findings.length} {findingsWord(findings.length)}</span>
        <span className="rv-svc-strip__counts"><SeverityCounts counts={stats.counts} compact /></span>
      </div>

      {service === 'qa' && <QaBreakdown run={run} />}

      <FindingsBySeverity
        key={focus ? `focus-${focus.id}` : 'list'}
        findings={findings}
        audience="reviewer"
        expandedSeverities={expanded}
        collapsibleCards={!focus}
        renderFooter={(f) => <FindingNote value={notes[f.id]} onChange={(v) => onNote(f.id, v)} />}
        emptyTitle={`Сервис ${service === 'security' ? 'ИБ' : 'QA'} не нашёл проблем`}
        emptyDescription="Все проверки пройдены или пропущены по причине незаявленных разрешений."
      />

      <ChecksList run={run} service={service} />
    </div>
  );
}
