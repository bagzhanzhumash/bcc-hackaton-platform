import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Skeleton, Tabs } from 'bcc-design';
import type { CheckRun, Finding, ServiceKind, SubmissionDetail, SubmissionStatus } from '@preflight/shared';
import { EmptyState, PageHeader, RunLiveView, StatusTag, VerdictBanner, formatDate } from '../components';
import { ApiError } from '../api/client';
import { reviewerData } from './data';
import { DecisionPanel } from './DecisionPanel';
import { Passport, RulesLegend, RunComparison } from './Overview';
import { OfflineBadge, SOURCE_LABEL } from './ui';
import { SummaryTab } from './tabs/SummaryTab';
import { ServiceTab } from './tabs/ServiceTab';
import { EvidenceTab } from './tabs/EvidenceTab';
import { HistoryTab } from './tabs/HistoryTab';
import { StatusTrack, ServiceStatusPair } from './StatusOverview';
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

function PageSkeleton() {
  return (
    <div className="rv-work">
      <div className="rv-work__main">
        <Skeleton visible br={16} style={{ height: 180 }} />
        <Skeleton visible br={16} style={{ height: 160 }} />
        <Skeleton visible br={16} style={{ height: 420 }} />
      </div>
      <Skeleton visible br={16} style={{ height: 420 }} />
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
      setError({ notFound: e instanceof ApiError && e.status === 404, text: e instanceof Error ? e.message : 'Ошибка загрузки' });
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

  if (error) {
    return (
      <div className="pf-panel" style={{ padding: 24 }}>
        {error.notFound ? (
          <EmptyState type="nothing-found" title="Заявка не найдена" description={`Заявки ${id} нет или она удалена.`} actionLabel="К очереди" onAction={() => navigate('/reviewer')} />
        ) : (
          <Alert autoCloseDelay={null} variant="error" title="Не удалось загрузить заявку" fullWidth actionButtonText="Повторить" actionButtonHandler={load}>{error.text}</Alert>
        )}
      </div>
    );
  }

  if (!detail) {
    return (
      <>
        <PageHeader title={id} breadcrumbs={[{ title: 'Очередь проверки', link: '/reviewer' }, { title: id }]} />
        <PageSkeleton />
      </>
    );
  }

  const s = detail.submission;
  const version = s.versions[s.versions.length - 1]?.version ?? '—';
  const live = s.status === 'auto_check' || run?.state === 'running';
  const findingsBy = (svc: ServiceKind) => run?.findings.filter((f) => f.service === svc).length ?? 0;

  return (
    <div data-pw="reviewer-workspace">
      <PageHeader
        breadcrumbs={[{ title: 'Очередь проверки', link: '/reviewer' }, { title: `${s.appName} ${version}` }]}
        title={s.appName}
        titleAddon={<><StatusTag status={s.status} size="md" /><OfflineBadge /></>}
        actions={run && run.state === 'done' ? (
          <div className="rv-slide-actions" data-pw="slide-actions">
            <span className="rv-slide-actions__label">Для презентации</span>
            <Button size="s" view="neutralFilledSecondary" onClick={() => window.open(`/reviewer/submissions/${s.id}/showcase`, '_blank')}>Обзор</Button>
            <Button size="s" view="neutralFilledSecondary" onClick={() => window.open(`/reviewer/submissions/${s.id}/slide/security`, '_blank')}>ИБ</Button>
            <Button size="s" view="neutralFilledSecondary" onClick={() => window.open(`/reviewer/submissions/${s.id}/slide/qa`, '_blank')}>QA</Button>
          </div>
        ) : undefined}
        subtitle={
          <span className="rv-subtitle">
            <span>{s.partnerName}</span>
            <span className="rv-subtitle__sep" />
            <span>Версия <b>{version}</b></span>
            <span className="rv-subtitle__sep" />
            <span className="rv-subtitle__chip">{SOURCE_LABEL[s.sourceType]}</span>
            <span className="rv-subtitle__sep" />
            <span className="pf-mono rv-small">{s.id}</span>
            <span className="rv-subtitle__sep" />
            <span>обновлена {formatDate(s.updatedAt)}</span>
          </span>
        }
      />

      <div className="rv-work">
        <div className="rv-work__main">
          <StatusTrack submission={s} run={run} />
          {live && run ? (
            <>
              <Passport submission={s} />
              <RunLiveView runId={run.id} fetchRun={reviewerData.getRun} onDone={() => { setTimeout(load, 300); }} />
            </>
          ) : !run ? (
            <>
              <Passport submission={s} />
              <div className="pf-panel"><EmptyState title="Прогона ещё нет" description="Автопроверка не запускалась для этой заявки." /></div>
            </>
          ) : (
            <>
              <VerdictBanner
                verdict={run.verdict}
                counts={run.counts}
                eyebrow={`Вердикт платформы · прогон №${run.number} · версия ${run.version} · ${formatDate(run.finishedAt ?? run.startedAt)}`}
                text={verdictText(run, s.status)}
              />
              <ServiceStatusPair run={run} onOpen={(svc) => { setTab(svc); setTimeout(() => document.getElementById('rv-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }} />
              <RulesLegend />
              {diff && prevRun && <RunComparison diff={diff} prevNumber={prevRun.number} prevVersion={prevRun.version} onOpen={openFinding} />}
              <Passport submission={s} />

              <div className="rv-tabs" id="rv-tabs">
                <Tabs
                  tabs={[
                    { id: 'summary', title: 'Сводка' },
                    { id: 'security', title: 'Безопасность (ИБ)', counter: findingsBy('security') || undefined },
                    { id: 'qa', title: 'QA', counter: findingsBy('qa') || undefined },
                    { id: 'evidence', title: 'Доказательства', counter: run.findings.reduce((n, f) => n + f.evidence.length, 0) || undefined },
                    { id: 'history', title: 'История', counter: detail.runs.length > 1 ? detail.runs.length : undefined },
                  ]}
                  selectedId={tab}
                  onChange={(t: string | number) => { setFocus(null); setTab(t as WorkTab); }}
                  truncateText={false}
                />
              </div>

              <div className="rv-tab-body">
                {tab === 'summary' && <SummaryTab run={run} onOpenFinding={openFinding} onOpenService={(svc) => setTab(svc)} />}
                {(tab === 'security' || tab === 'qa') && (
                  <ServiceTab
                    key={tab}
                    run={run}
                    service={tab}
                    notes={notes}
                    onNote={(fid, v) => setNotes((n) => ({ ...n, [fid]: v }))}
                    focusFindingId={focus}
                  />
                )}
                {tab === 'evidence' && <EvidenceTab run={run} onOpenFinding={openFinding} />}
                {tab === 'history' && <HistoryTab detail={detail} run={run} />}
              </div>
            </>
          )}
        </div>

        <div className="rv-work__side">
          <DecisionPanel submission={s} run={run} notes={notes} onDecided={load} />
        </div>
      </div>
    </div>
  );
}
