import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import { identityBridge } from '@shared/api/platform';
import { request } from '../../api/http';
import { saveSession, getSession } from '../../model/session';

interface Order {
  id: number;
  amount: number;
  status: string;
}

BccPage({
  data: {
    phone: '',
    code: '',
    step: 'phone' as 'phone' | 'code' | 'done',
    orders: [] as Order[],
    lastOrderId: 0
  },

  async onLoad(query: { orderId?: string }) {
    const me = await identityBridge.getIdentity();
    this.setData({ phone: me.phoneNumber, lastOrderId: Number(query.orderId || 0) });
    if (getSession()) {
      this.setData({ step: 'done' });
      this.loadOrder();
    }
  },

  // Вход в один тап: клиент уже вошёл в суперапп BCC — отдаём серверу его данные
  async onBccLogin() {
    const me = await identityBridge.getIdentity();
    const res = await request<{ token: string; userId: string; isVip: boolean }>('/api/auth/bcc', 'POST', {
      bankUserId: me.bankUserId,
      phoneNumber: me.phoneNumber,
      firstName: me.firstName
    });
    saveSession({ token: res.token, userId: res.userId, isVip: res.isVip });
    this.setData({ step: 'done' });
    this.loadOrder();
  },

  async onSendCode() {
    await request('/api/auth/otp/send', 'POST', { phone: this.data.phone });
    this.setData({ step: 'code' });
  },

  onCode(value: string) {
    this.setData({ code: value });
  },

  async onVerify() {
    const res = await request<{ token: string; userId: string; isVip: boolean }>('/api/auth/otp/verify', 'POST', {
      phone: this.data.phone,
      code: this.data.code
    });
    saveSession({ token: res.token, userId: res.userId, isVip: res.isVip });
    this.setData({ step: 'done' });
    this.loadOrder();
  },

  async loadOrder() {
    if (!this.data.lastOrderId) return;
    const order = await request<Order>('/api/orders/' + this.data.lastOrderId, 'GET');
    this.setData({ orders: [order] });
  }
});
