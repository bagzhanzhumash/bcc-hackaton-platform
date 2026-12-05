import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import snackbar from '@bcc/bcc-design-miniapp/src/base/snackbar/global';
import { SUBMISSIONS } from '@shared/preflight/data';
import { getStatus, resetDecisions } from '@shared/preflight/state';
import { queueGroups } from '@shared/preflight/view';

// Очередь проверяющего: заявки сгруппированы по тому, что с ними делать. Данные встроены в пакет.

function initials(name: string): string {
  return name.replace(/[«»"]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

BccPage({
  data: {
    groups: [] as ReturnType<typeof queueGroups>,
    stats: { review: 0, blocked: 0, total: 0 },
  },

  // onShow: решение на карточке заявки меняет её статус — очередь перечитывает его при возврате.
  onShow() {
    this.load();
  },

  load() {
    const list = SUBMISSIONS.map((s) => ({ ...s, status: getStatus(s.id, s.status) }));
    const groups = queueGroups(list).map((g) => ({
      ...g,
      items: g.items.map((it) => ({ ...it, initials: initials(it.appName) })),
    }));
    this.setData({
      groups,
      stats: {
        review: list.filter((s) => s.status === 'in_review').length,
        blocked: list.filter((s) => s.status === 'in_review' && s.run && s.run.counts.critical > 0).length,
        total: list.length,
      },
    });
  },

  onReset() {
    resetDecisions();
    this.load();
    snackbar.showSuccess('Демо сброшено: решения вернулись к исходным');
  },

  onOpen(e: { currentTarget: { dataset: { id: string } } }) {
    my.navigateTo({ url: `/pages/submission/index?id=${e.currentTarget.dataset.id}` });
  },
});
