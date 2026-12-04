import { StepperDesktop } from 'bcc-design';
import type { StepperDesktopItem } from 'bcc-design';
import type { StatusEvent, Submission, SubmissionStatus } from '@preflight/shared';
import { formatDate } from '../../components';

export function lastEvent(history: StatusEvent[], ...statuses: SubmissionStatus[]): StatusEvent | undefined {
  return [...history].reverse().find((e) => statuses.includes(e.status));
}

const short = (iso?: string) => (iso ? formatDate(iso) : undefined);

/** Путь заявки: Черновик → Автопроверка → На ревью → Решение → Опубликована. */
export function StatusPath({ submission }: { submission: Submission }) {
  const { status, history, createdAt, versions } = submission;
  const versionNote = versions.length > 1 ? `подача №${versions.length}` : undefined;

  const autoAt = lastEvent(history, 'auto_check')?.at;
  const reviewAt = lastEvent(history, 'in_review')?.at;
  const decisionEv = lastEvent(history, 'approved', 'changes_requested', 'rejected');
  const publishedAt = lastEvent(history, 'published')?.at;

  const steps: StepperDesktopItem[] = [
    { title: 'Черновик', description: short(createdAt), status: 'completed' },
    { title: 'Автопроверка', description: status === 'auto_check' ? 'Идёт сейчас' : short(autoAt) ?? versionNote, status: 'completed' },
    { title: 'На ревью', description: status === 'in_review' ? 'Изучает проверяющий' : short(reviewAt), status: 'completed' },
    { title: 'Решение', status: 'static' },
    { title: 'Опубликована', status: 'static' },
  ];

  switch (status) {
    case 'draft':
      steps[0].status = 'active';
      steps[1].status = steps[2].status = 'static';
      steps[1].description = steps[2].description = undefined;
      break;
    case 'auto_check':
      steps[1].status = 'active';
      steps[1].description = versionNote ? `Идёт сейчас · ${versionNote}` : 'Идёт сейчас';
      steps[2].status = 'static';
      steps[2].description = undefined;
      break;
    case 'in_review':
      steps[2].status = 'active';
      break;
    case 'changes_requested':
      steps[3] = { title: 'На доработке', description: short(decisionEv?.at), status: 'warning', tooltipText: 'Исправьте замечания и подайте новую версию' };
      break;
    case 'rejected':
      steps[3] = { title: 'Отклонена', description: short(decisionEv?.at), status: 'error' };
      steps.pop(); // решение окончательное — шага «Опубликована» нет
      break;
    case 'approved':
      steps[3] = { title: 'Одобрена', description: short(decisionEv?.at), status: 'completed' };
      steps[4] = { title: 'Опубликована', description: 'Ждёт вашей публикации', status: 'active' };
      break;
    case 'published':
      steps[3] = { title: 'Одобрена', description: short(decisionEv?.at), status: 'completed' };
      steps[4] = { title: 'Опубликована', description: short(publishedAt), status: 'completed' };
      break;
  }

  return (
    <div className="pf-panel pp-stepper pp-no-print-bg" data-pw="status-path">
      <StepperDesktop steps={steps} orientation="horizontal" descriptionShow substepsShow={false} />
    </div>
  );
}
