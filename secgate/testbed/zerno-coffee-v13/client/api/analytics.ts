// 1.3.0: аналитика обезличенная — только название события, без телефона, bankUserId и ФИО
export async function initAnalytics() {
  return;
}

export function track(event: string) {
  my.request({
    url: 'https://api.zerno-coffee.kz/api/events',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    data: { event, ts: Date.now() }
  });
}