import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { CheckRun, Finding, ServiceKind, SubmissionDetail, SubmissionStatus } from '@preflight/shared';
import {
  Button, Callout, EmptyState, LiveRun, PageHeader, Skeleton, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, VerdictHero,
  formatDate,
} from '../components';
import { ApiError, errorMessage } from '../api/client';
import { reviewerData } from './data';
import { DecisionPanel } from './DecisionPanel';
import { Passport, RulesLegend, RunComparison } from './Overview';
import { OfflineBadge, SourceTag } from './ui';
import { SummaryTab } from './tabs/SummaryTab';
import { ServiceTab } from './tabs/ServiceTab';
import { EvidenceTab } from './tabs/EvidenceTab';
import { HistoryTab } from './tabs/HistoryTab';
import { countFindings, criticalWord, diffRuns, highWord } from './helpers';

type WorkTab = 'summary' | 'security' | 'qa' | 'evidence' | 'history';
const TABS: WorkTab[] = ['summary', 'security', 'qa', 'evidence', 'history'];

function verdictText(run: CheckRun, status: SubmissionStatus): string {
  // Решение уже принято — подсказка «можно/нельзя одобрить» больше не актуальна.
  if (status === 'approved' || status === 'published') return 'Решение принято: заявка одобрена. Подробности и принятые риски — на панели справа.';
  if (status === 'changes_requested') return 'Заявка возвращена партнёру на доработку. Решение по новой версии — после следующей автопроверки.';
  if (status === 'rejected') return 'Заявка отклонена окончательно. Партнёр получил только код причины и комментарий.';
  const c = countFindings(run.findings);
  if (c.critical) return `${c.critical} ${criticalWord(c.critical)} — одобрить нельзя. Верните на доработку с отчётом или отклоните.`;
  if (c.high) return `Критичных нет. ${c.high} ${highWord(c.high)} — одобрение только с принятием риска, обоснованием и сроком.`;
  if (c.medium || c.low) return 'Критичных и высоких нет. Замечания партнёр исправит в следующей версии — можно одобрять.';
  return 'Автопроверка не нашла проблем. Можно одобрять.';
}

const GRID = 'grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]';

function WorkspaceSkeleton() {
  return (
    <div className={GRID} aria-busy="true" aria-label="Загрузка заявки">
      <div className="flex flex-col gap-5">
        <Skeleton className="h-[220px] rounded-xl" />
        <Skeleton className="h-[52px] rounded-lg" />
        <Skeleton className="h-[240px] rounded-lg" />
        <Skeleton className="h-[360px] rounded-lg" />
      </div>
      <Skeleton className="h-[440px] rounded-lg" />
    </div>
  );
}

export default function SubmissionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab') as WorkTab | null;
  const tab: WorkTab = tabParam && TABS.includes(tabParam) ? tabParam : 'summary';

  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [error, setError] = useState<{ notFound: boolean; text: string } | null>(null);
  const [prevRun, setPrevRun] = useState<CheckRun | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [focus, setFocus] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await reviewerData.getSubmission(id);
      setDetail(d);
      setError(null);
      const cur = d.currentRun;
      const prev = cur ? [...d.runs].filter((r) => r.number < cur.number && r.state === 'done').sort((a, b) => b.number - a.number)[0] : undefined;
      if (prev) reviewerData.getRun(prev.id).then(setPrevRun).catch(() => setPrevRun(null));
      else setPrevRun(null);
    } catch (e) {
      setError({ notFound: e instanceof ApiError && e.status === 404, text: errorMessage(e, 'Ошибка загрузки') });
    }
  }, [id]);

  useEffect(() => { setDetail(null); setNotes({}); load(); }, [load]);

  const setTab = (t: WorkTab) => {
    const next = new URLSearchParams(params);
    if (t === 'summary') next.delete('tab'); else next.set('tab', t);
    setParams(next, { replace: true });
  };

  const openFinding = (f: Finding) => {
    setFocus(null);
    setTab(f.service);
    setTimeout(() => setFocus(f.id), 0);
  };

  const run = detail?.currentRun;
  const diff = useMemo(() => (run && prevRun && run.state === 'done' ? diffRuns(prevRun, run) : null), [run, prevRun]);

  const crumbs = (last: string) => [{ title: 'Очередь проверки', link: '/reviewer' }, { title: last }];

  if (error) {
    return (
      <>
        <PageHeader title={id} breadcrumbs={crumbs(id)} titleAddon={<OfflineBadge />} />
        <div className="panel">
          {error.notFound ? (
            <EmptyState type="nothing-found" title="Заявка не найдена" description={`Заявки ${id} нет или она удалена.`} actionLabel="К очереди" onAction={() => navigate('/reviewer')} />
          ) : (
            <div className="p-5">
              <Callout tone="danger" title="Не удалось загрузить заявку" actions={<Button size="sm" onClick={load}>Повторить</Button>}>{error.text}</Callout>
            </div>
          )}
        </div>
      </>
    );
  }

  if (!detail) {
    return (
      <>
        <PageHeader title={id} breadcrumbs={crumbs(id)} />
        <WorkspaceSkeleton />
      </>
    );
  }

  const s = detail.submission;
  const version = s.versions[s.versions.length - 1]?.version ?? '—';
  const live = s.status === 'auto_check' || run?.state === 'running';
  const findingsBy = (svc: ServiceKind) => run?.findings.filter((f) => f.service === svc) ?? [];
  const criticalBy = (svc: ServiceKind) => findingsBy(svc).some((f) => f.severity === 'critical');
  const evidenceCount = run?.findings.reduce((n, f) => n + f.evidence.length, 0) ?? 0;

  return (
    <div data-pw="reviewer-workspace">
      <PageHeader
        breadcrumbs={crumbs(`${s.appName} ${version}`)}
        title={s.appName}
        titleAddon={<><StatusBadge status={s.status} size="md" /><OfflineBadge /></>}
        meta={
          <>
            <span className="font-medium text-ink-2">{s.partnerName}</span>
            <span>Версия <b className="tabular font-semibold text-ink">{version}</b></span>
            <SourceTag source={s.sourceType} />
            <span className="font-mono text-xs">{s.id}</span>
            <span>обновлена {formatDate(s.updatedAt)}</span>
          </>
        }
      />

      <div className={GRID}>
        <div className="flex min-w-0 flex-col gap-5">
          {live && run ? (
            <>
              <LiveRun runId={run.id} fetchRun={reviewerData.getRun} onDone={() => { setTimeout(load, 300); }} />
              <Passport submission={s} />
            </>
          ) : !run ? (
            <>
              <div className="panel"><EmptyState title="Прогона ещё нет" description="Автопроверка не запускалась для этой заявки." /></div>
              <Passport submission={s} />
            </>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <VerdictHero
                  verdict={run.verdict}
                  counts={run.counts}
                  eyebrow={`Вердикт платформы · прогон №${run.number} · версия ${run.version} · ${formatDate(run.finishedAt ?? run.startedAt)}`}
                  text={verdictText(run, s.status)}
                />
                <RulesLegend />
                <a href="#decision" className="inline-flex items-center gap-1.5 self-start rounded text-base font-semibold text-cobalt hover:underline hover:underline-offset-4 lg:hidden">
                  Перейти к решению проверяющего
                </a>
              </div>
              {diff && prevRun && <RunComparison diff={diff} prevNumber={prevRun.number} prevVersion={prevRun.version} onOpen={openFinding} />}
              <Passport submission={s} collapsible />

              <Tabs value={tab} onValueChange={(t) => { setFocus(null); setTab(t as WorkTab); }} className="mt-2">
                <TabsList id="rv-tabs" aria-label="Разделы проверки" className="sticky top-16 z-20 -mx-1 gap-y-0 bg-canvas px-1 sm:flex-wrap sm:overflow-x-visible">
                  <TabsTrigger className="px-2.5" value="summary">Сводка</TabsTrigger>
                  <TabsTrigger className="px-2.5" value="security" count={findingsBy('security').length || undefined} tone={criticalBy('security') ? 'critical' : 'neutral'}>Безопасность (ИБ)</TabsTrigger>
                  <TabsTrigger className="px-2.5" value="qa" count={findingsBy('qa').length || undefined} tone={criticalBy('qa') ? 'critical' : 'neutral'}>Работоспособность (QA)</TabsTrigger>
                  <TabsTrigger className="px-2.5" value="evidence" count={evidenceCount || undefined}>Доказательства</TabsTrigger>
                  <TabsTrigger className="px-2.5" value="history" count={detail.runs.length > 1 ? detail.runs.length : undefined}>История</TabsTrigger>
                </TabsList>

                <TabsContent value="summary">
                  <SummaryTab run={run} onOpenFinding={openFinding} onOpenService={(svc) => setTab(svc)} />
                </TabsContent>
                <TabsContent value="security">
                  <ServiceTab key="security" run={run} service="security" notes={notes} onNote={(fid, v) => setNotes((n) => ({ ...n, [fid]: v }))} focusFindingId={focus} />
                </TabsContent>
                <TabsContent value="qa">
                  <ServiceTab key="qa" run={run} service="qa" notes={notes} onNote={(fid, v) => setNotes((n) => ({ ...n, [fid]: v }))} focusFindingId={focus} />
                </TabsContent>
                <TabsContent value="evidence">
                  <EvidenceTab run={run} onOpenFinding={openFinding} />
                </TabsContent>
                <TabsContent value="history">
                  <HistoryTab detail={detail} run={run} />
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>

        <div id="decision" className="scroll-mt-20 scroll-thin lg:sticky lg:top-[88px] lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto lg:rounded-lg">
          <DecisionPanel submission={s} run={run} notes={notes} onDecided={load} />
        </div>
      </div>
    </div>
  );
}
