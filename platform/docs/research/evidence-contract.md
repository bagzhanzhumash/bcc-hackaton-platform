# Контракт файлов доказательств

Файлы лежат в `apps/web/public/evidence/<app-slug>/` и отдаются web как `/evidence/<app-slug>/<file>`.
Их записывает Playwright-скрипт из `apps/demo-miniapp` (реальный прогон демо-мини-приложения Coffee Go),
а сид-данные `apps/api` ссылаются на эти пути в `Finding.evidence[].url`.

Пока файлов нет, web показывает заглушку «Доказательство генерируется» (не падать на 404).

## coffee-go (Coffee Go 1.0.3, профили ios 390×844 и android 360×800)

| Файл | Что на кадре | Находка |
|---|---|---|
| `idor-client-b.png` | Клиент B открыл заказ клиента A по номеру (видно имя/телефон A) | Критичная, ИБ: IDOR между клиентами |
| `phone-in-console.png` | Консоль/журнал с телефоном и bankUserId в открытом виде | Критичная, ИБ: ПДн в логах |
| `network-third-party.png` | Перехваченный запрос с телефоном на сторонний домен analytics | Высокая, ИБ: передача ПДн без согласия |
| `pay-declined-ios.png` | Экран после отказа оплаты: белый экран/«undefined» вместо сообщения | Высокая, QA: мост оплаты, исход declined |
| `pay-timeout-android.png` | Бесконечный спиннер при таймауте оплаты | Высокая, QA: мост оплаты, исход timeout |
| `button-offscreen-android.png` | Кнопка «Оплатить» уходит за край на 360px | Средняя, QA: вёрстка Android |
| `back-loses-cart-ios.png` | После «назад» корзина пуста | Средняя, QA: навигация «назад» |
| `dark-theme-contrast.png` | Нечитаемый текст в тёмной теме | Средняя, QA: тёмная тема |
| `happy-path-ios.png` | Успешный заказ и оплата (пройденная проверка) | — |
| `menu-android.png` | Меню на Android (пройденная проверка) | — |
| `declined-flow-ios.webm` | Видео: агент оформляет заказ, банк отказывает, экран ломается | к `pay-declined-ios` |
| `idor-flow.webm` | Видео: A создаёт заказ, B открывает его по номеру | к `idor-client-b` |
| `happy-path-android.webm` | Видео: успешный сценарий на Android | — |

Секрет в бандле (`API_KEY` в `main.js`) показывается как evidence `kind: 'code'` с `content` — файл не нужен.
