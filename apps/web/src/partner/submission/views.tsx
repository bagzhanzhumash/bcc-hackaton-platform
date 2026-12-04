import { useEffect, useState, type ReactNode } from 'react';
import { Accordion, Alert, Button, Checkbox, ProgressBar } from 'bcc-design';
import { VERDICT_LABEL, type PartnerFinding, type PartnerReport, type Submission } from '@preflight/shared';
import {
  FindingCard, FindingsBySeverity, SeverityTag, VerdictBanner, formatDate, plural,
  IconAlert, IconBlock, IconCheckCircle, IconClock, IconInfo,
} from '../../components';
import { PARTNER_SUPPORT_EMAIL } from '../labels';
import { fixChecklistKey, readJson, writeJson } from '../storage';
import { lastEvent } from './StatusPath';

function daysLeft(iso?: string): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
}

function DeadlineText({ iso, prefix }: { iso?: string; prefix: string }) {
  const d = daysLeft(iso);
  if (d === null) return null;
  const tail = d < 0 ? 'срок прошёл' : d === 0 ? 'сегодня' : `осталось ${d} ${plural(d, ['день', 'дня', 'дней'])}`;
  return (
    <span className={`pp-deadline ${d !== null && d <= 2 ? 'pp-deadline--urgent' : ''}`}>
      <IconClock size={16} />
      {prefix} {formatDate(iso, { time: false })} · {tail}
    </span>
  );
}

function scrollToFinding(id: string) {
  document.getElementById(`finding-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function AcceptedRisks({ risks, intro }: { risks: PartnerReport['acceptedRisks']; intro: ReactNode }) {
  if (!risks.length) return null;
  return (
    <section className="pf-panel pp-section" data-pw="accepted-risks">
      <h3 className="pp-panel-title">Принятые риски · {risks.length}</h3>
      <p className="pf-muted pp-section__intro">{intro}</p>
      <ul className="pp-risks">
        {risks.map((r) => (
          <li key={r.findingId} className="pp-risk">
            <div className="pp-row-between">
              <span className="pp-risk__title">{r.title}</span>
              <DeadlineText iso={r.fixDeadline} prefix="Исправить до" />
            </div>
            {r.justification && <p className="pp-risk__text"><span className="pf-muted">Комментарий банка: </span>{r.justification}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function LaterFindings({ findings, title }: { findings: PartnerFinding[]; title: string }) {
  if (!findings.length) return null;
  return (
    <section className="pp-later" data-pw="can-fix-later">
      <Accordion
        items={[{
          id: 'later',
          title: `${title} · ${findings.length}`,
          detail: (
            <div className="pf-stack" style={{ paddingTop: 8 }}>
              <p className="pf-muted pp-small" style={{ margin: 0 }}>Публикацию это не блокирует. Исправьте в одной из следующих версий.</p>
              {findings.map((f) => <FindingCard key={f.id} finding={f} audience="partner" collapsible defaultExpanded={false} />)}
            </div>
          ),
        }]}
      />
      {/* Для печати отчёта: аккордеон свёрнут, поэтому дублируем список заголовков. */}
      <ul className="pp-print-only">
        {findings.map((f) => <li key={f.id}>{f.title}</li>)}
      </ul>
    </section>
  );
}

// ───────────── На ревью ─────────────

export function InReviewView({ report, runSlot }: { report: PartnerReport | null; runSlot: ReactNode }) {
  const findings = report ? [...report.mustFix, ...report.canFixLater] : [];
  return (
    <div className="pf-stack pp-gap-24">
      <VerdictBanner
        verdict={report?.verdict}
        counts={report?.counts}
        eyebrow={report ? `Автопроверка завершена · прогон №${report.runNumber} · версия ${report.version}` : undefined}
        text="Заявка передана на ревью банка. Проверяющий изучает результаты автопроверки и примет решение — обычно в течение 1–2 рабочих дней."
      />
      {findings.length > 0 && (
        <Alert autoCloseDelay={null} variant="info" title="Можно начать исправлять заранее" fullWidth disableTruncate>
          Ниже — что нашла автопроверка. Окончательный список замечаний пришлёт проверяющий вместе с решением.
        </Alert>
      )}
      {report && (
        <FindingsBySeverity
          findings={findings}
          audience="partner"
          collapsibleCards
          emptyTitle="Автопроверка не нашла проблем"
          emptyDescription="Осталось дождаться решения проверяющего."
        />
      )}
      {runSlot}
    </div>
  );
}

// ───────────── На доработке ─────────────

export function ChangesRequestedView({
  report,
  submission,
  onResubmit,
  onPrint,
  onCheckedChange,
}: {
  report: PartnerReport;
  submission: Submission;
  onResubmit: () => void;
  onPrint: () => void;
  onCheckedChange: (fixedTitles: string[]) => void;
}) {
  const key = fixChecklistKey(report.submissionId, report.runNumber);
  const [checked, setChecked] = useState<Record<string, boolean>>(() => readJson<Record<string, boolean>>(key) ?? {});
  const doneCount = report.mustFix.filter((f) => checked[f.id]).length;
  const total = report.mustFix.length;
  const decidedAt = submission.decision?.decidedAt ?? lastEvent(submission.history, 'changes_requested')?.at;

  useEffect(() => {
    writeJson(key, checked);
    onCheckedChange(report.mustFix.filter((f) => checked[f.id]).map((f) => f.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked]);

  const toggle = (id: string, value: boolean) => setChecked((prev) => ({ ...prev, [id]: value }));
  const counts = report.counts;

  return (
    <div className="pf-stack pp-gap-24">
      <section className="pp-report-banner" data-pw="changes-banner">
        <div className="pp-report-banner__icon"><IconAlert size={28} /></div>
        <div className="pp-report-banner__body">
          <p className="pp-eyebrow">Отчёт о доработке · прогон №{report.runNumber} · версия {report.version}</p>
          <h2 className="pp-report-banner__title">Нужно доработать перед публикацией</h2>
          {report.comment && (
            <blockquote className="pp-quote" data-pw="reviewer-comment">
              <p className="pp-quote__text">{report.comment}</p>
              <footer className="pp-quote__by">Проверяющий банка{decidedAt ? ` · ${formatDate(decidedAt)}` : ''}</footer>
            </blockquote>
          )}
          <DeadlineText iso={report.resubmitDeadline} prefix="Подайте исправленную версию до" />
          {counts && (
            <div className="pf-row">
              <span className="pf-muted pp-small">Находки автопроверки:</span>
              {(['critical', 'high', 'medium', 'low'] as const).filter((s) => counts[s] > 0).map((s) => (
                <SeverityTag key={s} severity={s} size="sm" count={counts[s]} />
              ))}
            </div>
          )}
        </div>
        <div className="pp-report-banner__actions pp-no-print">
          <Button view="accentPrimary" size="m" onClick={onResubmit} data-pw="resubmit-open">Подать исправленную версию</Button>
          <Button view="neutralFilledSecondary" size="m" onClick={onPrint} data-pw="report-print">Скачать отчёт</Button>
        </div>
      </section>

      <div className="pp-report-layout">
        <div className="pf-stack pp-gap-24" style={{ minWidth: 0 }}>
          <section data-pw="must-fix">
            <div className="pp-block-head">
              <h2 className="pp-block-title"><IconBlock size={20} />Обязательно исправить · {total}</h2>
              <p className="pf-muted pp-block-sub">Без этого банк не сможет одобрить публикацию. К каждой находке — доказательства и как исправить.</p>
            </div>
            {total === 0 ? (
              <Alert autoCloseDelay={null} variant="success" title="Обязательных исправлений нет" fullWidth disableTruncate>
                Учтите комментарий проверяющего и подайте новую версию.
              </Alert>
            ) : (
              <div className="pf-stack">
                {report.mustFix.map((f) => (
                  <FindingCard
                    key={f.id}
                    finding={f}
                    audience="partner"
                    className={checked[f.id] ? 'pp-finding--fixed' : undefined}
                    footer={
                      <div className={`pp-fix-toggle ${checked[f.id] ? 'pp-fix-toggle--on' : ''}`}>
                        <Checkbox
                          checked={Boolean(checked[f.id])}
                          onChange={(_, { checked: v }) => toggle(f.id, v)}
                          label="Исправлено в новой версии"
                          data-pw={`fixed-${f.id}`}
                        />
                      </div>
                    }
                  />
                ))}
              </div>
            )}
          </section>

          <LaterFindings findings={report.canFixLater} title="Можно исправить позже" />

          <AcceptedRisks
            risks={report.acceptedRisks}
            intro="Эти замечания банк согласился временно принять. Их нужно исправить до указанного срока."
          />
        </div>

        <aside className="pp-report-aside pp-no-print" aria-label="Чек-лист исправлений">
          <div className="pf-panel pp-checklist-panel" data-pw="fix-checklist">
            <h3 className="pp-panel-title">Чек-лист исправлений</h3>
            <ProgressBar
              progress={total ? Math.round((doneCount / total) * 100) : 100}
              type={doneCount === total ? 'success' : 'info'}
              title="Готово"
              valueDisplay={`${doneCount} из ${total}`}
            />
            <ul className="pp-fixlist">
              {report.mustFix.map((f) => (
                <li key={f.id} className={`pp-fixlist__item ${checked[f.id] ? 'pp-fixlist__item--done' : ''}`}>
                  <Checkbox
                    checked={Boolean(checked[f.id])}
                    onChange={(_, { checked: v }) => toggle(f.id, v)}
                    aria-label={`Исправлено: ${f.title}`}
                  />
                  <button type="button" className="pp-fixlist__link" onClick={() => scrollToFinding(f.id)}>
                    <SeverityTag severity={f.severity} size="sm" />
                    <span>{f.title}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="pf-muted pp-small" style={{ margin: 0 }}>Отметки видны только вам и хранятся в этом браузере.</p>
            <Button view="accentPrimary" size="m" fullWidth onClick={onResubmit}>Подать исправленную версию</Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

// ───────────── Отклонена ─────────────

export function RejectedView({ report, submission }: { report: PartnerReport | null; submission: Submission }) {
  const reason = report?.reasonLabel;
  const comment = report?.comment;
  const decidedAt = submission.decision?.decidedAt ?? lastEvent(submission.history, 'rejected')?.at;
  return (
    <div className="pf-stack pp-gap-24">
      <section className="pp-final pp-final--rejected" data-pw="rejected-view">
        <div className="pp-final__icon"><IconBlock size={30} /></div>
        <div>
          <p className="pp-eyebrow">Решение банка{decidedAt ? ` · ${formatDate(decidedAt)}` : ''}</p>
          <h2 className="pp-final__title">Заявка отклонена</h2>
          {reason && <p className="pp-final__reason">Причина: <strong>{reason}</strong></p>}
          {comment && <p className="pp-final__text">{comment}</p>}
        </div>
      </section>

      <section className="pf-panel pp-section">
        <h3 className="pp-panel-title">Что дальше</h3>
        <ul className="pp-next">
          <li><IconInfo size={18} /><span>Решение окончательное: эту заявку нельзя подать повторно.</span></li>
          <li>
            <IconInfo size={18} />
            <span>
              Если нужны разъяснения или вы не согласны с решением, напишите в поддержку партнёров:{' '}
              <a href={`mailto:${PARTNER_SUPPORT_EMAIL}?subject=${encodeURIComponent(`Заявка ${submission.id}`)}`}>{PARTNER_SUPPORT_EMAIL}</a>.
              Укажите номер заявки {submission.id}.
            </span>
          </li>
          <li><IconInfo size={18} /><span>Когда причина будет устранена, мини-приложение можно подать новой заявкой.</span></li>
        </ul>
      </section>
    </div>
  );
}

// ───────────── Одобрена / опубликована ─────────────

export function ApprovedView({
  report,
  submission,
  onPublish,
  publishing,
}: {
  report: PartnerReport | null;
  submission: Submission;
  onPublish: () => void;
  publishing: boolean;
}) {
  const published = submission.status === 'published';
  const at = published ? lastEvent(submission.history, 'published')?.at : submission.decision?.decidedAt ?? lastEvent(submission.history, 'approved')?.at;
  return (
    <div className="pf-stack pp-gap-24">
      <section className="pp-final pp-final--success" data-pw={published ? 'published-view' : 'approved-view'}>
        <div className="pp-final__icon"><IconCheckCircle size={30} /></div>
        <div>
          <p className="pp-eyebrow">
            {published ? 'Опубликована' : 'Решение банка'}{at ? ` · ${formatDate(at)}` : ''}
            {report?.verdict ? ` · автопроверка: ${VERDICT_LABEL[report.verdict].toLowerCase()}` : ''}
          </p>
          <h2 className="pp-final__title">
            {published ? `${submission.appName} доступно клиентам` : 'Заявка одобрена'}
          </h2>
          <p className="pp-final__text">
            {published
              ? 'Мини-приложение опубликовано в каталоге супераппа BCC. Новые версии подавайте через новую заявку.'
              : 'Банк разрешил публикацию. Опубликуйте, когда будете готовы: мини-приложение появится в каталоге супераппа.'}
          </p>
          {report?.comment && (
            <blockquote className="pp-quote pp-quote--success">
              <p className="pp-quote__text">{report.comment}</p>
              <footer className="pp-quote__by">Проверяющий банка</footer>
            </blockquote>
          )}
        </div>
        {!published && (
          <div className="pp-final__actions">
            <Button view="accentPrimary" size="l" loading={publishing} onClick={onPublish} data-pw="publish">Опубликовать</Button>
          </div>
        )}
      </section>

      {report && (
        <AcceptedRisks
          risks={report.acceptedRisks}
          intro="Банк одобрил публикацию с условием: исправить эти замечания до указанного срока. Иначе приложение могут снять с публикации."
        />
      )}
      {report && (
        <LaterFindings
          // Находки с принятым риском уже показаны выше — не дублируем.
          findings={[...report.mustFix, ...report.canFixLater].filter((f) => !report.acceptedRisks.some((r) => r.findingId === f.id))}
          title="Рекомендации на следующие версии"
        />
      )}
    </div>
  );
}
