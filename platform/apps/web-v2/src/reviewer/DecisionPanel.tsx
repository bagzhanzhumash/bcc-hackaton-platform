import { useState, type ReactNode } from 'react';
import { Ban, CheckCheck, Hourglass, Lock, LockKeyhole, OctagonX, RotateCcw, ShieldCheck, TriangleAlert } from 'lucide-react';
import {
  REJECT_REASON_LABEL,
  SEVERITY_ORDER,
  type CheckRun,
  type DecisionOutcome,
  type ReviewDecision,
  type Submission,
} from '@preflight/shared';
import { Button, SeverityBadge, Tag, Tooltip, cn, formatDate, toast, SEVERITY_ICON } from '../components';
import { reviewerData } from './data';
import { ApproveModal, ChangesModal, RejectModal, type DecisionDraft } from './DecisionModals';
import { DEMO_REVIEWER, countFindings, criticalWord, formatDay, highWord } from './helpers';

const RULE_LABEL = { critical: 'Критичные', high: 'Высокие', medium: 'Средние', low: 'Низкие' } as const;
const RULE_SHORT = {
  critical: 'блокируют публикацию',
  high: 'только с принятием риска',
  medium: 'в следующей версии',
  low: 'рекомендации',
} as const;
const RULE_COLOR = {
  critical: 'text-critical',
  high: 'text-high',
  medium: 'text-medium-ink',
  low: 'text-low',
} as const;

export const OUTCOME_LABEL: Record<DecisionOutcome, string> = {
  approved: 'Одобрено',
  changes_requested: 'Возвращено на доработку',
  rejected: 'Отклонено окончательно',
};

const OUTCOME_TONE: Record<DecisionOutcome, { box: string; icon: ReactNode; title: string }> = {
  approved: { box: 'bg-ok-soft border-ok/30', icon: <span className="grid h-9 w-9 place-items-center rounded-md bg-ok text-white"><CheckCheck size={19} /></span>, title: 'text-ok-ink' },
  changes_requested: { box: 'bg-high-soft border-high/30', icon: <span className="grid h-9 w-9 place-items-center rounded-md bg-high text-white"><RotateCcw size={19} /></span>, title: 'text-high-ink' },
  rejected: { box: 'bg-critical-soft border-critical/30', icon: <span className="grid h-9 w-9 place-items-center rounded-md bg-critical text-white"><Ban size={19} /></span>, title: 'text-critical-ink' },
};

function Kv({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-ink-3">{k}</span>
      <div className="text-base text-ink">{children}</div>
    </div>
  );
}

/** Принятое решение: кто, когда, исход, комментарий, риски, внутренняя заметка. */
export function DecisionSummary({ decision, run }: { decision: ReviewDecision; run?: CheckRun }) {
  const title = (id: string) => run?.findings.find((f) => f.id === id)?.title ?? id;
  const t = OUTCOME_TONE[decision.outcome];
  return (
    <div className="flex flex-col gap-4" data-pw="decision-summary">
      <div className={cn('flex items-start gap-3 rounded-md border p-3', t.box)}>
        {t.icon}
        <div className="min-w-0">
          <p className={cn('text-md font-semibold leading-5', t.title)}>{OUTCOME_LABEL[decision.outcome]}</p>
          <p className="mt-0.5 text-sm text-ink-2">{decision.reviewer}</p>
          <p className="text-xs text-ink-3">{formatDate(decision.decidedAt)}</p>
        </div>
      </div>

      {decision.reasonCode && (
        <Kv k="Код причины">
          <span className="font-mono text-sm font-semibold">{decision.reasonCode}</span>
          <span className="block text-ink-2">{REJECT_REASON_LABEL[decision.reasonCode]}</span>
        </Kv>
      )}
      {decision.resubmitDeadline && <Kv k="Повторная подача до">{formatDay(decision.resubmitDeadline)}</Kv>}
      {decision.comment && (
        <Kv k="Комментарий партнёру">
          <p className="border-l-2 border-line-strong pl-3 leading-6 text-ink-2">{decision.comment}</p>
        </Kv>
      )}
      {decision.acceptedRisks.length > 0 && (
        <Kv k={`Принятые риски · ${decision.acceptedRisks.length}`}>
          <ul className="mt-0.5 flex flex-col gap-2">
            {decision.acceptedRisks.map((r) => (
              <li key={r.findingId} className="rounded-md border border-line bg-sunken p-2.5">
                <div className="flex items-start gap-2">
                  <SeverityBadge severity="high" size="xs" />
                  <span className="min-w-0 text-sm font-semibold leading-5">{title(r.findingId)}</span>
                </div>
                <p className="mt-1.5 text-sm text-ink-2">{r.justification}</p>
                <p className="mt-1 text-xs font-medium text-high-ink">Исправить до {formatDay(r.fixDeadline)}</p>
              </li>
            ))}
          </ul>
        </Kv>
      )}
      {decision.internalNote && (
        <div className="flex gap-2.5 rounded-md border border-dashed border-high/60 bg-high-soft/50 p-3">
          <Lock size={15} className="mt-0.5 shrink-0 text-high-ink" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-high-ink">Внутренняя заметка банка</p>
            <p className="mt-0.5 whitespace-pre-line text-ink">{decision.internalNote}</p>
          </div>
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

function Gate({ tone, icon, title, text, pw }: { tone: 'pending' | 'blocked' | 'risk' | 'ok'; icon: ReactNode; title: string; text: ReactNode; pw?: string }) {
  const cls = {
    pending: 'bg-cobalt-soft text-cobalt-ink [&_.gate-ico]:bg-cobalt',
    blocked: 'bg-critical text-white [&_.gate-ico]:bg-white/15',
    risk: 'bg-high-soft text-high-ink [&_.gate-ico]:bg-high',
    ok: 'bg-ok-soft text-ok-ink [&_.gate-ico]:bg-ok',
  }[tone];
  return (
    <div className={cn('flex items-start gap-3 rounded-md p-3.5', cls)} data-pw={pw} role="status">
      <span className="gate-ico grid h-9 w-9 shrink-0 place-items-center rounded-md text-white">{icon}</span>
      <div className="min-w-0">
        <p className="text-md font-bold leading-5">{title}</p>
        <p className={cn('mt-1 text-sm leading-[18px]', tone === 'blocked' ? 'text-white/90' : 'text-ink-2')}>{text}</p>
      </div>
    </div>
  );
}

export function DecisionPanel({ submission, run, notes, onDecided }: DecisionPanelProps) {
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
    toast.success(title, { description: `${submission.appName} · ${submission.id}. Партнёр получит уведомление.` });
    onDecided();
  };

  const refresh = () => { setModal(null); onDecided(); };

  let gate: ReactNode;
  if (running) {
    gate = <Gate tone="pending" icon={<Hourglass size={18} />} title="Идёт автопроверка" text="Решение станет доступно после завершения прогона." />;
  } else if (!run) {
    gate = <Gate tone="pending" icon={<Hourglass size={18} />} title="Прогона ещё нет" text="Решение станет доступно после автопроверки." />;
  } else if (counts.critical > 0) {
    gate = (
      <Gate
        tone="blocked"
        pw="gate-blocked"
        icon={<OctagonX size={19} />}
        title="Одобрение недоступно"
        text="Верните заявку на доработку с отчётом или отклоните окончательно."
      />
    );
  } else if (counts.high > 0) {
    gate = (
      <Gate
        tone="risk"
        pw="gate-risk"
        icon={<TriangleAlert size={18} />}
        title="Одобрение — с принятием риска"
        text={<>{counts.high} {highWord(counts.high)}: нужны обоснование и срок исправления.</>}
      />
    );
  } else {
    gate = <Gate tone="ok" pw="gate-ok" icon={<ShieldCheck size={18} />} title="Можно одобрить" text="Критичных и высоких находок нет." />;
  }

  const approveDisabledReason = !canDecide
    ? running ? 'Дождитесь завершения автопроверки' : !run ? 'Автопроверка не запускалась' : 'Решение по этой заявке уже принято'
    : counts.critical > 0 ? `${counts.critical} ${criticalWord(counts.critical)} — публикация невозможна` : '';

  const approveBtn = (
    <Button
      variant="primary"
      size="lg"
      className={cn('w-full', approveDisabledReason && 'disabled:bg-ink/[0.08] disabled:text-ink-2 disabled:opacity-100 disabled:shadow-none')}
      disabled={!!approveDisabledReason}
      onClick={() => setModal('approve')}
      iconLeft={counts.critical > 0 && canDecide ? <LockKeyhole size={17} /> : <CheckCheck size={17} />}
      data-pw="decision-approve"
    >
      {counts.high > 0 && counts.critical === 0 ? 'Одобрить с принятием риска' : 'Одобрить'}
    </Button>
  );

  return (
    <aside className="panel overflow-hidden" data-pw="decision-panel" aria-label="Решение проверяющего">
      <div className="border-b border-line bg-board px-4 py-3 text-board-ink">
        <h2 className="text-md font-semibold text-white">Решение проверяющего</h2>
        {run && <p className="mt-0.5 text-xs text-board-mute">по прогону №{run.number} · версия {run.version}</p>}
      </div>

      <div className="flex flex-col gap-4 p-4">
        {decided ? (
          <DecisionSummary decision={decided} run={run} />
        ) : (
          <>
            {gate}

            {run && run.state === 'done' && (
              <ul className="flex flex-col" aria-label="Находки по серьёзности">
                {SEVERITY_ORDER.map((s) => {
                  const n = counts[s];
                  return (
                    <li key={s} className={cn('flex items-center gap-2.5 border-b border-line py-2 last:border-0', !n && 'opacity-55')}>
                      <span className={cn('shrink-0', RULE_COLOR[s])}>{SEVERITY_ICON[s](15)}</span>
                      <span className="w-[76px] shrink-0 text-sm font-semibold text-ink">{RULE_LABEL[s]}</span>
                      <span className="min-w-0 flex-1 text-xs leading-4 text-ink-3">{RULE_SHORT[s]}</span>
                      <span
                        className={cn(
                          'tabular grid h-6 min-w-[26px] place-items-center rounded-xs px-1.5 text-sm font-bold',
                          n && s === 'critical' ? 'bg-critical text-white' : n && s === 'high' ? 'bg-high text-white' : 'bg-ink/[0.06] text-ink-2',
                        )}
                      >
                        {n}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex flex-col gap-2">
              {approveDisabledReason ? (
                <Tooltip content={approveDisabledReason}>
                  <span tabIndex={0} aria-label={approveDisabledReason} className="block rounded">{approveBtn}</span>
                </Tooltip>
              ) : approveBtn}
              {counts.critical > 0 && canDecide && (
                <p className="flex items-start gap-1.5 text-sm font-medium text-critical-ink" data-pw="approve-blocked-reason">
                  <LockKeyhole size={14} className="mt-0.5 shrink-0" />
                  {counts.critical} {criticalWord(counts.critical)} — публикация невозможна
                </p>
              )}
              <Button variant="board" size="md" className="w-full" disabled={!canDecide} onClick={() => setModal('changes')} iconLeft={<RotateCcw size={16} />} data-pw="decision-changes">
                Вернуть на доработку
              </Button>
              <Button variant="danger-outline" size="md" className="w-full" disabled={!canDecide} onClick={() => setModal('reject')} iconLeft={<Ban size={16} />} data-pw="decision-reject">
                Отклонить окончательно
              </Button>
            </div>

            <p className="flex items-start gap-2 border-t border-line pt-3 text-xs leading-4 text-ink-3">
              <Lock size={13} className="mt-px shrink-0" />
              Партнёр увидит решение, комментарий и отчёт. Внутренние заметки остаются в банке.
            </p>

            {submission.decision && !decided && submission.status !== 'in_review' && (
              <Tag size="sm">Последнее решение — во вкладке «История»</Tag>
            )}
          </>
        )}
      </div>

      {run && canDecide && (
        <>
          <ApproveModal open={modal === 'approve'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} onRefresh={refresh} />
          <ChangesModal open={modal === 'changes'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} onRefresh={refresh} />
          <RejectModal open={modal === 'reject'} onClose={() => setModal(null)} run={run} notesText={notesText} onSubmit={submit} onRefresh={refresh} />
        </>
      )}
    </aside>
  );
}
