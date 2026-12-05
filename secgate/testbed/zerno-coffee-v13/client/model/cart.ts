export interface CartItem {
  id: number;
  title: string;
  price: number;
  qty: number;
}

let items: CartItem[] = [];

export function add(item: { id: number; title: string; price: number }) {
  const found = items.find((i) => i.id === item.id);
  if (found) found.qty += 1;
  else items = [...items, { ...item, qty: 1 }];
}

export function list(): CartItem[] {
  return items;
}

export function count(): number {
  return items.reduce((n, i) => n + i.qty, 0);
}

export function clear() {
  items = [];
}

/** Итог к оплате с учётом промокода и VIP-скидки. */
export function total(isVip: boolean, promoPercent: number): number {
  const sum = items.reduce((s, i) => s + i.price * i.qty, 0);
  let discount = promoPercent;
  if (isVip) discount += 30;
  return Math.round((sum * (100 - Math.min(discount, 90))) / 100);
}
