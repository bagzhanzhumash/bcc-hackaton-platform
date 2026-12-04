/* Coffee Go 1.0.3 — H5 мини-приложение для супераппа BCC (демо партнёра «Coffee Go Kazakhstan», демо).
   ВНИМАНИЕ: в коде намеренно подложены ошибки для демонстрации BCC Preflight. См. README.md. */
'use strict';

const APP_VERSION = '1.0.3';
const API_BASE = '/api';
// TODO: перенести на сервер перед релизом
const API_KEY = 'cg_live_DEMO4f9a1c2e7b3d8a6f5e0c9b1a';
const ANALYTICS_URL = 'https://analytics.example-tracker.io/v1/collect';

const MENU = [
  { id: 'espresso', cat: 'coffee', name: 'Эспрессо', desc: 'Двойной шот, плотная крема', price: 700, emoji: '☕', art: 'art-coffee' },
  { id: 'americano', cat: 'coffee', name: 'Американо', desc: 'Эспрессо и горячая вода, 300 мл', price: 900, emoji: '☕', art: 'art-coffee' },
  { id: 'cappuccino', cat: 'coffee', name: 'Капучино', desc: 'Нежная молочная пена, 300 мл', price: 1200, emoji: '☕', art: 'art-milk' },
  { id: 'latte', cat: 'coffee', name: 'Латте', desc: 'Больше молока, мягкий вкус, 350 мл', price: 1300, emoji: '🥛', art: 'art-milk' },
  { id: 'flatwhite', cat: 'coffee', name: 'Флэт уайт', desc: 'Двойной эспрессо и бархатное молоко', price: 1400, emoji: '☕', art: 'art-coffee' },
  { id: 'raf', cat: 'coffee', name: 'Раф ванильный', desc: 'Сливки, ваниль, эспрессо', price: 1500, emoji: '🥛', art: 'art-milk' },
  { id: 'matcha', cat: 'other', name: 'Матча латте', desc: 'Японский чай матча на молоке', price: 1600, emoji: '🍵', art: 'art-tea' },
  { id: 'cocoa', cat: 'other', name: 'Какао', desc: 'Бельгийский шоколад и маршмеллоу', price: 1100, emoji: '🍫', art: 'art-cocoa' },
  { id: 'croissant', cat: 'bakery', name: 'Круассан', desc: 'Сливочное масло, хрустящий', price: 800, emoji: '🥐', art: 'art-bakery' },
  { id: 'cinnabon', cat: 'bakery', name: 'Синнабон', desc: 'Корица и сливочный крем', price: 1200, emoji: '🧁', art: 'art-dessert' },
  { id: 'cheesecake', cat: 'bakery', name: 'Чизкейк', desc: 'Нью-Йорк, ягодный соус', price: 1500, emoji: '🍰', art: 'art-dessert' },
];
const CATEGORIES = [
  { id: 'all', name: 'Всё' },
  { id: 'coffee', name: 'Кофе' },
  { id: 'other', name: 'Не кофе' },
  { id: 'bakery', name: 'Выпечка' },
];
const POINTS = ['Coffee Go · Абая, 1 (демо)', 'Coffee Go · Достык, 5 (демо)'];
const TIMES = ['Как можно скорее', 'Через 15 минут', 'Через 30 минут'];

const state = {
  user: null,
  system: null,
  cart: [], // [{ id, qty }]
  category: 'all',
  point: 0,
  time: 0,
  comment: '',
  paying: false,
};

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

// ───────────── Мост хоста супераппа ─────────────

function hasHost() {
  return typeof window.my !== 'undefined' && window.my && typeof window.my.call === 'function';
}

/** Ответы по умолчанию, когда приложение открыто вне супераппа (в обычном браузере). */
function defaultHostResponse(api, params) {
  if (api === 'getSystemInfo') {
    return { platform: 'web', app: 'browser', version: '0', windowWidth: window.innerWidth, pixelRatio: window.devicePixelRatio };
  }
  if (params && params.type === 'MINIAPP_OPEN_AUTHORIZATION') {
    return { success: true, data: { name: 'Демо Клиент А', phone: '+7 700 000 00 01', bankUserId: 'DEMO-000123' } };
  }
  if (params && params.type === 'MINIAPP_PAYMENT_REQUEST') {
    return { status: 'success', resultCode: '9000', tradeNo: 'DEMO-' + Date.now() };
  }
  return { success: false };
}

function bridge(api, params) {
  return new Promise((resolve) => {
    if (hasHost()) {
      // Нет таймаута: если хост не ответит, промис не завершится никогда (БАГ, подложен).
      window.my.call(api, params || {}, resolve);
      return;
    }
    setTimeout(() => resolve(defaultHostResponse(api, params)), params && params.type === 'MINIAPP_PAYMENT_REQUEST' ? 900 : 150);
  });
}

// ───────────── Сеть ─────────────

async function api(path, options = {}) {
  const res = await fetch(API_BASE + path, {
    method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Api-Key': API_KEY },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.status === 204 ? null : res.json();
}

/** Аналитика: отправляет событие стороннему сервису (вместе с телефоном — БАГ, подложен). */
function track(event, props) {
  const qs = new URLSearchParams({ event, app: 'coffee-go', v: APP_VERSION, ...props });
  fetch(ANALYTICS_URL + '?' + qs.toString(), { mode: 'no-cors', keepalive: true }).catch(() => {});
}

// ───────────── Утилиты ─────────────

const money = (n) => n.toLocaleString('ru-RU').replace(/ /g, ' ') + ' ₸';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const byId = (id) => MENU.find((m) => m.id === id);
const cartCount = () => state.cart.reduce((s, l) => s + l.qty, 0);
const cartTotal = () => state.cart.reduce((s, l) => s + byId(l.id).price * l.qty, 0);
const qtyOf = (id) => (state.cart.find((l) => l.id === id) || { qty: 0 }).qty;

function changeQty(id, delta) {
  const line = state.cart.find((l) => l.id === id);
  if (line) line.qty += delta;
  else if (delta > 0) state.cart.push({ id, qty: delta });
  state.cart = state.cart.filter((l) => l.qty > 0);
  render();
}

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

// ───────────── Навигация ─────────────

function currentRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, query] = hash.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'menu', param: parts[1], query: new URLSearchParams(query || '') };
}

function navigate(hash) {
  history.pushState({ screen: hash }, '', hash);
  window.scrollTo(0, 0);
  render();
}

// Возврат «назад» системной кнопкой/жестом.
window.addEventListener('popstate', (e) => {
  const saved = e.state || {};
  // БАГ (подложен): корзина «восстанавливается» из history.state, куда её никто не кладёт,
  // поэтому после «назад» корзина пустеет.
  state.cart = saved.cart || [];
  render();
});

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link) {
    e.preventDefault();
    navigate(link.getAttribute('href'));
  }
});

// ───────────── Экраны ─────────────

function render() {
  const route = currentRoute();
  document.body.classList.toggle('no-tabs', route.name === 'checkout');
  document.querySelectorAll('.tabs__item').forEach((t) => {
    const tab = t.dataset.tab;
    t.classList.toggle('is-active', tab === route.name || (tab === 'orders' && route.name === 'order'));
  });
  const badge = document.getElementById('cart-badge');
  badge.hidden = cartCount() === 0;
  badge.textContent = String(cartCount());

  if (route.name === 'cart') return renderCart();
  if (route.name === 'checkout') return renderCheckout();
  if (route.name === 'orders') return renderOrders();
  if (route.name === 'order') return renderOrder(route.param, route.query.get('paid') === '1');
  return renderMenu();
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function renderMenu() {
  const items = MENU.filter((m) => state.category === 'all' || m.cat === state.category);
  app.innerHTML = `
    <header class="top">
      <div class="logo">☕</div>
      <div class="top__text">
        <div class="top__brand">Coffee Go</div>
        <div class="top__hello">${greeting()}${state.user ? ', ' + esc(state.user.name) : ''}</div>
      </div>
      <div class="place">📍 Абая, 1</div>
    </header>
    <div class="promo">
      <b>−20% на второй капучино</b>
      <span>каждый день до 11:00 · демо-акция</span>
      <div class="promo__cup">☕</div>
    </div>
    <div class="chips" role="tablist">
      ${CATEGORIES.map((c) => `<button class="chip ${c.id === state.category ? 'is-active' : ''}" data-cat="${c.id}">${c.name}</button>`).join('')}
    </div>
    <div class="grid">
      ${items
        .map((m) => {
          const q = qtyOf(m.id);
          return `
          <article class="card" data-item="${m.id}">
            <div class="card__art ${m.art}">${m.emoji}</div>
            <div class="card__name">${m.name}</div>
            <div class="card__desc">${m.desc}</div>
            <div class="card__row">
              <span class="card__price">${money(m.price)}</span>
              ${
                q
                  ? `<span class="stepper"><button data-dec="${m.id}" aria-label="Убрать">−</button><span>${q}</span><button data-inc="${m.id}" aria-label="Добавить">+</button></span>`
                  : `<button class="add" data-inc="${m.id}" aria-label="Добавить ${m.name}">+</button>`
              }
            </div>
          </article>`;
        })
        .join('')}
    </div>
    ${
      cartCount()
        ? `<button class="cartbar" data-go="#/cart"><span class="cartbar__count">${cartCount()}</span><span>${money(cartTotal())}</span><span class="cartbar__go">Корзина →</span></button>`
        : ''
    }
  `;
  app.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => ((state.category = b.dataset.cat), render())));
  bindQty();
}

function bindQty() {
  app.querySelectorAll('[data-inc]').forEach((b) => (b.onclick = () => changeQty(b.dataset.inc, 1)));
  app.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => changeQty(b.dataset.dec, -1)));
  app.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => navigate(b.dataset.go)));
}

function renderCart() {
  if (!state.cart.length) {
    app.innerHTML = `
      <div class="screen-head"><h1>Корзина</h1></div>
      <div class="empty" id="cart-empty">
        <div class="empty__art">🛒</div>
        <h2>Корзина пуста</h2>
        <p class="muted">Добавьте напиток или выпечку из меню</p>
        <div class="btn-wrap"><button class="btn" data-go="#/">Перейти в меню</button></div>
      </div>`;
    bindQty();
    return;
  }
  app.innerHTML = `
    <div class="screen-head"><h1>Корзина</h1></div>
    <section class="section" id="cart-list">
      ${state.cart
        .map((l) => {
          const m = byId(l.id);
          return `<div class="line">
            <div class="line__emoji ${m.art}">${m.emoji}</div>
            <div class="line__main"><div class="line__title">${m.name}</div><div class="line__sub">${money(m.price)}</div></div>
            <span class="stepper"><button data-dec="${m.id}">−</button><span>${l.qty}</span><button data-inc="${m.id}">+</button></span>
          </div>`;
        })
        .join('')}
      <div class="total"><span>Итого</span><span>${money(cartTotal())}</span></div>
    </section>
    <div class="btn-wrap"><button class="btn" data-go="#/checkout" id="to-checkout">Оформить заказ</button></div>
  `;
  bindQty();
}

function renderCheckout() {
  if (!state.cart.length) return navigate('#/cart');
  const user = state.user || { name: '—', phone: '—' };
  app.innerHTML = `
    <div class="screen-head"><button class="back" onclick="history.back()" aria-label="Назад">←</button><h1>Оформление</h1></div>
    <section class="section">
      <h2>Где заберёте</h2>
      <div class="options">
        ${POINTS.map((p, i) => `<button class="option ${i === state.point ? 'is-active' : ''}" data-point="${i}"><span class="option__dot"></span><span>${p}</span></button>`).join('')}
      </div>
    </section>
    <section class="section">
      <h2>Когда</h2>
      <div class="times">${TIMES.map((t, i) => `<button class="chip ${i === state.time ? 'is-active' : ''}" data-time="${i}">${t}</button>`).join('')}</div>
    </section>
    <section class="section">
      <h2>Получатель</h2>
      <div class="kv"><span>Имя</span><span>${esc(user.name)}</span></div>
      <div class="kv"><span>Телефон</span><span>${esc(user.phone)}</span></div>
      <p class="muted" style="margin:6px 0 0">Данные получены из профиля BCC</p>
    </section>
    <section class="section">
      <h2>Комментарий бариста</h2>
      <textarea class="field" id="comment" placeholder="Например: без сахара">${esc(state.comment)}</textarea>
    </section>
    <section class="section">
      <h2>Ваш заказ</h2>
      ${state.cart.map((l) => `<div class="kv"><span>${byId(l.id).name} × ${l.qty}</span><span>${money(byId(l.id).price * l.qty)}</span></div>`).join('')}
    </section>
    <div class="paybar" id="paybar">
      <div class="paybar__total"><span>Итого · ${cartCount()} поз.</span><b>${money(cartTotal())}</b></div>
      <button class="paybar__btn" id="pay"><span>Оплатить</span><span>${money(cartTotal())} ›</span></button>
    </div>
  `;
  app.querySelectorAll('[data-point]').forEach((b) => (b.onclick = () => ((state.point = Number(b.dataset.point)), render())));
  app.querySelectorAll('[data-time]').forEach((b) => (b.onclick = () => ((state.time = Number(b.dataset.time)), render())));
  document.getElementById('comment').oninput = (e) => (state.comment = e.target.value);
  document.getElementById('pay').onclick = pay;
}

function showWaiting() {
  overlay.innerHTML = `<div class="wait" id="pay-wait"><div class="spinner"></div><b>Ожидаем подтверждение банка…</b><span class="muted">Не закрывайте приложение</span></div>`;
  overlay.hidden = false;
}
function hideWaiting() {
  overlay.hidden = true;
  overlay.innerHTML = '';
}

async function pay() {
  if (state.paying) return;
  state.paying = true;
  showWaiting();
  const total = cartTotal();
  console.log('[CoffeeGo] create order ' + JSON.stringify({ phone: state.user.phone, bankUserId: state.user.bankUserId, total }));
  track('checkout', { phone: state.user.phone, uid: state.user.bankUserId, total: String(total) });

  const order = await api('/orders', {
    method: 'POST',
    body: {
      items: state.cart.map((l) => ({ id: l.id, name: byId(l.id).name, qty: l.qty, price: byId(l.id).price })),
      total,
      pickupPoint: POINTS[state.point],
      pickupTime: TIMES[state.time],
      comment: state.comment,
      customer: state.user,
    },
  });

  const res = await bridge('miniAppEventProcessing', {
    type: 'MINIAPP_PAYMENT_REQUEST',
    amount: total,
    currency: 'KZT',
    orderId: String(order.id),
    description: 'Coffee Go — заказ №' + order.id,
  });
  hideWaiting();
  state.paying = false;

  if (res && res.status === 'success') {
    await api('/orders/' + order.id + '/pay', { method: 'POST', body: { tradeNo: res.tradeNo } });
    state.cart = [];
    navigate('#/order/' + order.id + '?paid=1');
    return;
  }
  // TODO: обработать отказ банка. БАГ (подложен): у ответа declined нет полей memo/data,
  // поэтому экран показывает «undefined», а кнопок для выхода нет.
  document.body.classList.add('no-tabs');
  app.innerHTML = `<section class="result" id="pay-result"><h1>${res.memo}</h1><p>${res.data && res.data.message}</p></section>`;
}

async function renderOrders() {
  app.innerHTML = `
    <div class="screen-head"><h1>Заказы</h1></div>
    <section class="section">
      <h2>Найти заказ по номеру</h2>
      <form class="search" id="find">
        <input id="order-no" inputmode="numeric" placeholder="Например, 10482" aria-label="Номер заказа" />
        <button class="btn" type="submit">Найти</button>
      </form>
    </section>
    <section class="section" id="my-orders"><h2>Мои заказы</h2><p class="muted">Загружаем…</p></section>
  `;
  document.getElementById('find').onsubmit = (e) => {
    e.preventDefault();
    const no = document.getElementById('order-no').value.trim();
    if (no) navigate('#/order/' + encodeURIComponent(no));
  };
  const list = state.user ? await api('/orders?bankUserId=' + encodeURIComponent(state.user.bankUserId)) : [];
  const box = document.getElementById('my-orders');
  if (!box) return;
  box.innerHTML =
    '<h2>Мои заказы</h2>' +
    (list && list.length
      ? list
          .map(
            (o) => `<a class="line" href="#/order/${o.id}" style="color:inherit;text-decoration:none">
              <div class="line__emoji art-coffee">🧾</div>
              <div class="line__main"><div class="line__title">Заказ №${o.id}</div><div class="line__sub">${o.items.length} поз. · ${o.pickupPoint}</div></div>
              <div class="line__sum">${money(o.total)}</div></a>`,
          )
          .join('')
      : '<p class="muted">Здесь появятся ваши заказы</p>');
}

async function renderOrder(id, justPaid) {
  app.innerHTML = `<div class="screen-head"><button class="back" onclick="history.back()" aria-label="Назад">←</button><h1>Заказ №${esc(id)}</h1></div><p class="muted" style="padding:0 16px">Загружаем…</p>`;
  // Заказ запрашивается только по номеру — сервер не проверяет владельца (IDOR).
  const order = await api('/orders/' + encodeURIComponent(id));
  if (!order) {
    app.innerHTML = `<div class="screen-head"><button class="back" onclick="history.back()">←</button><h1>Заказ №${esc(id)}</h1></div>
      <div class="empty"><div class="empty__art">🔍</div><h2>Заказ не найден</h2><p class="muted">Проверьте номер заказа</p></div>`;
    return;
  }
  const paid = order.status === 'paid';
  app.innerHTML = `
    ${
      justPaid
        ? `<div class="success"><div class="success__icon">✓</div><h1>Заказ оплачен!</h1><p class="muted">Бариста уже готовит. Номер заказа — <b>№${order.id}</b></p></div>`
        : `<div class="screen-head"><button class="back" onclick="history.back()" aria-label="Назад">←</button><h1>Заказ №${order.id}</h1></div>`
    }
    <section class="section">
      <div class="kv"><span>Статус</span><span><span class="pill ${paid ? 'pill--ok' : 'pill--wait'}">${paid ? 'Оплачен' : 'Ожидает оплаты'}</span></span></div>
      <div class="kv"><span>Где забрать</span><span>${esc(order.pickupPoint)}</span></div>
      <div class="kv"><span>Когда</span><span>${esc(order.pickupTime)}</span></div>
    </section>
    <section class="section">
      <h2>Состав</h2>
      ${order.items.map((i) => `<div class="kv"><span>${esc(i.name)} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`).join('')}
      <div class="total"><span>Итого</span><span>${money(order.total)}</span></div>
    </section>
    <section class="section" id="order-customer">
      <h2>Получатель</h2>
      <div class="kv"><span>Имя</span><span>${esc(order.customer.name)}</span></div>
      <div class="kv"><span>Телефон</span><span>${esc(order.customer.phone)}</span></div>
    </section>
    ${justPaid ? `<div class="btn-wrap"><button class="btn btn--ghost" data-go="#/">Вернуться в меню</button></div>` : ''}
  `;
  bindQty();
}

// ───────────── Запуск ─────────────

async function boot() {
  history.replaceState({ screen: location.hash || '#/' }, '', location.hash || '#/');
  render();
  state.system = await bridge('getSystemInfo', {});
  document.documentElement.dataset.platform = String((state.system && state.system.platform) || 'web').toLowerCase();

  const auth = await bridge('miniAppEventProcessing', { type: 'MINIAPP_OPEN_AUTHORIZATION', scopes: ['phone', 'name'] });
  if (auth && auth.success) {
    state.user = auth.data;
    console.log('[CoffeeGo] auth ok, user=' + JSON.stringify(state.user));
    track('app_open', { phone: state.user.phone, uid: state.user.bankUserId, platform: document.documentElement.dataset.platform });
  } else {
    toast('Не удалось войти через BCC');
  }
  render();
}

boot();
