import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck, Ban, ChevronDown, CircleCheckBig, ClipboardCheck, Hourglass, LifeBuoy, Mail, Printer, Quote, Rocket, RotateCcw, ShieldAlert, Store,
} from 'lucide-react';
import { SEVERITY_ORDER, VERDICT_LABEL, type PartnerFinding, type PartnerReport, type Submission } from '@preflight/shared';
import {
  Button, Callout, Checkbox, FindingCard, FindingsBySeverity, Progress, SEVERITY_ICON, SeverityBadge, VerdictHero, cn, countLabel, formatDate,
} from '../../components';
import { PARTNER_SUPPORT_EMAIL } from '../labels';
import { fixChecklistKey, readJson, writeJson } from '../storage';
import { CheckList, Deadline } from '../ui';
import { lastEvent } from './StatusPath';

function scrollToFinding(id: string) {
  document.getElementById(`finding-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Комментарий проверяющего — цитата с подписью. */
function ReviewerQuote({ text, at, tone = 'neutral', pw }: { text: string; at?: string; tone?: 'neutral' | 'ok' | 'board'; pw?: string }) {
  return (
    <figure
      className={cn(
        'relative rounded-md py-3 pl-11 pr-4',
        tone === 'board' ? 'bg-white/[0.06] ring-1 ring-inset ring-white/10' : tone === 'ok' ? 'bg-surface/80 ring-1 ring-ok/20' : 'bg-sunken ring-1 ring-line',
      )}
      data-pw={pw}
    >
      <Quote size={18} className={cn('absolute left-4 top-3.5', tone === 'board' ? 'text-beacon' : tone === 'ok' ? 'text-ok' : 'text-ink-3')} />
      <blockquote className={cn('max-w-[72ch] whitespace-pre-line text-md leading-6', tone === 'board' ? 'text-white' : 'text-ink')}>{text}</blockquote>
      <figcaption className={cn('mt-1.5 text-sm', tone === 'board' ? 'text-board-mute' : 'text-ink-3')}>
        Проверяющий банка{at ? `, ${formatDate(at)}` : ''}
      </figcaption>
    </figure>
  );
}

function AcceptedRisks({ risks, intro }: { risks: PartnerReport['acceptedRisks']; intro: ReactNode }) {
  if (!risks.length) return null;
  return (
    <section className="panel overflow-hidden" data-pw="accepted-risks">
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-high-soft text-high-ink"><ShieldAlert size={18} /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">Принятые риски <span className="tabular text-ink-3">{risks.length}</span></h3>
          <p className="mt-0.5 max-w-[72ch] text-sm text-ink-2">{intro}</p>
        </div>
      </header>
      <ul className="divide-y divide-line">
        {risks.map((r) => (
          <li key={r.findingId} className="space-y-2 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-md font-semibold">{r.title}</span>
              <Deadline iso={r.fixDeadline} prefix="Исправить до" />
            </div>
            {r.justification && <p className="text-base text-ink-2"><span className="text-ink-3">Комментарий банка: </span>{r.justification}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Находки, которые можно исправить позже: свёрнутая группа, раскрывается по клику. */
function LaterFindings({ findings, title, intro }: { findings: PartnerFinding[]; title: string; intro: string }) {
  const [open, setOpen] = useState(false);
  if (!findings.length) return null;
  const bySev = SEVERITY_ORDER.map((s) => ({ s, n: findings.filter((f) => f.severity === s).length })).filter((x) => x.n > 0);
  return (
    <section className="panel overflow-hidden" data-pw="can-fix-later">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-sunken print:hidden"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-ink/[0.06] text-ink-2"><ClipboardCheck size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-semibold">{title} <span className="tabular text-ink-3">{findings.length}</span></span>
          <span className="block text-sm text-ink-3">{intro}</span>
        </span>
        <span className="hidden items-center gap-1.5 sm:flex">
          {bySev.map(({ s, n }) => (
            <span key={s} className="tabular inline-flex items-center gap-1 rounded-xs bg-ink/[0.05] px-1.5 py-0.5 text-xs font-semibold text-ink-2" title={`${n}`}>
              {SEVERITY_ICON[s](12)}{n}
            </span>
          ))}
        </span>
        <ChevronDown size={18} className={cn('text-ink-3 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-4 border-t border-line bg-sunken/60 p-4">
              {findings.map((f) => <FindingCard key={f.id} finding={f} audience="partner" collapsible defaultExpanded={false} />)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Для печати: группа свёрнута, поэтому выводим список заголовков. */}
      <div className="hidden px-5 py-4 print:block">
        <p className="text-lg font-semibold">{title}</p>
        <ul className="mt-2 list-disc pl-5">{findings.map((f) => <li key={f.id}>{f.title}</li>)}</ul>
      </div>
    </section>
  );
}

// ───────────── На ревью ─────────────

export function InReviewView({ report, runSlot }: { report: PartnerReport | null; runSlot: ReactNode }) {
  const findings = report ? [...report.mustFix, ...report.canFixLater] : [];
  return (
    <div className="space-y-6">
      <VerdictHero
        verdict={report?.verdict}
        counts={report?.counts}
        eyebrow={report ? `Автопроверка завершена: прогон №${report.runNumber}, версия ${report.version}` : undefined}
        text="Заявка передана на ревью банка. Проверяющий изучает результаты автопроверки и примет решение — обычно в течение 1–2 рабочих дней."
      />
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel flex gap-3 p-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-medium-soft text-medium-ink"><Hourglass size={18} /></span>
          <div>
            <p className="text-md font-semibold">Сейчас ход за банком</p>
            <p className="mt-0.5 text-sm text-ink-2">Ничего делать не нужно. Когда проверяющий примет решение, статус заявки изменится.</p>
          </div>
        </div>
        {findings.length > 0 && (
          <div className="panel flex gap-3 p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-cobalt-soft text-cobalt"><RotateCcw size={18} /></span>
            <div>
              <p className="text-md font-semibold">Можно начать исправлять заранее</p>
              <p className="mt-0.5 text-sm text-ink-2">Ниже — что нашла автопроверка. Окончательный список замечаний пришлёт проверяющий вместе с решением.</p>
            </div>
          </div>
        )}
      </div>
      {report && (
        <section aria-label="Находки автопроверки">
          <h2 className="mb-4 text-2xl font-bold tracking-[-0.015em]">Что нашла автопроверка</h2>
          <FindingsBySeverity
            findings={findings}
            audience="partner"
            collapsibleCards
            emptyTitle="Автопроверка не нашла проблем"
            emptyDescription="Осталось дождаться решения проверяющего."
          />
        </section>
      )}
      {runSlot}
    </div>
  );
}

// ───────────── На доработке ─────────────

export function ChangesRequestedView({
  report, submission, onResubmit, onPrint, onCheckedChange,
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
  const allDone = doneCount === total;
  const decidedAt = submission.decision?.decidedAt ?? lastEvent(submission.history, 'changes_requested')?.at;
  const counts = report.counts;

  useEffect(() => {
    writeJson(key, checked);
    onCheckedChange(report.mustFix.filter((f) => checked[f.id]).map((f) => f.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked]);

  const toggle = (id: string, value: boolean) => setChecked((prev) => ({ ...prev, [id]: value }));

  return (
    <div className="space-y-6">
      {/* Печатаем только отчёт: каркас приложения скрываем. */}
      <style>{`@media print { aside.fixed, header.sticky { display: none !important; } #root > div { padding-left: 0 !important; } body { background: #fff; } }`}</style>

      <section className="relative overflow-hidden rounded-xl bg-board text-board-ink shadow-raised print:bg-white print:text-ink print:shadow-none" data-pw="changes-banner">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-high" />
        <div className="flex flex-col gap-5 px-5 pb-6 pt-7 md:flex-row md:items-start md:px-7">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-high text-white shadow-[0_0_32px_-6px_rgb(var(--c-high))] md:h-14 md:w-14">
            <RotateCcw size={26} />
          </span>
          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="text-sm font-medium text-board-mute">Отчёт о доработке: прогон №{report.runNumber}, версия {report.version}</p>
              <h2 className="mt-0.5 text-2xl font-bold tracking-[-0.02em] text-white md:text-3xl print:text-ink">Нужно доработать перед публикацией</h2>
            </div>
            {report.comment && <ReviewerQuote text={report.comment} at={decidedAt} tone="board" pw="reviewer-comment" />}
            <div className="flex flex-wrap items-center gap-3">
              <Deadline iso={report.resubmitDeadline} prefix="Подайте исправленную версию до" onDark />
              {counts && SEVERITY_ORDER.some((s) => counts[s] > 0) && (
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm text-board-mute">Находки автопроверки:</span>
                  {SEVERITY_ORDER.filter((s) => counts[s] > 0).map((s) => <SeverityBadge key={s} severity={s} size="sm" count={counts[s]} />)}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 md:flex-col print:hidden">
            <Button variant="primary" size="lg" onClick={onResubmit} data-pw="resubmit-open">Подать исправленную версию</Button>
            <Button variant="board" size="lg" className="bg-white/10 hover:bg-white/15" iconLeft={<Printer size={17} />} onClick={onPrint} data-pw="report-print">Скачать отчёт</Button>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <section data-pw="must-fix" aria-labelledby="must-fix-title">
            <div className="mb-4">
              <h2 id="must-fix-title" className="flex items-center gap-2.5 text-2xl font-bold tracking-[-0.015em]">
                Обязательно исправить
                <span className="tabular grid h-7 min-w-[28px] place-items-center rounded-sm bg-critical px-1.5 text-base font-bold text-white">{total}</span>
              </h2>
              <p className="mt-1 max-w-[72ch] text-base text-ink-2">Без этого банк не сможет одобрить публикацию. К каждой находке — доказательства и как исправить. Отмечайте исправленное, чтобы ничего не упустить.</p>
            </div>
            {total === 0 ? (
              <Callout tone="ok" title="Обязательных исправлений нет">Учтите комментарий проверяющего и подайте новую версию.</Callout>
            ) : (
              <div className="space-y-4">
                {report.mustFix.map((f) => (
                  <FindingCard
                    key={f.id}
                    finding={f}
                    audience="partner"
                    className={cn('transition-opacity', checked[f.id] && 'opacity-70')}
                    footer={
                      <div className={cn('-m-1 rounded-md p-1 print:hidden')}>
                        <Checkbox
                          checked={Boolean(checked[f.id])}
                          onCheckedChange={(v) => toggle(f.id, v)}
                          label={<span className={cn('font-semibold', checked[f.id] && 'text-ok-ink')}>Исправлено в новой версии</span>}
                          description={checked[f.id] ? 'Отметка попадёт в описание новой версии' : undefined}
                          data-pw={`fixed-${f.id}`}
                        />
                      </div>
                    }
                  />
                ))}
              </div>
            )}
          </section>

          <LaterFindings findings={report.canFixLater} title="Можно исправить позже" intro="Публикацию это не блокирует. Исправьте в одной из следующих версий." />

          <AcceptedRisks risks={report.acceptedRisks} intro="Эти замечания банк согласился временно принять. Их нужно исправить до указанного срока." />
        </div>

        <aside className="lg:sticky lg:top-24 print:hidden" aria-label="Чек-лист исправлений">
          <div className="panel space-y-4 p-5" data-pw="fix-checklist">
            <div>
              <h3 className="text-lg font-semibold">Чек-лист исправлений</h3>
              <div className="mt-3 flex items-baseline justify-between text-sm">
                <span className="text-ink-2">Готово</span>
                <span className="tabular font-semibold text-ink">{doneCount} из {total}</span>
              </div>
              <Progress className="mt-1.5" value={total ? (doneCount / total) * 100 : 100} tone={allDone ? 'ok' : 'cobalt'} label="Готовность исправлений" />
            </div>
            <ul className="-mx-2 space-y-0.5">
              {report.mustFix.map((f) => (
                <li key={f.id} className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-sunken">
                  <Checkbox checked={Boolean(checked[f.id])} onCheckedChange={(v) => toggle(f.id, v)} className="pt-px" aria-label={`Исправлено: ${f.title}`} />
                  <button type="button" onClick={() => scrollToFinding(f.id)} className="min-w-0 flex-1 text-left">
                    <span className={cn('flex items-start gap-1.5 text-sm leading-5', checked[f.id] ? 'text-ink-3 line-through' : 'text-ink hover:text-cobalt-ink')}>
                      <span className={cn('mt-0.5 shrink-0', f.severity === 'critical' ? 'text-critical' : f.severity === 'high' ? 'text-high' : 'text-medium-ink')}>
                        {SEVERITY_ICON[f.severity](14)}
                      </span>
                      {f.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <AnimatePresence initial={false} mode="wait">
              <motion.p
                key={allDone ? 'done' : 'todo'}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className={cn('rounded-md px-3 py-2 text-sm', allDone ? 'bg-ok-soft text-ok-ink' : 'bg-sunken text-ink-3')}
              >
                {allDone
                  ? 'Всё отмечено. Подайте исправленную версию — она сразу уйдёт на автопроверку.'
                  : `Осталось ${countLabel(total - doneCount, ['замечание', 'замечания', 'замечаний'])}. Отметки видны только вам и хранятся в этом браузере.`}
              </motion.p>
            </AnimatePresence>
            <Button variant={allDone ? 'primary' : 'secondary'} className="w-full" onClick={onResubmit}>Подать исправленную версию</Button>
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
  const mail = `mailto:${PARTNER_SUPPORT_EMAIL}?subject=${encodeURIComponent(`Заявка ${submission.id}`)}`;
  return (
    <div className="space-y-6">
      <section className="panel relative overflow-hidden" data-pw="rejected-view">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-critical" />
        <div className="flex flex-col gap-5 px-5 pb-6 pt-7 md:flex-row md:items-start md:px-7">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-critical-soft text-critical md:h-14 md:w-14"><Ban size={26} /></span>
          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <p className="text-sm font-medium text-ink-3">Решение банка{decidedAt ? `, ${formatDate(decidedAt)}` : ''}</p>
              <h2 className="mt-0.5 text-2xl font-bold tracking-[-0.02em] md:text-3xl">Заявка отклонена</h2>
            </div>
            {reason && (
              <div>
                <p className="text-sm text-ink-3">Причина</p>
                <p className="mt-0.5 text-lg font-semibold text-critical-ink">{reason}</p>
              </div>
            )}
            {comment && <ReviewerQuote text={comment} />}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <h3 className="text-lg font-semibold">Что дальше</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-md bg-sunken p-4">
            <Ban size={18} className="text-ink-2" />
            <p className="mt-2 text-base font-semibold">Решение окончательное</p>
            <p className="mt-0.5 text-sm text-ink-2">Эту заявку нельзя подать повторно.</p>
          </div>
          <div className="rounded-md bg-sunken p-4">
            <LifeBuoy size={18} className="text-ink-2" />
            <p className="mt-2 text-base font-semibold">Нужны разъяснения?</p>
            <p className="mt-0.5 text-sm text-ink-2">
              Если вы не согласны с решением, напишите в поддержку партнёров и укажите номер заявки <span className="font-mono text-xs">{submission.id}</span>.
            </p>
            <Button asChild variant="link" size="sm" className="mt-2">
              <a href={mail}><Mail size={14} />{PARTNER_SUPPORT_EMAIL}</a>
            </Button>
          </div>
          <div className="rounded-md bg-sunken p-4">
            <Store size={18} className="text-ink-2" />
            <p className="mt-2 text-base font-semibold">Новая заявка позже</p>
            <p className="mt-0.5 text-sm text-ink-2">Когда причина будет устранена, мини-приложение можно подать новой заявкой.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

// ───────────── Одобрена / опубликована ─────────────

export function ApprovedView({
  report, submission, onPublish, publishing,
}: { report: PartnerReport | null; submission: Submission; onPublish: () => void; publishing: boolean }) {
  const published = submission.status === 'published';
  const at = published ? lastEvent(submission.history, 'published')?.at : submission.decision?.decidedAt ?? lastEvent(submission.history, 'approved')?.at;
  const risks = report?.acceptedRisks ?? [];
  return (
    <div className="space-y-6">
      <motion.section
        key={published ? 'published' : 'approved'}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="panel relative overflow-hidden border-ok/30"
        data-pw={published ? 'published-view' : 'approved-view'}
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-ok" />
        <div className="flex flex-col gap-5 px-5 pb-6 pt-7 md:flex-row md:items-start md:px-7">
          <span className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-lg md:h-14 md:w-14', published ? 'bg-ok text-white' : 'bg-ok-soft text-ok')}>
            {published ? <BadgeCheck size={26} /> : <CircleCheckBig size={26} />}
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="text-sm font-medium text-ink-3">
                {published ? 'Опубликована' : 'Решение банка'}{at ? `, ${formatDate(at)}` : ''}
                {report?.verdict ? `. Автопроверка: ${VERDICT_LABEL[report.verdict].toLowerCase()}` : ''}
              </p>
              <h2 className="mt-0.5 text-2xl font-bold tracking-[-0.02em] md:text-3xl">
                {published ? `${submission.appName} доступно клиентам` : 'Заявка одобрена'}
              </h2>
              <p className="mt-1.5 max-w-[68ch] text-md text-ink-2">
                {published
                  ? 'Мини-приложение опубликовано в каталоге супераппа BCC. Новые версии подавайте через новую заявку.'
                  : 'Банк разрешил публикацию. Опубликуйте, когда будете готовы: мини-приложение появится в каталоге супераппа.'}
              </p>
            </div>
            {report?.comment && <ReviewerQuote text={report.comment} tone="ok" />}
            {!published && risks.length > 0 && (
              <p className="text-sm text-ink-2">
                Условие банка: {countLabel(risks.length, ['замечание', 'замечания', 'замечаний'])} нужно исправить до срока — список ниже.
              </p>
            )}
          </div>
          {!published && (
            <div className="shrink-0">
              <Button variant="primary" size="lg" iconLeft={<Rocket size={18} />} loading={publishing} onClick={onPublish} data-pw="publish">Опубликовать</Button>
            </div>
          )}
        </div>
        {published && (
          <div className="border-t border-line bg-sunken px-5 py-4 md:px-7">
            <CheckList
              items={[
                'Клиенты находят приложение в каталоге супераппа',
                risks.length ? 'Принятые риски нужно закрыть до указанных сроков, иначе приложение могут снять с публикации' : 'Обязательств перед банком по этой версии нет',
              ]}
            />
          </div>
        )}
      </motion.section>

      {report && (
        <AcceptedRisks
          risks={risks}
          intro="Банк одобрил публикацию с условием: исправить эти замечания до указанного срока. Иначе приложение могут снять с публикации."
        />
      )}
      {report && (
        <LaterFindings
          // Находки с принятым риском уже показаны выше — не дублируем.
          findings={[...report.mustFix, ...report.canFixLater].filter((f) => !risks.some((r) => r.findingId === f.id))}
          title="Рекомендации на следующие версии"
          intro="Публикацию это не блокирует. Исправьте в одной из следующих версий."
        />
      )}
    </div>
  );
}
