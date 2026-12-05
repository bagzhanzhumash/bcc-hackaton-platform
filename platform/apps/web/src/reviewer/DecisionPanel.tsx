import { useState } from 'react';
import { Button, Tag, Tooltip, useSnackbar } from 'bcc-design';
import {
  REJECT_REASON_LABEL,
  SEVERITY_ORDER,
  type CheckRun,
  type DecisionOutcome,
  type ReviewDecision,
  type Submission,
} from '@preflight/shared';
import { SeverityTag, formatDate, IconBlock, IconAlert, IconCheckCircle, IconClock, IconLock } from '../components';
import { reviewerData } from './data';
import { ApproveModal, ChangesModal, RejectModal, type DecisionDraft } from './DecisionModals';
import { DEMO_REVIEWER, countFindings, criticalWord, formatDay, highWord } from './helpers';

const RULE_SHORT = {
  critical: 'блокирует публикацию',
  high: 'только с принятием риска',
  medium: 'в следующей версии',
  low: 'рекомендация',
} as const;

export const OUTCOME_LABEL: Record<DecisionOutcome, string> = {
  approved: 'Одобрено',
  changes_requested: 'Возвращено на доработку',
  rejected: 'Отклонено окончательно',
};

/** Принятое решение: кто, когда, исход, комментарий, риски, внутренняя заметка. */
export function DecisionSummary({ decision, run, compact }: { decision: ReviewDecision; run?: CheckRun; compact?: boolean }) {
  const title = (id: string) => run?.findings.find((f) => f.id === id)?.title ?? id;
  return (
    <div className={`rv-decision rv-decision--${decision.outcome} ${compact ? 'rv-decision--compact' : ''}`} data-pw="decision-summary">
      <div className="rv-decision__head">
        <span className="rv-decision__icon">
          {decision.outcome === 'approved' ? <IconCheckCircle size={20} /> : decision.outcome === 'rejected' ? <IconBlock size={20} /> : <IconAlert size={20} />}
        </span>
        <div>
          <div className="rv-decision__title">{OUTCOME_LABEL[decision.outcome]}</div>
          <div className="rv-decision__meta">{decision.reviewer}<br />{formatDate(decision.decidedAt)}</div>
        </div>
      </div>

      {decision.reasonCode && (
        <div className="rv-kv">
          <span className="rv-kv__k">Код причины</span>
          <span className="rv-kv__v"><span className="pf-mono rv-small">{decision.reasonCode}</span> · {REJECT_REASON_LABEL[decision.reasonCode]}</span>
        </div>
      )}
      {decision.resubmitDeadline && (
        <div className="rv-kv"><span className="rv-kv__k">Повторная подача до</span><span className="rv-kv__v">{formatDay(decision.resubmitDeadline)}</span></div>
      )}
      {decision.comment && (
        <div className="rv-kv"><span className="rv-kv__k">Комментарий партнёру</span><span className="rv-kv__v rv-quote">{decision.comment}</span></div>
      )}
      {decision.acceptedRisks.length > 0 && (
        <div className="rv-kv">
          <span className="rv-kv__k">Принятые риски · {decision.acceptedRisks.length}</span>
          <ul className="rv-risks">
            {decision.acceptedRisks.map((r) => (
              <li key={r.findingId}>
                <div className="rv-risks__title"><SeverityTag severity="high" /> {title(r.findingId)}</div>
                <div className="rv-risks__just">{r.justification}</div>
                <div className="rv-risks__due">Исправить до {formatDay(r.fixDeadline)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {decision.internalNote && (
        <div className="rv-internal">
          <IconLock size={16} />
          <div><b>Только для банка</b><br />{decision.internalNote}</div>
        </div>
      )}
    </div>
  );
}

interface DecisionPanelProps {
  submission: Submission;
  run?: CheckRun;
  notes: Record<string, string>;
  onDecided: () => void;
}

type ModalKind = 'approve' | 'changes' | 'reject' | null;

export function DecisionPanel({ submission, run, notes, onDecided }: DecisionPanelProps) {
  const snackbar = useSnackbar();
  const [modal, setModal] = useState<ModalKind>(null);
  const counts = countFindings(run?.findings ?? []);
  const running = submission.status === 'auto_check' || run?.state === 'running';
  const decided = submission.decision && submission.decision.runId === run?.id && submission.status !== 'in_review' ? submission.decision : undefined;
  const canDecide = submission.status === 'in_review' && run?.state === 'done';

  const notesText = run
    ? run.findings.filter((f) => notes[f.id]?.trim()).map((f) => `${f.title}: ${notes[f.id].trim()}`).join('\n')
    : '';

  const submit = async (draft: DecisionDraft) => {
    await reviewerData.decide(submission.id, { ...draft, reviewer: DEMO_REVIEWER });
    const title =
      draft.outcome === 'approved' ? 'Заявка одобрена' :
      draft.outcome === 'changes_requested' ? 'Заявка возвращена на доработку' : 'Заявка отклонена';
    snackbar?.default({ title, description: `${submission.appName} · ${submission.id}. Партнёр получит уведомление.` });
    onDecided();
  };

  let status;
  if (running) {
    status = (
      <div className="rv-gate rv-gate--pending">
        <IconClock size={20} />
        <div><b>Идёт автопроверка</b><span>Решение станет доступно после завершения прогона.</span></div>
      </div>
    );
  } else if (counts.critical > 0) {
    status = (
      <div className="rv-gate rv-gate--blocked" data-pw="gate-blocked">
        <IconBlock size={20} />
        <div><b>Одобрение недоступно</b><span>{counts.critical} {criticalWord(counts.critical)} — публикация невозможна.</span></div>
      </div>
    );
  } else if (counts.high > 0) {
    status = (
      <div className="rv-gate rv-gate--warning" data-pw="gate-risk">
        <IconAlert size={20} />
        <div><b>Одобрение — с принятием риска</b><span>{counts.high} {highWord(counts.high)}: нужны обоснование и срок исправления.</span></div>
      </div>
    );
  } else {
    status = (
      <div className="rv-gate rv-gate--ok" data-pw="gate-ok">
        <IconCheckCircle size={20} />
        <div><b>Можно одобрить</b><span>Критичных и высоких находок нет.</span></div>
      </div>
    );
  }

  const approveDisabledReason = !canDecide
    ? running ? 'Дождитесь завершения автопроверки' : 'Решение по этой заявке уже принято'
    : counts.critical > 0 ? `${counts.critical} ${criticalWord(counts.critical)} — публикация невозможна` : '';

  const approveBtn = (
    <Button
      view="accentPrimary"
      size="m"
      fullWidth
      disabled={!!approveDisabledReason}
      onClick={() => setModal('approve')}
      iconLeft={counts.critical > 0 && canDecide ? <IconLock size={18} /> : undefined}
      data-pw="decision-approve"
    >
      {counts.high > 0 && counts.critical === 0 ? 'Одобрить с принятием риска' : 'Одобрить'}
    </Button>
  );

  return (
    <aside className="pf-panel rv-panel" data-pw="decision-panel" aria-label="Решение проверяющего">
      <div className="rv-panel__head">
        <h2 className="rv-panel__title">Решение проверяющего</h2>
        {run && <span className="rv-panel__sub">по прогону №{run.number} · версия {run.version}</span>}
      </div>

      {decided ? (
        <DecisionSummary decision={decided} run={run} compact />
      ) : (
        <>
          {status}

          {run && run.state === 'done' && (
            <ul className="rv-sevlist" aria-label="Находки по серьёзности">
              {SEVERITY_ORDER.map((s) => (
                <li key={s} className={`rv-sevlist__row ${counts[s] ? '' : 'rv-sevlist__row--zero'}`}>
                  <span className={`rv-sevlist__dot pf-sev-dot--${s}`} />
                  <span className="rv-sevlist__name">{RULE_LABEL[s]}</span>
                  <span className="rv-sevlist__rule">{RULE_SHORT[s]}</span>
                  <span className={`rv-sevlist__count ${s === 'critical' && counts[s] ? 'rv-sevlist__count--crit' : ''}`}>{counts[s]}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="rv-panel__actions">
            {approveDisabledReason ? (
              <Tooltip content={approveDisabledReason} position="top">
                <span className="rv-tooltip-wrap" tabIndex={0} aria-label={approveDisabledReason}>{approveBtn}</span>
              </Tooltip>
            ) : approveBtn}
            {counts.critical > 0 && canDecide && (
              <p className="rv-panel__why" data-pw="approve-blocked-reason">
                {counts.critical} {criticalWord(counts.critical)} — публикация невозможна
              </p>
            )}
            <Button view="neutralFilled" size="m" fullWidth disabled={!canDecide} onClick={() => setModal('changes')} data-pw="decision-changes">
              Вернуть на доработку
            </Button>
            <Button view="destructiveTertiary" size="m" fullWidth disabled={!canDecide} onClick={() => setModal('reject')} data-pw="decision-reject">
              Отклонить окончательно
            </Button>
          </div>

          <p className="rv-panel__foot">
            <IconLock size={14} /> Партнёр увидит решение, комментарий и отчёт. Внутренние заметки остаются в банке.
          </p>
        </>
      )}

      {run && canDecide && (
        <>
          <ApproveModal open={modal === 'approve'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} />
          <ChangesModal open={modal === 'changes'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} />
          <RejectModal open={modal === 'reject'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} />
        </>
      )}
      {submission.decision && !decided && submission.status !== 'in_review' && (
        <Tag size="sm" color="neutral" type="secondary">Последнее решение — в «Истории»</Tag>
      )}
    </aside>
  );
}

const RULE_LABEL = { critical: 'Критичные', high: 'Высокие', medium: 'Средние', low: 'Низкие' } as const;
