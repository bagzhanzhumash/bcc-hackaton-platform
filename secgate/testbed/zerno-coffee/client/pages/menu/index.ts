import BccPage from '@bcc/bcc-design-miniapp/src/core/plugins/pageWrapper';
import { identityBridge } from '@shared/api/platform';
import { initAnalytics, track } from '../../api/analytics';
import * as cart from '../../model/cart';

const MENU = [
  { id: 1, title: 'Капучино', price: 1400 },
  { id: 2, title: 'Латте', price: 1500 },
  { id: 3, title: 'Раф ванильный', price: 1800 },
  { id: 4, title: 'Круассан', price: 1100 }
];

BccPage({
  data: {
    menu: MENU,
    count: 0,
    greeting: ''
  },

  async onLoad() {
    const me = await identityBridge.getIdentity();
    console.log('[menu] user', me.bankUserId, me.phoneNumber, me.firstName);
    this.setData({ greeting: 'Привет, ' + me.firstName });
    await initAnalytics();
    track('menu_open');
  },

  onAdd(e: { currentTarget: { dataset: { id: number } } }) {
    const item = MENU.find((m) => m.id === e.currentTarget.dataset.id);
    if (!item) return;
    cart.add(item);
    track('add_to_cart', { id: item.id });
    this.setData({ count: cart.count() });
  },

  onOpenCart() {
    my.navigateTo({ url: '/pages/cart/index' });
  },

  onOpenPromo() {
    my.navigateTo({ url: '/pages/promo/index' });
  }
});
