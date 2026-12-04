import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Skeleton, useSnackbar } from 'bcc-design';
import { DEMO_PARTNER, PERMISSION_LABEL, type PartnerReport, type SubmissionDetail } from '@preflight/shared';
import { ApiError, api } from '../../api/client';
import { EmptyState, PageHeader, PLATFORM_LABEL, RunLiveView, StatusTag, formatDate } from '../../components';
import { CATEGORY_LABEL, SOURCE_LABEL } from '../labels';
import { StatusPath } from './StatusPath';
import { RunsHistory, StatusHistory } from './History';
import { ResubmitModal } from './ResubmitModal';
import { ApprovedView, ChangesRequestedView, InReviewView, RejectedView } from './views';

/** Прогон для партнёра: без внутренних заметок банка. */
const fetchPartnerRun = (runId: string) => api.getRun(runId, DEMO_PARTNER);

const REPORT_STATUSES = new Set(['in_review', 'changes_requested', 'approved', 'published', 'rejected']);

function PageSkeleton() {
  return (
    <div className="pf-stack pp-gap-24" aria-busy="true" aria-label="Загрузка заявки">
      <Skeleton visible br={12} style={{ height: 64, maxWidth: 520 }} />
      <Skeleton visible br={16} style={{ height: 96 }} />
      <Skeleton visible br={16} style={{ height: 180 }} />
      <Skeleton visible br={16} style={{ height: 320 }} />
    </div>
  );
}

export default function SubmissionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const snackbar = useSnackbar();
  const [searchParams, setSearchParams] = useSearchParams();
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [report, setReport] = useState<PartnerReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [runFinished, setRunFinished] = useState(false);
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showChecks, setShowChecks] = useState(false);
  const fixedTitles = useRef<string[]>([]);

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
          setReportError(e instanceof Error ? e.message : 'Отчёт недоступен');
        }
      } else {
        setReport(null);
      }
    } catch (e) {
      setError({ status: e instanceof ApiError ? e.status : undefined, message: e instanceof Error ? e.message : 'Неизвестная ошибка' });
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

  // Ссылка из списка «Подать исправленную версию» открывает модалку сразу.
  useEffect(() => {
    if (searchParams.get('resubmit') === '1' && status === 'changes_requested') {
      setResubmitOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('resubmit');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, status, setSearchParams]);

  if (error) {
    return (
      <div className="pp-page">
        <PageHeader title="Заявка" breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: id }]} />
        {error.status === 404 ? (
          <div className="pf-panel">
            <EmptyState type="nothing-found" title="Заявка не найдена" description={`Заявки ${id} нет среди ваших. Возможно, демо-данные были сброшены.`}
              actionLabel="К моим заявкам" onAction={() => navigate('/partner')} />
          </div>
        ) : (
          <Alert autoCloseDelay={null} variant="error" title="Не удалось загрузить заявку" fullWidth disableTruncate actionButtonText="Повторить" actionButtonHandler={() => { setError(null); load(); }}>
            Проверьте соединение и попробуйте ещё раз. ({error.message})
          </Alert>
        )}
      </div>
    );
  }

  if (!detail) return <div className="pp-page"><PageSkeleton /></div>;

  const { submission, runs, currentRun } = detail;
  const current = submission.versions[submission.versions.length - 1];
  const runId = currentRun?.id ?? current?.runId;
  const source = submission.sourceType === 'h5' ? submission.h5Url ?? '' : `ID ${submission.mpaasAppId ?? '—'}`;

  const onResubmitted = () => {
    setResubmitOpen(false);
    setRunFinished(false);
    setShowChecks(false);
    snackbar?.default({ title: 'Новая версия отправлена', description: 'Автопроверка началась' });
    load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const publish = async () => {
    setPublishing(true);
    try {
      await api.publish(submission.id);
      snackbar?.default({ title: 'Опубликовано', description: `${submission.appName} появилось в каталоге супераппа` });
      await load();
    } catch (e) {
      snackbar?.destructive({ title: 'Не удалось опубликовать', description: e instanceof Error ? e.message : undefined });
    } finally {
      setPublishing(false);
    }
  };

  const runChecksSlot = runId ? (
    <section className="pp-no-print">
      <Button view="link" size="s" onClick={() => setShowChecks((v) => !v)} data-pw="toggle-checks">
        {showChecks ? 'Скрыть ход прогона' : 'Показать все проверки прогона'}
      </Button>
      {showChecks && <div style={{ marginTop: 16 }}><RunLiveView runId={runId} showVerdict={false} fetchRun={fetchPartnerRun} /></div>}
    </section>
  ) : null;

  return (
    <div className="pp-page pp-print-root" data-pw="partner-submission" data-status={status}>
      <PageHeader
        title={submission.appName}
        titleAddon={<StatusTag status={submission.status} size="md" />}
        subtitle={<>Версия {current?.version ?? '—'} · {submission.id} · {SOURCE_LABEL[submission.sourceType]} <span className="pf-mono pp-subtle">{source}</span></>}
        breadcrumbs={[{ title: 'Мои заявки', link: '/partner' }, { title: `${submission.appName} ${current?.version ?? ''}`.trim() }]}
      />

      <StatusPath submission={submission} />

      <div className="pp-content">
        {status === 'draft' && (
          <Alert autoCloseDelay={null} variant="info" title="Заявка ещё не отправлена" fullWidth disableTruncate>
            Черновики заполняются в мастере подачи.
          </Alert>
        )}

        {status === 'auto_check' && (
          <div className="pf-stack pp-gap-24">
            {runFinished ? (
              <Alert autoCloseDelay={null} variant="success" title="Автопроверка завершена — заявка передана на ревью банка" fullWidth disableTruncate data-pw="handed-to-review">
                Обновляем статус…
              </Alert>
            ) : (
              <Alert autoCloseDelay={null} variant="info" title="Идёт автопроверка" fullWidth disableTruncate data-pw="auto-check-note">
                Сервисы ИБ и QA проверяют версию {current?.version}. Обычно это занимает 15–20 минут; в демо проверка ускорена.
                Страницу можно закрыть — статус обновится в «Моих заявках».
              </Alert>
            )}
            {runId ? (
              <RunLiveView runId={runId} fetchRun={fetchPartnerRun} onDone={() => { setRunFinished(true); load(); }} />
            ) : (
              <Skeleton visible br={16} style={{ height: 320 }} />
            )}
          </div>
        )}

        {status && REPORT_STATUSES.has(status) && reportError && !report && (
          <Alert autoCloseDelay={null} variant="warning" title="Отчёт временно недоступен" fullWidth disableTruncate actionButtonText="Повторить" actionButtonHandler={load}>
            Статус заявки актуален, но подробности загрузить не удалось. ({reportError})
          </Alert>
        )}

        {status === 'in_review' && <InReviewView report={report} runSlot={runChecksSlot} />}

        {status === 'changes_requested' && report && (
          <ChangesRequestedView
            report={report}
            submission={submission}
            onResubmit={() => setResubmitOpen(true)}
            onPrint={() => window.print()}
            onCheckedChange={(t) => { fixedTitles.current = t; }}
          />
        )}

        {status === 'rejected' && <RejectedView report={report} submission={submission} />}

        {(status === 'approved' || status === 'published') && (
          <ApprovedView report={report} submission={submission} onPublish={publish} publishing={publishing} />
        )}
      </div>

      <div className="pp-bottom pp-no-print">
        <section className="pf-panel pp-side-panel" data-pw="submission-about">
          <h3 className="pp-panel-title">О заявке</h3>
          <dl className="pp-dl pp-dl--compact">
            <dt>Категория</dt><dd>{CATEGORY_LABEL[submission.category]}</dd>
            <dt>Профили</dt><dd>{submission.platforms.map((p) => PLATFORM_LABEL[p]).join(', ') || '—'}</dd>
            <dt>Разрешения</dt><dd>{submission.permissions.map((p) => PERMISSION_LABEL[p]).join(', ') || 'Не запрашиваются'}</dd>
            <dt>Тест-клиенты</dt><dd>{submission.testClients.map((c) => `${c.label}: ${c.login}`).join(', ') || '—'}</dd>
            <dt>Ответственный</dt><dd>{submission.partnerContact}</dd>
            <dt>Создана</dt><dd>{formatDate(submission.createdAt)}</dd>
          </dl>
          {current?.changelog && (
            <>
              <p className="pf-section-label" style={{ marginTop: 12 }}>Что изменилось в {current.version}</p>
              <p className="pp-pre pp-small" style={{ margin: 0 }}>{current.changelog}</p>
            </>
          )}
        </section>
        {/* При окончательном отказе технические детали не показываем. */}
        {status !== 'rejected' && <RunsHistory runs={runs} currentRunId={runId} />}
        <StatusHistory history={submission.history} />
      </div>

      {status === 'changes_requested' && (
        <ResubmitModal
          open={resubmitOpen}
          onClose={() => setResubmitOpen(false)}
          submissionId={submission.id}
          currentVersion={current?.version ?? '1.0.0'}
          fixedTitles={fixedTitles.current}
          onDone={onResubmitted}
        />
      )}
    </div>
  );
}
