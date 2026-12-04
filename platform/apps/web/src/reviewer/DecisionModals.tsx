import { useEffect, useState, type ReactNode } from 'react';
import { Alert, Chip, ModalV2, RadioGroup, Textarea } from 'bcc-design';
import {
  REJECT_REASON_LABEL,
  SERVICE_LABEL,
  type CheckRun,
  type DecisionInput,
  type Finding,
  type RejectReasonCode,
} from '@preflight/shared';
import { SeverityTag, IconLock, IconAlert } from '../components';
import { ApiError } from '../api/client';
import { addDays, formatDay, sortFindings } from './helpers';

export type DecisionDraft = Omit<DecisionInput, 'reviewer'>;

interface BaseModalProps {
  open: boolean;
  onClose: () => void;
  run: CheckRun;
  /** Заметки проверяющего по находкам (локальные) — подставляются во внутреннюю заметку. */
  notesText: string;
  onSubmit: (input: DecisionDraft) => Promise<void>;
}

function errorText(e: unknown): { title: string; text: string } {
  if (e instanceof ApiError && e.status === 409) {
    return { title: 'Сервер не принял решение', text: `${e.message}. Обновите карточку: возможно, данные прогона изменились.` };
  }
  if (e instanceof ApiError && e.status === 400) return { title: 'Проверьте поля формы', text: e.message };
  return { title: 'Не удалось сохранить решение', text: e instanceof Error ? e.message : 'Повторите попытку.' };
}

function useSubmit(onSubmit: BaseModalProps['onSubmit'], onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<{ title: string; text: string } | null>(null);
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

/** Выбор срока пресетами: «14 дней» → дата под чипами. */
export function DeadlineChips({ value, onChange, options, error, label }: {
  value?: number;
  onChange: (days: number) => void;
  options: number[];
  error?: string;
  label: string;
}) {
  return (
    <div className="rv-field">
      <span className="rv-field__label">{label}</span>
      <div className="pf-row" role="radiogroup" aria-label={label}>
        {options.map((d) => (
          <Chip key={d} size="s" clickable variant={value === d ? 'active' : 'inactive'} checked={value === d} onClick={() => onChange(d)}>
            {d} дней
          </Chip>
        ))}
        {value !== undefined && <span className="rv-field__hint">до {formatDay(addDays(value))}</span>}
      </div>
      {error && <span className="rv-field__error">{error}</span>}
    </div>
  );
}

function FindingLine({ f, extra }: { f: Finding; extra?: ReactNode }) {
  return (
    <li className="rv-fline">
      <SeverityTag severity={f.severity} />
      <span className="rv-fline__title">{f.title}</span>
      <span className="rv-fline__svc">{f.service === 'security' ? 'ИБ' : 'QA'}</span>
      {extra}
    </li>
  );
}

function InternalNoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="rv-internal-field">
      <Textarea
        label="Внутренняя заметка банка"
        labelType="outer"
        value={value}
        onChange={(_, { value: v }) => onChange(v)}
        rows={3}
        fullWidth
        hint={<span className="pf-row" style={{ gap: 4 }}><IconLock size={14} /> Партнёр не увидит эту заметку</span>}
        data-pw="decision-internal-note"
      />
    </div>
  );
}

// ───────────── Одобрить ─────────────

interface RiskDraft { justification: string; days?: number }

export function ApproveModal({ open, onClose, run, notesText, onSubmit }: BaseModalProps) {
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
  const invalid = highs.some((f) => { const e = riskError(f.id); return e.justification || e.days; });

  const handleOk = () => {
    if (invalid) { setShowErrors(true); return; }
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
    <ModalV2
      open={open}
      onClose={() => !busy && onClose()}
      closable={!busy}
      type="custom"
      status={highs.length ? 'warning' : 'success'}
      title={highs.length ? 'Одобрить с принятием риска' : 'Одобрить публикацию'}
      description={highs.length
        ? `По каждой высокой находке нужны обоснование и срок исправления. Партнёр увидит принятые риски и сроки.`
        : 'Критичных и высоких находок нет. После одобрения партнёр сможет опубликовать версию.'}
      width={720}
      maxHeight="90vh"
      stickyHeader
      stickyFooter
      actions={[
        { view: 'accentSecondary', title: 'Отмена', onClick: onClose, disabled: busy },
        { view: 'accentPrimary', title: highs.length ? 'Принять риски и одобрить' : 'Одобрить', onClick: handleOk, loading: busy, 'data-pw': 'approve-submit' },
      ]}
      actionsPosition="right"
      data-pw="approve-modal"
    >
      <div className="rv-modal">
        {apiError && <Alert autoCloseDelay={null} variant="error" title={apiError.title} fullWidth>{apiError.text}</Alert>}

        {highs.length > 0 && (
          <section className="rv-modal__section">
            <h3 className="rv-modal__h">Принятие риска · {highs.length}</h3>
            {highs.map((f) => {
              const e: { justification?: string; days?: string } = showErrors ? riskError(f.id) : {};
              return (
                <div key={f.id} className="rv-risk" data-pw={`risk-${f.id}`}>
                  <div className="rv-risk__head">
                    <SeverityTag severity="high" />
                    <span className="rv-risk__title">{f.title}</span>
                    <span className="rv-fline__svc">{SERVICE_LABEL[f.service]}</span>
                  </div>
                  <p className="rv-risk__impact">{f.impact}</p>
                  <Textarea
                    label="Обоснование принятия риска"
                    labelType="outer"
                    value={risks[f.id]?.justification ?? ''}
                    onChange={(_, { value }) => setRisk(f.id, { justification: value })}
                    rows={2}
                    fullWidth
                    error={e.justification}
                    data-pw={`risk-justification-${f.id}`}
                  />
                  <DeadlineChips
                    label="Срок исправления"
                    options={[14, 30, 60, 90]}
                    value={risks[f.id]?.days}
                    onChange={(d) => setRisk(f.id, { days: d })}
                    error={e.days}
                  />
                </div>
              );
            })}
          </section>
        )}

        {later.length > 0 && (
          <section className="rv-modal__section">
            <h3 className="rv-modal__h">Партнёр исправит в следующей версии · {later.length}</h3>
            <ul className="rv-flist">{later.map((f) => <FindingLine key={f.id} f={f} />)}</ul>
          </section>
        )}

        <Textarea
          label="Комментарий партнёру"
          labelType="outer"
          value={comment}
          onChange={(_, { value }) => setComment(value)}
          rows={3}
          fullWidth
          hint="Необязательно. Увидит партнёр вместе с решением."
          data-pw="decision-comment"
        />
        <InternalNoteField value={note} onChange={setNote} />
      </div>
    </ModalV2>
  );
}

// ───────────── Вернуть на доработку ─────────────

export function ChangesModal({ open, onClose, run, notesText, onSubmit }: BaseModalProps) {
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
    if (commentError || daysError) { setShowErrors(true); return; }
    submit({ outcome: 'changes_requested', comment: comment.trim(), internalNote: note.trim() || undefined, resubmitDeadline: addDays(days!), acceptedRisks: [] });
  };

  return (
    <ModalV2
      open={open}
      onClose={() => !busy && onClose()}
      closable={!busy}
      type="custom"
      title="Вернуть на доработку"
      description="Партнёр получит отчёт о доработке: находки с доказательствами, шагами и рекомендациями, ваш комментарий и срок."
      width={760}
      maxHeight="90vh"
      stickyHeader
      stickyFooter
      actions={[
        { view: 'accentSecondary', title: 'Отмена', onClick: onClose, disabled: busy },
        { view: 'accentPrimary', title: 'Вернуть на доработку', onClick: handleOk, loading: busy, 'data-pw': 'changes-submit' },
      ]}
      actionsPosition="right"
      data-pw="changes-modal"
    >
      <div className="rv-modal">
        {apiError && <Alert autoCloseDelay={null} variant="error" title={apiError.title} fullWidth>{apiError.text}</Alert>}
        <Textarea
          label="Комментарий партнёру"
          labelType="outer"
          value={comment}
          onChange={(_, { value }) => setComment(value)}
          rows={3}
          fullWidth
          error={showErrors ? commentError : undefined}
          hint="Обязательно. Коротко: что главное и почему."
          data-pw="decision-comment"
        />
        <DeadlineChips label="Срок повторной подачи" options={[7, 14, 30]} value={days} onChange={setDays} error={showErrors ? daysError : undefined} />

        <section className="rv-preview" data-pw="partner-preview">
          <div className="rv-preview__head">
            <span className="rv-preview__badge">Предпросмотр</span>
            Так отчёт увидит партнёр
          </div>
          <div className="rv-preview__body">
            {comment.trim() && <p className="rv-preview__comment">«{comment.trim()}»</p>}
            <div className="rv-preview__cols">
              <div>
                <h4 className="rv-preview__h rv-preview__h--must">Обязательно исправить · {mustFix.length}</h4>
                {mustFix.length ? <ul className="rv-flist">{mustFix.map((f) => <FindingLine key={f.id} f={f} />)}</ul> : <p className="pf-muted rv-small">Нет</p>}
              </div>
              <div>
                <h4 className="rv-preview__h">Можно исправить позже · {later.length}</h4>
                {later.length ? <ul className="rv-flist">{later.map((f) => <FindingLine key={f.id} f={f} />)}</ul> : <p className="pf-muted rv-small">Нет</p>}
              </div>
            </div>
            <p className="rv-preview__foot">
              Повторная подача — до {days !== undefined ? formatDay(addDays(days)) : '…'}. Внутренние заметки банка и правила сканеров партнёр не видит.
            </p>
          </div>
        </section>

        <InternalNoteField value={note} onChange={setNote} />
      </div>
    </ModalV2>
  );
}

// ───────────── Отклонить окончательно ─────────────

const REASONS = Object.keys(REJECT_REASON_LABEL) as RejectReasonCode[];

export function RejectModal({ open, onClose, run, notesText, onSubmit }: BaseModalProps) {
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
    if (reasonError || commentError) { setShowErrors(true); return; }
    submit({ outcome: 'rejected', reasonCode: reason, comment: comment.trim(), internalNote: note.trim() || undefined, acceptedRisks: [] });
  };

  return (
    <ModalV2
      open={open}
      onClose={() => !busy && onClose()}
      closable={!busy}
      type="custom"
      status="error"
      title="Отклонить окончательно?"
      width={640}
      maxHeight="90vh"
      stickyHeader
      stickyFooter
      actions={[
        // ModalV2 ставит не-accent кнопки перед accent; нейтральная «Отмена» сохраняет порядок «Отмена → действие», как в других окнах.
        { view: 'neutralFilledSecondary', title: 'Отмена', onClick: onClose, disabled: busy },
        { view: 'destructive', title: 'Отклонить окончательно', onClick: handleOk, loading: busy, 'data-pw': 'reject-submit' },
      ]}
      actionsPosition="right"
      data-pw="reject-modal"
    >
      <div className="rv-modal">
        {apiError && <Alert autoCloseDelay={null} variant="error" title={apiError.title} fullWidth>{apiError.text}</Alert>}
        <div className="rv-warnbox">
          <span className="rv-warnbox__icon"><IconAlert size={20} /></span>
          <div>
            <b>Партнёр получит только код причины и комментарий</b>, без технических деталей и доказательств.
            Повторная подача этой заявки будет невозможна.
          </div>
        </div>

        <div className="rv-field">
          <span className="rv-field__label">Код причины</span>
          <RadioGroup
            name="reject-reason"
            direction="vertical"
            value={reason ?? ''}
            onChange={(v) => setReason(v as RejectReasonCode)}
            options={REASONS.map((c) => ({ value: c, label: REJECT_REASON_LABEL[c], hint: c }))}
            error={showErrors && !!reasonError}
          />
          {showErrors && reasonError && <span className="rv-field__error">{reasonError}</span>}
          {hasCritical && !reason && (
            <span className="rv-field__hint">Если критичные нарушения повторяются из версии в версию, подходит REPEATED_CRITICAL.</span>
          )}
        </div>

        <Textarea
          label="Комментарий партнёру"
          labelType="outer"
          value={comment}
          onChange={(_, { value }) => setComment(value)}
          rows={3}
          maxLength={500}
          showLettersLimit
          fullWidth
          error={showErrors ? commentError : undefined}
          data-pw="decision-comment"
        />
        <InternalNoteField value={note} onChange={setNote} />
      </div>
    </ModalV2>
  );
}
