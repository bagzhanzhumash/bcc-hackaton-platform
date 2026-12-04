---
type: task
status: closed
assignee:
blocked_by: [2]
---
## Question
Сделать `apps/demo-miniapp` — H5 Coffee Go с подложенными багами (IDOR заказа, телефон в логах, ключ в бандле, кнопка за краем на 360px, ошибка при отказе оплаты, потеря заказа по «назад») и Playwright-скрипт, который записывает реальные скриншоты/видео в `apps/web/public/evidence/` для мок-находок.

## Resolution

H5 Coffee Go 1.0.3 — `apps/demo-miniapp` (см. [`apps/demo-miniapp/README.md`](../../../apps/demo-miniapp/README.md)), сервер `server.mjs` на node:http (127.0.0.1:5180) с мок-бэкендом партнёра.

- Подложены все 9 багов из [`docs/research/evidence-contract.md`](../../research/evidence-contract.md): IDOR, ПДн в console.log, `API_KEY sk_live_…` в `main.js:8`, телефон на analytics.example-tracker.io, «undefined» при отказе оплаты, бесконечный спиннер при таймауте, кнопка за краем на 360 px, «назад» очищает корзину, нечитаемая тёмная тема.
- `capture-evidence.mjs` (chromium из @playwright/test, профили iOS 390×844 и Android 360×800, фальшивый хост BCC) записывает 13 файлов в `apps/web/public/evidence/coffee-go/`; кадры «Инспектор Preflight» (1280×760) — консоль и перехваченный запрос с подсветкой ПДн.
- Тест-клиенты и номера заказов совпадают с фикстурами web и сидом API.
- Код-ревью перед презентацией: альбомные кадры инспектора в консоли проверяющего и отчёте партнёру теперь показываются целиком, без рамки телефона.
- Открыто: `apps/demo-miniapp` нет в `package-lock.json` (нужно `npm install --package-lock-only`).
