import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import { request } from '../../api/http';

BccPage({
  data: {
    code: '',
    error: ''
  },

  onCode(value: string) {
    this.setData({ code: value, error: '' });
  },

  async onApply() {
    try {
      const res = await request<{ percent: number }>('/api/loyalty/promo', 'POST', { code: this.data.code });
      my.navigateTo({ url: '/pages/cart/index?promo=' + res.percent });
    } catch (e) {
      this.setData({ error: 'Промокод не подошёл' });
    }
  }
});
