# BCC Preflight — монорепо

Проверка мини-приложений партнёров перед публикацией в суперапп BCC: автоматические проверки безопасности (ИБ) и работоспособности (QA), окончательное решение — за проверяющим банка.

| Папка | Что это | Как запустить |
|---|---|---|
| [`platform/`](platform/README.md) | Платформа: портал партнёра, консоль проверяющего, API с провайдерами ИБ/QA, демо-мини-приложение Coffee Go, e2e | `cd platform && npm install && npm run dev` |
| [`secgate/`](secgate/README.md) | BCC Security Gate: проверка безопасности мини-аппа — правила площадки и агенты DeepSeek, HTTP-сервис `POST /scan`, интерфейс оператора | `cd secgate/scanner && npm install && npm run serve` (порт 8790) |
| [`miniapp/`](miniapp/README.md) | Мини-апп Preflight для mPaaS: очередь заявок и карточка с вердиктом, ИБ и QA на дизайн-системе BCC | открыть папку в BCCGalaxy (`npm install` внутри) |
| [`QA/`](QA/README.md) | QA-сервис: агент проходит сценарии мини-приложения в симуляторе BCCGalaxy (iOS/Android) и выдаёт отчёт `runs/<прогон>/report.json` | `cd QA && npm install && npm run qa` (macOS, BCCGalaxy, VPN) |

Платформа подключает QA-сервис через провайдер `preflight-qa` (`QA_PROVIDER=preflight-qa`), а SecGate — через провайдер ИБ `secgate`, см. `platform/apps/api/README.md`.

Карта работ и тикеты — GitHub Issues, карта «BCC Preflight — платформа проверки мини-приложений» (#1).
