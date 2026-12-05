import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import snackbar from '@bcc/bcc-design-miniapp/src/base/snackbar/global';
import { SUBMISSIONS } from '@shared/preflight/data';
import { getStatus, setStatus } from '@shared/preflight/state';
import type { PfSubmission, Status } from '@shared/preflight/types';
import { STATUS, VERDICT, countTags, plural, serviceView, timeline } from '@shared/preflight/view';

// Карточка заявки: путь заявки, вердикт платформы, ИБ (SecGate) и QA, решение проверяющего.
// В демо решение сохраняется на телефоне; настоящее решение принимается в консоли банка.

const DECIDED: Partial<Record<Status, { notice: 'success' | 'warning' | 'error'; title: string; text: string }>> = {
  approved: { notice: 'success', title: 'Заявка одобрена', text: 'Партнёр может публиковать мини-приложение.' },
  published: { notice: 'success', title: 'Одобрена и опубликована', text: 'Мини-приложение доступно клиентам супераппа.' },
  changes_requested: { notice: 'warning', title: 'Вернули на доработку', text: 'Партнёр получил отчёт с доказательствами и подсказками, как исправить.' },
  rejected: { notice: 'error', title: 'Отклонена окончательно', text: 'Партнёр получил причину и комментарий без технических деталей.' },
};

let current: PfSubmission | null = null;

BccPage({
  data: {
    sub: null as PfSubmission | null,
    status: STATUS.in_review,
    steps: [] as ReturnType<typeof timeline>,
    verdict: null as null | (typeof VERDICT)['blocked'],
    counts: [] as ReturnType<typeof countTags>,
    sec: null as null | ReturnType<typeof serviceView>,
    qa: null as null | ReturnType<typeof serviceView>,
    decided: null as null | { notice: string; title: string; text: string },
    blockReason: '',
    approveLabel: 'Одобрить',
  },

  onLoad(query: { id?: string }) {
    const found = SUBMISSIONS.filter((s) => s.id === query.id)[0];
    current = found ? { ...found, status: getStatus(found.id, found.status) } : null;
    this.render();
  },

  render() {
    const s = current;
    if (!s) {
      this.setData({ sub: null });
      return;
    }
    const run = s.run;
    const crit = run ? run.counts.critical : 0;
    const high = run ? run.counts.high : 0;
    this.setData({
      sub: s,
      status: STATUS[s.status],
      steps: timeline(s),
      verdict: run ? VERDICT[run.verdict] : null,
      counts: countTags(run ? run.counts : undefined),
      sec: run ? serviceView(run.security, 'Безопасность', 'SecGate: правила площадки') : null,
      qa: run ? serviceView(run.qa, 'QA', 'QA Preflight: сценарии на iOS и Android') : null,
      decided: DECIDED[s.status] || null,
      blockReason: crit ? `${crit} ${plural(crit, ['критичная находка', 'критичные находки', 'критичных находок'])} — одобрить нельзя` : '',
      approveLabel: crit ? 'Одобрение недоступно' : high ? 'Одобрить с принятием риска' : 'Одобрить',
    });
  },

  decide(status: Status, message: string) {
    if (!current) return;
    current = { ...current, status };
    setStatus(current.id, status);
    this.render();
    snackbar.showSuccess(message);
  },

  onApprove() {
    if (this.data.blockReason) return;
    this.decide('approved', this.data.approveLabel === 'Одобрить' ? 'Заявка одобрена' : 'Одобрено с принятием риска');
  },

  onReturn() {
    this.decide('changes_requested', 'Вернули на доработку: партнёр получит отчёт');
  },

  onReject() {
    this.decide('rejected', 'Заявка отклонена');
  },
});
