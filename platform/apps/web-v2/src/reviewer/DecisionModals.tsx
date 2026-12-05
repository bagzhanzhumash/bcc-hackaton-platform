import { useEffect, useState, type ReactNode } from 'react';
import { Ban, CalendarClock, CheckCheck, Eye, Lock, OctagonX, RotateCcw, ShieldAlert, TriangleAlert } from 'lucide-react';
import {
  REJECT_REASON_LABEL,
  SERVICE_LABEL,
  type CheckRun,
  type DecisionInput,
  type Finding,
  type RejectReasonCode,
} from '@preflight/shared';
import { Button, Callout, Field, Modal, RadioCards, Segmented, SeverityBadge, Tag, Textarea, cn } from '../components';
import { ApiError, errorMessage } from '../api/client';
import { addDays, formatDay, sortFindings } from './helpers';
import { ServiceTag, SevDot } from './ui';

export type DecisionDraft = Omit<DecisionInput, 'reviewer'>;

interface BaseModalProps {
  open: boolean;
  onClose: () => void;
  run: CheckRun;
  /** Заметки проверяющего по находкам (локальные) — подставляются во внутреннюю заметку. */
  notesText: string;
  onSubmit: (input: DecisionDraft) => Promise<void>;
  /** Закрыть окно и перечитать карточку (после 409 — данные на сервере изменились). */
  onRefresh?: () => void;
}

interface ApiErr { title: string; text: string; conflict?: boolean }

function errorText(e: unknown): ApiErr {
  if (e instanceof ApiError && e.status === 409) {
    return { title: 'Сервер не принял решение', text: `${e.message}. Обновите карточку: возможно, данные прогона изменились.`, conflict: true };
  }
  if (e instanceof ApiError && e.status === 400) return { title: 'Проверьте поля формы', text: e.message };
  return { title: 'Не удалось сохранить решение', text: errorMessage(e, 'Повторите попытку.') };
}

function useSubmit(onSubmit: BaseModalProps['onSubmit'], onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<ApiErr | null>(null);
  const run = async (input: DecisionDraft) => {
    setBusy(true);
    setApiError(null);
    try {
      await onSubmit(input);
      onClose();
    } catch (e) {
      setApiError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, apiError, setApiError, run };
}

/** После неудачной проверки формы — фокус на первое поле с ошибкой. */
function focusFirstInvalid(modal: string) {
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-pw="${modal}"] [aria-invalid="true"], [data-pw="${modal}"] [data-invalid="true"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  }, 30);
}

/** Выбор срока пресетами: «30 дней» → дата рядом. */
export function DeadlinePicker({ value, onChange, options, error, label }: {
  value?: number;
  onChange: (days: number) => void;
  options: number[];
  error?: string;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-invalid={error ? 'true' : undefined} tabIndex={error ? -1 : undefined}>
      <span className="text-base font-semibold text-ink">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          aria-label={label}
          value={value !== undefined ? String(value) : ''}
          onValueChange={(v) => onChange(Number(v))}
          options={options.map((d) => ({ value: String(d), label: `${d} дней` }))}
          className={cn(error && 'ring-1 ring-critical')}
        />
        {value !== undefined && (
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-2">
            <CalendarClock size={15} className="text-ink-3" /> до {formatDay(addDays(value))}
          </span>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-critical-ink">{error}</p>}
    </div>
  );
}

function FindingLine({ f, extra }: { f: Finding; extra?: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 py-1.5 text-base">
      <SevDot severity={f.severity} className="mt-[7px]" />
      <span className="min-w-0 flex-1 leading-[22px]">{f.title}</span>
      <ServiceTag service={f.service} />
      {extra}
    </li>
  );
}

function InternalNoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="rounded-md border border-dashed border-high/50 bg-high-soft/40 p-4">
      <Field
        label={<span className="inline-flex items-center gap-1.5"><Lock size={14} className="text-high-ink" /> Внутренняя заметка банка</span>}
        hint="Партнёр не увидит эту заметку. Заметки к находкам подставлены автоматически."
        optional
      >
        {(p) => (
          <Textarea id={p.id} aria-describedby={p.describedBy} rows={3} value={value} onChange={(e) => onChange(e.target.value)} data-pw="decision-internal-note" className="bg-surface" />
        )}
      </Field>
    </div>
  );
}

function ApiErrorCallout({ error, onRefresh }: { error: ApiErr; onRefresh?: () => void }) {
  return (
    <Callout
      tone="danger"
      title={error.title}
      actions={error.conflict && onRefresh ? <Button size="sm" onClick={onRefresh}>Обновить карточку</Button> : undefined}
    >
      {error.text}
    </Callout>
  );
}

function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-lg font-semibold">{children}</h3>
      {aside && <span className="text-sm text-ink-3">{aside}</span>}
    </div>
  );
}

function ModalIcon({ tone, children }: { tone: 'ok' | 'high' | 'critical' | 'board'; children: ReactNode }) {
  const cls = { ok: 'bg-ok-soft text-ok', high: 'bg-high-soft text-high', critical: 'bg-critical-soft text-critical', board: 'bg-board text-board-ink' }[tone];
  return <span className={cn('grid h-10 w-10 place-items-center rounded-md', cls)}>{children}</span>;
}

// ───────────── Одобрить ─────────────

interface RiskDraft { justification: string; days?: number }

export function ApproveModal({ open, onClose, run, notesText, onSubmit, onRefresh }: BaseModalProps) {
  const highs = sortFindings(run.findings.filter((f) => f.severity === 'high'));
  const later = sortFindings(run.findings.filter((f) => f.severity === 'medium' || f.severity === 'low'));
  const [risks, setRisks] = useState<Record<string, RiskDraft>>({});
  const [comment, setComment] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const { busy, apiError, setApiError, run: submit } = useSubmit(onSubmit, onClose);

  useEffect(() => {
    if (open) { setRisks({}); setComment(''); setNote(notesText); setShowErrors(false); setApiError(null); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const riskError = (id: string) => {
    const r = risks[id];
    return {
      justification: !r?.justification.trim() ? 'Обоснуйте, почему риск допустим' : undefined,
      days: r?.days === undefined ? 'Выберите срок исправления' : undefined,
    };
  };
  const isDone = (id: string) => { const e = riskError(id); return !e.justification && !e.days; };
  const doneCount = highs.filter((f) => isDone(f.id)).length;
  const invalid = doneCount < highs.length;

  const handleOk = () => {
    if (invalid) { setShowErrors(true); focusFirstInvalid('approve-modal'); return; }
    submit({
      outcome: 'approved',
      comment: comment.trim(),
      internalNote: note.trim() || undefined,
      acceptedRisks: highs.map((f) => ({ findingId: f.id, justification: risks[f.id].justification.trim(), fixDeadline: addDays(risks[f.id].days!) })),
    });
  };

  const setRisk = (id: string, patch: Partial<RiskDraft>) =>
    setRisks((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { justification: '' }), ...patch } }));

  return (
    <Modal
      open={open}
      onOpenChange={(o) => { if (!o && !busy) onClose(); }}
      dismissible={!busy}
      size="lg"
      icon={<ModalIcon tone={highs.length ? 'high' : 'ok'}>{highs.length ? <TriangleAlert size={20} /> : <CheckCheck size={20} />}</ModalIcon>}
      title={highs.length ? 'Одобрить с принятием риска' : 'Одобрить публикацию'}
      description={highs.length
        ? 'По каждой высокой находке нужны обоснование и срок исправления. Партнёр увидит принятые риски и сроки.'
        : 'Критичных и высоких находок нет. После одобрения партнёр сможет опубликовать версию.'}
      data-pw="approve-modal"
      footer={
        <>
          {highs.length > 0 && (
            <span className="mr-auto text-sm text-ink-3"><span className="tabular font-semibold text-ink">{doneCount} из {highs.length}</span> рисков оформлено</span>
          )}
          <Button variant="secondary" onClick={onClose} disabled={busy}>Отмена</Button>
          <Button variant="primary" onClick={handleOk} loading={busy} data-pw="approve-submit">
            {highs.length ? 'Принять риски и одобрить' : 'Одобрить'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {apiError && <ApiErrorCallout error={apiError} onRefresh={onRefresh} />}

        {highs.length > 0 && (
          <section>
            <SectionTitle aside="обоснование и срок по каждой">Принятие риска · {highs.length}</SectionTitle>
            <div className="flex flex-col gap-3">
              {highs.map((f) => {
                const e: { justification?: string; days?: string } = showErrors ? riskError(f.id) : {};
                const done = isDone(f.id);
                return (
                  <div
                    key={f.id}
                    className={cn('relative overflow-hidden rounded-lg border bg-surface pl-5 pr-4 pt-3.5 pb-4 before:absolute before:inset-y-0 before:left-0 before:w-1', done ? 'border-ok/40 before:bg-ok' : 'border-line before:bg-high')}
                    data-pw={`risk-${f.id}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity="high" size="xs" />
                      <span className="text-xs text-ink-3">{SERVICE_LABEL[f.service]}</span>
                      {done && <Tag tone="ok" size="xs" icon={<CheckCheck size={12} />} className="ml-auto">Оформлено</Tag>}
                    </div>
                    <p className="mt-1.5 text-md font-semibold leading-[22px]">{f.title}</p>
                    <p className="mt-1 text-sm text-ink-2"><span className="font-semibold text-ink">Чем грозит:</span> {f.impact}</p>
                    <div className="mt-3 flex flex-col gap-3">
                      <Field label="Обоснование принятия риска" error={e.justification} required>
                        {(p) => (
                          <Textarea
                            id={p.id}
                            aria-describedby={p.describedBy}
                            invalid={p.invalid}
                            rows={2}
                            value={risks[f.id]?.justification ?? ''}
                            onChange={(ev) => setRisk(f.id, { justification: ev.target.value })}
                            placeholder="Почему риск допустим до исправления"
                            data-pw={`risk-justification-${f.id}`}
                          />
                        )}
                      </Field>
                      <DeadlinePicker
                        label="Срок исправления"
                        options={[14, 30, 60, 90]}
                        value={risks[f.id]?.days}
                        onChange={(d) => setRisk(f.id, { days: d })}
                        error={e.days}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {later.length > 0 && (
          <section>
            <SectionTitle aside="средние и низкие">Партнёр исправит в следующей версии · {later.length}</SectionTitle>
            <ul className="divide-y divide-line rounded-md border border-line px-3">{later.map((f) => <FindingLine key={f.id} f={f} />)}</ul>
          </section>
        )}

        <Field label="Комментарий партнёру" optional hint="Увидит партнёр вместе с решением.">
          {(p) => <Textarea id={p.id} aria-describedby={p.describedBy} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} data-pw="decision-comment" />}
        </Field>
        <InternalNoteField value={note} onChange={setNote} />
      </div>
    </Modal>
  );
}

// ───────────── Вернуть на доработку ─────────────

export function ChangesModal({ open, onClose, run, notesText, onSubmit, onRefresh }: BaseModalProps) {
  const mustFix = sortFindings(run.findings.filter((f) => f.severity === 'critical' || f.severity === 'high'));
  const later = sortFindings(run.findings.filter((f) => f.severity === 'medium' || f.severity === 'low'));
  const [comment, setComment] = useState('');
  const [days, setDays] = useState<number | undefined>(14);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const { busy, apiError, setApiError, run: submit } = useSubmit(onSubmit, onClose);

  useEffect(() => {
    if (open) { setComment(''); setDays(14); setNote(notesText); setShowErrors(false); setApiError(null); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const commentError = !comment.trim() ? 'Напишите партнёру, что исправить в первую очередь' : undefined;
  const daysError = days === undefined ? 'Выберите срок повторной подачи' : undefined;

  const handleOk = () => {
    if (commentError || daysError) { setShowErrors(true); focusFirstInvalid('changes-modal'); return; }
    submit({ outcome: 'changes_requested', comment: comment.trim(), internalNote: note.trim() || undefined, resubmitDeadline: addDays(days!), acceptedRisks: [] });
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => { if (!o && !busy) onClose(); }}
      dismissible={!busy}
      size="xl"
      icon={<ModalIcon tone="board"><RotateCcw size={20} /></ModalIcon>}
      title="Вернуть на доработку"
      description="Партнёр получит отчёт о доработке: находки с доказательствами, шагами и рекомендациями, ваш комментарий и срок."
      data-pw="changes-modal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Отмена</Button>
          <Button variant="primary" onClick={handleOk} loading={busy} data-pw="changes-submit">Вернуть на доработку</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {apiError && <ApiErrorCallout error={apiError} onRefresh={onRefresh} />}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <Field label="Комментарий партнёру" required error={showErrors ? commentError : undefined} hint="Коротко: что главное и почему.">
              {(p) => (
                <Textarea id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} rows={4} value={comment} onChange={(e) => setComment(e.target.value)} data-pw="decision-comment" />
              )}
            </Field>
            <DeadlinePicker label="Срок повторной подачи" options={[7, 14, 30]} value={days} onChange={setDays} error={showErrors ? daysError : undefined} />
            <InternalNoteField value={note} onChange={setNote} />
          </div>

          <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-canvas" data-pw="partner-preview">
            <div className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2.5 text-sm font-semibold text-ink-2">
              <Eye size={15} className="text-cobalt" />
              Предпросмотр: так отчёт увидит партнёр
            </div>
            <div className="flex flex-col gap-4 p-4">
              <div className="rounded-md bg-surface p-3 shadow-panel">
                <p className="text-xs font-medium text-ink-3">Комментарий проверяющего</p>
                <p className={cn('mt-1 text-base leading-6', comment.trim() ? 'text-ink' : 'italic text-ink-3')}>
                  {comment.trim() ? `«${comment.trim()}»` : 'Появится, когда вы его напишете'}
                </p>
              </div>
              <div>
                <h4 className="mb-1 flex items-center gap-1.5 text-base font-semibold text-critical-ink">
                  <OctagonX size={15} /> Обязательно исправить · {mustFix.length}
                </h4>
                {mustFix.length ? <ul className="divide-y divide-line">{mustFix.map((f) => <FindingLine key={f.id} f={f} />)}</ul> : <p className="text-sm text-ink-3">Нет</p>}
              </div>
              <div>
                <h4 className="mb-1 text-base font-semibold text-ink-2">Можно исправить позже · {later.length}</h4>
                {later.length ? <ul className="divide-y divide-line">{later.map((f) => <FindingLine key={f.id} f={f} />)}</ul> : <p className="text-sm text-ink-3">Нет</p>}
              </div>
              <p className="border-t border-line pt-3 text-sm text-ink-3">
                Повторная подача — до {days !== undefined ? formatDay(addDays(days)) : '…'}. Внутренние заметки банка и правила сканеров партнёр не видит.
              </p>
            </div>
          </section>
        </div>
      </div>
    </Modal>
  );
}

// ───────────── Отклонить окончательно ─────────────

const REASONS = Object.keys(REJECT_REASON_LABEL) as RejectReasonCode[];
const COMMENT_MAX = 500;

export function RejectModal({ open, onClose, run, notesText, onSubmit, onRefresh }: BaseModalProps) {
  const [reason, setReason] = useState<RejectReasonCode | undefined>(undefined);
  const [comment, setComment] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const { busy, apiError, setApiError, run: submit } = useSubmit(onSubmit, onClose);
  const hasCritical = run.findings.some((f) => f.severity === 'critical');

  useEffect(() => {
    if (open) { setReason(undefined); setComment(''); setNote(notesText); setShowErrors(false); setApiError(null); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const reasonError = !reason ? 'Выберите код причины' : undefined;
  const commentError = !comment.trim() ? 'Коротко объясните решение без технических деталей' : undefined;

  const handleOk = () => {
    if (reasonError || commentError) { setShowErrors(true); focusFirstInvalid('reject-modal'); return; }
    submit({ outcome: 'rejected', reasonCode: reason, comment: comment.trim(), internalNote: note.trim() || undefined, acceptedRisks: [] });
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => { if (!o && !busy) onClose(); }}
      dismissible={!busy}
      size="lg"
      icon={<ModalIcon tone="critical"><Ban size={20} /></ModalIcon>}
      title="Отклонить окончательно?"
      description="Это решение нельзя отменить."
      data-pw="reject-modal"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Отмена</Button>
          <Button variant="danger" onClick={handleOk} loading={busy} data-pw="reject-submit">Отклонить окончательно</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {apiError && <ApiErrorCallout error={apiError} onRefresh={onRefresh} />}
        <Callout tone="danger" icon={<ShieldAlert size={18} className="text-critical" />} title="Партнёр получит только код причины и комментарий">
          Без технических деталей и доказательств. Повторная подача этой заявки будет невозможна.
        </Callout>

        <div className="flex flex-col gap-2" data-invalid={showErrors && reasonError ? 'true' : undefined} tabIndex={showErrors && reasonError ? -1 : undefined}>
          <span className="text-base font-semibold text-ink">Код причины<span className="ml-0.5 text-critical" aria-hidden>*</span></span>
          <RadioCards
            aria-label="Код причины"
            columns={1}
            value={reason}
            onValueChange={setReason}
            invalid={showErrors && !!reasonError}
            className="gap-1.5"
            options={REASONS.map((c) => ({ value: c, label: REJECT_REASON_LABEL[c], description: <span className="font-mono text-xs">{c}</span> }))}
          />
          {showErrors && reasonError && <p role="alert" className="text-sm font-medium text-critical-ink">{reasonError}</p>}
          {hasCritical && !reason && (
            <p className="text-sm text-ink-3">Если критичные нарушения повторяются из версии в версию, подходит REPEATED_CRITICAL.</p>
          )}
        </div>

        <Field
          label="Комментарий партнёру"
          required
          error={showErrors ? commentError : undefined}
          hint="Без технических деталей: партнёр увидит только этот текст и код причины."
          aside={<span className="tabular">{comment.length} / {COMMENT_MAX}</span>}
        >
          {(p) => (
            <Textarea
              id={p.id}
              aria-describedby={p.describedBy}
              invalid={p.invalid}
              rows={3}
              maxLength={COMMENT_MAX}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              data-pw="decision-comment"
            />
          )}
        </Field>
        <InternalNoteField value={note} onChange={setNote} />
      </div>
    </Modal>
  );
}
