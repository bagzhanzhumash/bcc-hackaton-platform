import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, FileText, Globe, Package } from 'lucide-react';
import { DEMO_PARTNER, PERMISSION_LABEL, type PartnerReport, type SubmissionDetail } from '@preflight/shared';
import { ApiError, api, errorMessage } from '../../api/client';
import {
  Button, Callout, DataList, EmptyState, LiveRun, PLATFORM_LABEL, PageHeader, PageSkeleton, Panel, Skeleton, StatusBadge, cn, formatDate, toast,
} from '../../components';
import { CATEGORY_LABEL, SOURCE_LABEL } from '../labels';
import { AppMark } from '../ui';
import { StatusPath } from './StatusPath';
import { RunsHistory, StatusHistory } from './History';
import { ResubmitModal } from './ResubmitModal';
import { ApprovedView, ChangesRequestedView, InReviewView, RejectedView } from './views';

/** Прогон для партнёра: без внутренних заметок банка. */
const fetchPartnerRun = (runId: string) => api.getRun(runId, DEMO_PARTNER);

const REPORT_STATUSES = new Set(['in_review', 'changes_requested', 'approved', 'published', 'rejected']);

export default function SubmissionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [report, setReport] = useState<PartnerReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [runFinished, setRunFinished] = useState(false);
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showChecks, setShowChecks] = useState(false);
  const [fixedTitles, setFixedTitles] = useState<string[]>([]);
  const fixedRef = useRef<string[]>([]);

  const load = useCallback(async () => {
    try {
      const d = await api.getSubmission(id, DEMO_PARTNER);
      setDetail(d);
      setError(null);
      if (REPORT_STATUSES.has(d.submission.status)) {
        try {
          setReport(await api.getPartnerReport(id, DEMO_PARTNER));
          setReportError(null);
        } catch (e) {
          setReport(null);
          setReportError(errorMessage(e, 'Отчёт недоступен'));
        }
      } else {
        setReport(null);
      }
    } catch (e) {
      setError({ status: e instanceof ApiError ? e.status : undefined, message: errorMessage(e) });
    }
  }, [id]);

  useEffect(() => {
    setDetail(null);
    setReport(null);
    setRunFinished(false);
    load();
  }, [load]);

  const status = detail?.submission.status;

  // Прогон завершился, а статус ещё «Автопроверка» — опрашиваем, пока платформа не передаст заявку на ревью.
  useEffect(() => {
    if (!runFinished || status !== 'auto_check') return;
    const t = window.setInterval(load, 1500);
    return () => window.clearInterval(t);
  }, [runFinished, status, load]);

  // Ссылка из списка «Подать исправленную версию» открывает окно сразу.
  useEffect(() => {
    if (searchParams.get('resubmit') === '1' && status === 'changes_requested') {
      openResubmit();
      const next = new URLSearchParams(searchParams);
      next.delete('resubmit');
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, status, setSearchParams]);

  const openResubmit = () => {
    setFixedTitles(fixedRef.current);
    setResubmitOpen(true);
  };

  if (error) {
    return (
      <div>
        <PageHeader title="Заявка" breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: id }]} />
        {error.status === 404 ? (
          <div className="panel">
            <EmptyState type="nothing-found" title="Заявка не найдена" description={`Заявки ${id} нет среди ваших. Возможно, демо-данные были сброшены.`}
              actionLabel="К моим заявкам" onAction={() => navigate('/partner')} />
          </div>
        ) : (
          <div className="panel">
            <EmptyState type="error" title="Не удалось загрузить заявку" description={error.message}
              actionLabel="Повторить" onAction={() => { setError(null); load(); }} />
          </div>
        )}
      </div>
    );
  }

  if (!detail) return <PageSkeleton panels={3} />;

  const { submission, runs, currentRun } = detail;
  const current = submission.versions[submission.versions.length - 1];
  const runId = currentRun?.id ?? current?.runId;
  const isH5 = submission.sourceType === 'h5';
  const source = isH5 ? submission.h5Url ?? '' : submission.mpaasAppId ?? '—';

  const onResubmitted = () => {
    setResubmitOpen(false);
    setRunFinished(false);
    setShowChecks(false);
    toast.success('Новая версия отправлена', { description: 'Автопроверка началась' });
    load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const publish = async () => {
    setPublishing(true);
    try {
      await api.publish(submission.id);
      toast.success('Опубликовано', { description: `${submission.appName} появилось в каталоге супераппа` });
      await load();
    } catch (e) {
      toast.error('Не удалось опубликовать', { description: errorMessage(e) });
    } finally {
      setPublishing(false);
    }
  };

  const runChecksSlot = runId ? (
    <section className="print:hidden">
      <Button variant="secondary" onClick={() => setShowChecks((v) => !v)} aria-expanded={showChecks} data-pw="toggle-checks"
        iconRight={<ChevronDown size={16} className={cn('transition-transform duration-200', showChecks && 'rotate-180')} />}>
        {showChecks ? 'Скрыть ход прогона' : 'Показать все проверки прогона'}
      </Button>
      {showChecks && <div className="mt-5"><LiveRun runId={runId} showVerdict={false} fetchRun={fetchPartnerRun} /></div>}
    </section>
  ) : null;

  return (
    <div data-pw="partner-submission" data-status={status}>
      <PageHeader
        title={
          <span className="flex items-center gap-4">
            <AppMark name={submission.appName} size={44} />
            {submission.appName}
          </span>
        }
        titleAddon={<StatusBadge status={submission.status} size="md" />}
        breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: `${submission.appName} ${current?.version ?? ''}`.trim() }]}
        meta={
          <>
            <span>Версия <b className="font-mono font-semibold text-ink">{current?.version ?? '—'}</b></span>
            <span className="font-mono">{submission.id}</span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {isH5 ? <Globe size={14} /> : <Package size={14} />}
              {SOURCE_LABEL[submission.sourceType]}
              <span className="max-w-[320px] truncate font-mono text-xs">{source}</span>
            </span>
          </>
        }
      />

      <div className="space-y-6">
        <StatusPath submission={submission} />

        {status === 'draft' && (
          <Callout tone="info" title="Заявка ещё не отправлена">Черновики заполняются в мастере подачи.</Callout>
        )}

        {status === 'auto_check' && (
          <div className="space-y-5">
            {runFinished ? (
              <Callout tone="ok" title="Автопроверка завершена — заявка передана на ревью банка" data-pw="handed-to-review">Обновляем статус…</Callout>
            ) : (
              <Callout tone="info" title="Идёт автопроверка" data-pw="auto-check-note">
                Сервисы ИБ и QA проверяют версию {current?.version}. Обычно это занимает 15–20 минут; в демо проверка ускорена.
                Страницу можно закрыть — статус обновится в «Моих заявках».
              </Callout>
            )}
            {runId ? (
              <LiveRun runId={runId} fetchRun={fetchPartnerRun} onDone={() => { setRunFinished(true); load(); }} />
            ) : (
              <Skeleton className="h-[320px] rounded-lg" />
            )}
          </div>
        )}

        {status && REPORT_STATUSES.has(status) && reportError && !report && (
          <Callout tone="warning" title="Отчёт временно недоступен" actions={<Button size="sm" onClick={load}>Повторить</Button>}>
            Статус заявки актуален, но подробности загрузить не удалось. {reportError}
          </Callout>
        )}

        {status === 'in_review' && <InReviewView report={report} runSlot={runChecksSlot} />}

        {status === 'changes_requested' && report && (
          <ChangesRequestedView
            report={report}
            submission={submission}
            onResubmit={openResubmit}
            onPrint={() => window.print()}
            onCheckedChange={(t) => { fixedRef.current = t; }}
          />
        )}

        {status === 'rejected' && <RejectedView report={report} submission={submission} />}

        {(status === 'approved' || status === 'published') && (
          <ApprovedView report={report} submission={submission} onPublish={publish} publishing={publishing} />
        )}

        <div className={cn('grid items-start gap-6 pt-4 print:hidden', status === 'rejected' ? 'lg:grid-cols-2' : 'lg:grid-cols-3')}>
          <Panel title="О заявке" icon={<FileText size={18} />} data-pw="submission-about">
            <DataList
              columns={1}
              items={[
                { label: 'Категория', value: CATEGORY_LABEL[submission.category] },
                { label: 'Профили', value: submission.platforms.map((p) => PLATFORM_LABEL[p]).join(', ') || '—' },
                { label: 'Разрешения', value: submission.permissions.map((p) => PERMISSION_LABEL[p]).join(', ') || 'Не запрашиваются' },
                { label: 'Тестовые клиенты', value: submission.testClients.map((c) => `${c.label}: ${c.login}`).join(', ') || '—' },
                { label: 'Ответственный', value: submission.partnerContact },
                { label: 'Создана', value: formatDate(submission.createdAt) },
                ...(current?.changelog ? [{ label: `Что изменилось в ${current.version}`, value: <span className="whitespace-pre-line text-base">{current.changelog}</span> }] : []),
              ]}
            />
          </Panel>
          {/* При окончательном отказе технические детали не показываем. */}
          {status !== 'rejected' && <RunsHistory runs={runs} currentRunId={runId} />}
          <StatusHistory history={submission.history} />
        </div>
      </div>

      {status === 'changes_requested' && (
        <ResubmitModal
          open={resubmitOpen}
          onClose={() => setResubmitOpen(false)}
          submissionId={submission.id}
          currentVersion={current?.version ?? '1.0.0'}
          fixedTitles={fixedTitles}
          totalMustFix={report?.mustFix.length ?? 0}
          onDone={onResubmitted}
        />
      )}
    </div>
  );
}
