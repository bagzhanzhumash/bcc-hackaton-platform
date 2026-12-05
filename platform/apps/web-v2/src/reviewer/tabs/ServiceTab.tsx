import { useEffect, useMemo } from 'react';
import { ChevronRight, CircleCheck, CircleDashed, CircleMinus, CircleX, Smartphone, UsersRound } from 'lucide-react';
import { SERVICE_LABEL, SEVERITY_LABEL, type CheckResult, type CheckRun, type Finding, type Platform, type ServiceKind, type Severity } from '@preflight/shared';
import { CountsInline, FindingsBySeverity, PLATFORM_LABEL, SERVICE_ICON, SeverityBadge, Tag, cn, formatDuration } from '../../components';
import { FindingNote } from '../FindingNote';
import { CHECK_STATUS_LABEL, countFindings, findingsWord, serviceStats } from '../helpers';
import { SevDot } from '../ui';

function StatusIcon({ status, size = 16 }: { status: CheckResult['status']; size?: number }) {
  if (status === 'passed') return <CircleCheck size={size} className="text-ok" />;
  if (status === 'failed') return <CircleX size={size} className="text-critical" />;
  if (status === 'skipped') return <CircleMinus size={size} className="text-ink-3" />;
  return <CircleDashed size={size} className="text-ink-3" />;
}

/** Прокрутить к карточке находки и коротко подсветить её. */
export function scrollToFinding(id: string) {
  const el = document.getElementById(`finding-${id}`);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.animate?.(
    [{ boxShadow: '0 0 0 3px rgb(30 77 216 / 0.55)' }, { boxShadow: '0 0 0 3px rgb(30 77 216 / 0.55)', offset: 0.5 }, { boxShadow: '0 0 0 0 rgb(30 77 216 / 0)' }],
    { duration: 1600, easing: 'ease-out' },
  );
}

const BOARD_CELL: Record<Severity, string> = { critical: 'bg-critical text-white', high: 'bg-high text-white', medium: 'bg-medium text-board', low: 'bg-low text-white' };

/** Мини-табло на тёмной полосе сервиса: нули погашены. */
function BoardCounts({ counts }: { counts: Record<Severity, number> }) {
  return (
    <span className="inline-flex items-center gap-1">
      {(['critical', 'high', 'medium', 'low'] as Severity[]).map((s) => (
        <span key={s} aria-label={`${SEVERITY_LABEL[s]}: ${counts[s]}`} title={`${SEVERITY_LABEL[s]}: ${counts[s]}`} className={cn('tabular grid h-6 min-w-[24px] place-items-center rounded-xs px-1 text-xs font-bold', counts[s] ? BOARD_CELL[s] : 'bg-white/[0.08] text-board-mute')}>
          {counts[s]}
        </span>
      ))}
    </span>
  );
}

const counts4 = (c: Record<Severity, number>, passed: number, total: number) => ({ ...c, passed, total });

function ChecksList({ run, service }: { run: CheckRun; service: ServiceKind }) {
  const checks = run.checks.filter((c) => c.service === service);
  const cats = Array.from(new Set(checks.map((c) => c.category)));
  const fById = new Map(run.findings.map((f) => [f.id, f]));
  return (
    <section className="panel overflow-hidden" data-pw={`checks-${service}`}>
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
        <h3 className="text-lg font-semibold">Все проверки · {checks.length}</h3>
        <span className="text-sm text-ink-3">Проваленная проверка ведёт к находке</span>
      </header>
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed text-left">
          <thead>
            <tr className="border-b border-line text-xs font-semibold text-ink-3">
              <th scope="col" className="h-9 pl-5 pr-3">Проверка</th>
              <th scope="col" className="w-[132px] px-3">ID</th>
              <th scope="col" className="w-[84px] px-3">Профиль</th>
              <th scope="col" className="w-[80px] px-3 text-right">Время</th>
              <th scope="col" className="w-[140px] pl-3 pr-5 text-right">Итог</th>
            </tr>
          </thead>
          {cats.map((cat) => (
            <tbody key={cat}>
              <tr className="bg-sunken">
                <th colSpan={5} scope="rowgroup" className="border-b border-line py-1.5 pl-5 text-xs font-semibold text-ink-2">{cat}</th>
              </tr>
              {checks.filter((c) => c.category === cat).map((c) => {
                const f = c.findingId ? fById.get(c.findingId) : undefined;
                return (
                  <tr key={c.id} className={cn('border-b border-line text-sm last:border-0', c.status === 'skipped' && 'text-ink-3')}>
                    <td className="py-2 pl-5 pr-3">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0" title={CHECK_STATUS_LABEL[c.status]}><StatusIcon status={c.status} /></span>
                        <span className={cn('min-w-0 truncate', c.status === 'failed' && 'font-semibold text-ink')} title={c.title}>{c.title}</span>
                      </span>
                    </td>
                    <td className="truncate px-3 py-2 font-mono text-xs text-ink-3">{c.id}</td>
                    <td className="px-3 py-2 text-ink-2">{c.platform ? PLATFORM_LABEL[c.platform] : 'Обе'}</td>
                    <td className="tabular px-3 py-2 text-right text-ink-3">{c.status === 'skipped' ? '—' : formatDuration(c.durationMs)}</td>
                    <td className="py-1.5 pl-3 pr-5 text-right">
                      {f ? (
                        <button type="button" onClick={() => scrollToFinding(f.id)} className="inline-flex items-center gap-1 rounded hover:opacity-80" title={`К находке: ${f.title}`}>
                          <SeverityBadge severity={f.severity} size="xs" />
                          <ChevronRight size={14} className="text-ink-3" />
                        </button>
                      ) : (
                        <span className={cn('text-xs font-medium', c.status === 'passed' ? 'text-ok-ink' : 'text-ink-3')}>{CHECK_STATUS_LABEL[c.status]}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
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
    <div className="grid gap-4 md:grid-cols-3" data-pw="qa-breakdown">
      {profiles.map((p) => {
        const list = qaChecks.filter((c) => c.platform === p);
        const fs = qaFindings.filter((f) => f.platforms.includes(p));
        const passed = list.filter((c) => c.status === 'passed').length;
        return (
          <section key={p} className="panel flex flex-col gap-3 p-4">
            <header className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-sunken text-ink-2 ring-1 ring-inset ring-line"><Smartphone size={18} /></span>
              <div className="min-w-0">
                <p className="text-md font-semibold leading-5">{PLATFORM_LABEL[p]} <span className="tabular text-sm font-normal text-ink-3">{p === 'ios' ? '390×844' : '360×800'}</span></p>
                <p className="mt-0.5 text-sm text-ink-3"><span className="tabular font-semibold text-ink-2">{passed} из {list.length}</span> проверок профиля пройдено</p>
              </div>
            </header>
            <CountsInline counts={counts4(countFindings(fs), passed, list.length)} />
            {fs.length > 0 && (
              <ul className="flex flex-col border-t border-line pt-2">
                {fs.slice(0, 4).map((f) => (
                  <li key={f.id}>
                    <button type="button" onClick={() => scrollToFinding(f.id)} className="-mx-1.5 flex w-[calc(100%+12px)] items-start gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-sunken">
                      <SevDot severity={f.severity} className="mt-[6px]" />
                      <span className="line-clamp-2 min-w-0 flex-1" title={f.title}>{f.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <section className="panel flex flex-col gap-3 p-4">
        <header className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-sunken text-ink-2 ring-1 ring-inset ring-line"><UsersRound size={18} /></span>
          <div className="min-w-0">
            <p className="text-md font-semibold leading-5">Агенты-персоны</p>
            <p className="mt-0.5 text-sm text-ink-3">
              <span className="tabular font-semibold text-ink-2">{personaChecks.filter((c) => c.status === 'passed').length} из {personaChecks.length}</span> сценариев пройдено
            </p>
          </div>
        </header>
        <ul className="flex flex-col gap-1">
          {personaChecks.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <span className="mt-px shrink-0"><StatusIcon status={c.status} size={15} /></span>
              <span className="min-w-0 flex-1">{c.title}</span>
              {c.platform && <Tag size="xs">{PLATFORM_LABEL[c.platform]}</Tag>}
            </li>
          ))}
          {personaFindings.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => scrollToFinding(f.id)} className="flex w-full items-start gap-2 rounded text-left text-sm hover:text-cobalt">
                <span className="mt-px shrink-0"><CircleX size={15} className="text-critical" /></span>
                <span className="min-w-0"><b className="font-semibold">{f.persona}</b>: {f.title}</span>
              </button>
            </li>
          ))}
          {!personaChecks.length && !personaFindings.length && <li className="text-sm text-ink-3">Нет данных по персонам</li>}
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
    <div className="flex flex-col gap-5" data-pw={`tab-${service}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-board px-4 py-3 text-sm text-board-ink">
        <span className="inline-flex items-center gap-2 text-md font-semibold text-white">
          <span className="text-board-mute">{SERVICE_ICON[service](17)}</span>
          {SERVICE_LABEL[service]}
        </span>
        <span><span className="tabular font-semibold text-white">{stats.passed} из {stats.total}</span> проверок пройдено</span>
        <span aria-hidden className="h-4 w-px bg-white/15" />
        <span><span className="tabular font-semibold text-white">{findings.length}</span> {findingsWord(findings.length)}</span>
        <span className="ml-auto"><BoardCounts counts={stats.counts} /></span>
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
