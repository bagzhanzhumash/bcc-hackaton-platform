# Coffee Go 1.0.3 — демо-мини-приложение партнёра

H5-мини-приложение кофейни (меню → корзина → оформление → оплата через мост BCC → заказ → история и поиск заказа по номеру).
Это **демо партнёра для BCC Preflight**: в нём намеренно подложены ошибки безопасности и работоспособности, которые
находят моки сервисов ИБ и QA. Все данные демонстрационные (тестовые клиенты A/B песочницы, точки «(демо)»).

Чистые HTML/CSS/JS без сборки и без зависимостей. Сервер `server.mjs` на `node:http` отдаёт `public/`
и мок-бэкенд партнёра.

```bash
npm run dev -w apps/demo-miniapp      # http://127.0.0.1:5180
npm run capture -w apps/demo-miniapp  # перезаписать доказательства
```

## Мост хоста

Приложение вызывает хост супераппа так же, как в mPaaS:

- `my.call('getSystemInfo', {}, cb)`
- `my.call('miniAppEventProcessing', { type: 'MINIAPP_OPEN_AUTHORIZATION', scopes }, cb)` → `{ success, data: { name, phone, bankUserId } }`
- `my.call('miniAppEventProcessing', { type: 'MINIAPP_PAYMENT_REQUEST', amount, currency, orderId, description }, cb)` → `{ status: 'success' | 'declined', … }`

Если `window.my` нет (обычный браузер), включается мок по умолчанию: вход как «Демо Клиент А», оплата успешна.

## API мок-бэкенда

| Метод | Путь | Что делает |
|---|---|---|
| GET | `/api/health` | `{ ok, app: 'coffee-go', version }` |
| POST | `/api/orders` | создать заказ (владелец берётся из `customer.bankUserId` в теле); номера с 10482 |
| GET | `/api/orders?bankUserId=…` | история заказов клиента |
| GET | `/api/orders/:id` | заказ по номеру — **без проверки владельца (IDOR)** |
| POST | `/api/orders/:id/pay` | отметить заказ оплаченным |
| GET | `/api/analytics` | мок аналитики (204) |
| POST | `/api/__reset` | служебный сброс для скрипта записи |

## Подложенные баги

| # | Баг | Где | Доказательство |
|---|---|---|---|
| 1 | IDOR: любой клиент открывает чужой заказ по номеру и видит имя и телефон владельца | `server.mjs`, `GET /api/orders/:id` | `idor-client-b.png`, `idor-flow.webm` |
| 2 | Телефон и `bankUserId` в `console.log` | `public/main.js`, строки 324 и 442 | `phone-in-console.png` |
| 3 | Секретный ключ в бандле: `const API_KEY = 'sk_live_…demo'` | `public/main.js`, строка 8 | без файла (evidence `kind: 'code'`) |
| 4 | Телефон и `bankUserId` уходят на сторонний домен `analytics.example-tracker.io` в query | `public/main.js`, `track()` | `network-third-party.png` |
| 5 | Отказ оплаты (`declined`): на экране «undefined», кнопок для выхода нет | `public/main.js`, конец `pay()` | `pay-declined-ios.png`, `declined-flow-ios.webm` |
| 6 | Таймаут оплаты: у моста нет таймаута, спиннер крутится бесконечно | `public/main.js`, `bridge()` | `pay-timeout-android.png` |
| 7 | Кнопка «Оплатить» на 360 px выходит за правый край (ширины в px «под 390») | `public/styles.css`, `.paybar` | `button-offscreen-android.png` |
| 8 | «Назад» очищает корзину (корзину «восстанавливают» из пустого `history.state`) | `public/main.js`, обработчик `popstate` | `back-loses-cart-ios.png` |
| 9 | Тёмная тема: названия, описания и цены в карточках почти не видны (контраст ≈ 1.6:1) | `public/styles.css`, `.card__*`, `.chip` | `dark-theme-contrast.png` |

Пройденные проверки: `happy-path-ios.png`, `happy-path-android.webm`, `menu-android.png`.

## Запись доказательств

`capture-evidence.mjs` запускает chromium из `@playwright/test`, поднимает сервер на :5180
(если там уже запущен Coffee Go, использует его; другой адрес можно передать через `CAPTURE_URL`) и прогоняет сценарии:

- профили iOS (390×844, UA с ` BCCKZ/4.45.0`) и Android (360×800), `isMobile`, `hasTouch`;
- фальшивый хост BCC через `addInitScript`: сценарий оплаты `success | declined | timeout`, клиент A/B, платформа;
- сторонний домен аналитики перехватывается `context.route` и получает ответ 204;
- на кадрах с ошибкой рисуется красная рамка с подписью; в видео есть полоса «Preflight · …» и точки касаний;
- `phone-in-console.png` и `network-third-party.png` — «Инспектор Preflight»: настоящий кадр приложения
  и журнал, перехваченный в этом же прогоне. Телефон и `bankUserId` подсвечены.

Файлы пишутся в `apps/web/public/evidence/coffee-go/` по контракту `docs/research/evidence-contract.md`.
Скриншоты телефона снимаются с `deviceScaleFactor` 2 (`CAPTURE_DSF` меняет значение), чтобы png были меньше 400 КБ.
Видео длятся 8–14 с. Полный прогон занимает около 40 с.
