import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import { request } from '../../api/http';
import { track } from '../../api/analytics';
import * as cart from '../../model/cart';
import { getSession } from '../../model/session';

BccPage({
  data: {
    items: [] as cart.CartItem[],
    total: 0,
    promoPercent: 0,
    paying: false
  },

  onLoad(query: { autopay?: string; promo?: string }) {
    this.refresh(Number(query.promo || 0));

    // Быстрый повтор заказа из пуша «Ваш обычный кофе?»
    if (query.autopay === '1') {
      this.onPay();
    }
  },

  refresh(promoPercent: number) {
    const session = getSession();
    this.setData({
      items: cart.list(),
      promoPercent,
      total: cart.total(!!(session && session.isVip), promoPercent)
    });
  },

  async onPay() {
    if (this.data.paying) return;
    this.setData({ paying: true });

    const session = getSession();
    const order = await request<{ orderId: number; tradeNo: string }>('/api/orders', 'POST', {
      items: cart.list(),
      amount: this.data.total,
      isVip: !!(session && session.isVip),
      promoPercent: this.data.promoPercent
    });
    track('checkout', { orderId: order.orderId, amount: this.data.total });

    my.tradePay({
      tradeNO: order.tradeNo,
      success: async () => {
        // сообщаем серверу, что оплата прошла: он отдаст заказ и начислит кешбэк
        await request('/api/orders/' + order.orderId + '/confirm', 'POST', { paid: true });
        cart.clear();
        this.setData({ paying: false });
        my.redirectTo({ url: '/pages/profile/index?orderId=' + order.orderId });
      },
      fail: () => this.setData({ paying: false })
    });
  }
});
