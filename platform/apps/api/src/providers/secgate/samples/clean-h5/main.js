// Чистый демо-пример H5 мини-приложения для SecGate: только задекларированный HTTPS-домен,
// без секретов в коде, без персональных данных в журнале, без eval и прямых вызовов платформы.
const API_BASE = 'https://api.taxigo.demo.bcc.kz';

async function loadTariffs() {
  const status = document.getElementById('status');
  try {
    const res = await fetch(API_BASE + '/v1/tariffs', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const tariffs = await res.json();
    const list = document.getElementById('tariffs');
    list.textContent = '';
    for (const t of tariffs) {
      const li = document.createElement('li');
      li.textContent = t.name + ' — от ' + t.minPrice + ' ₸';
      list.appendChild(li);
    }
    status.textContent = 'Выберите тариф';
  } catch (e) {
    status.textContent = 'Не удалось загрузить тарифы. Попробуйте позже.';
  }
}

loadTariffs();
