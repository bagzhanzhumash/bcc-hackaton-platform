# BCC Preflight API (`apps/api`)

REST API платформы BCC Preflight на Node и Hono. Сервисы ИБ и QA сейчас работают как моки за интерфейсами провайдеров. Контракт описан в `packages/shared/src/index.ts`, термины — в `CONTEXT.md`.

## Запуск

```bash
npm run dev -w apps/api                              # http://localhost:8787/api, tsx watch
PREFLIGHT_RUN_SECONDS=8 npm run dev -w apps/api      # короткие прогоны для e2e
npm run typecheck -w apps/api
```

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `PORT` | `8787` | Порт сервера |
| `PREFLIGHT_RUN_SECONDS` | `75` | Длительность мок-прогона |
| `PREFLIGHT_DB_FILE` | `apps/api/data/db.json` | JSON-база (в `.gitignore`) |
| `SECURITY_PROVIDER` / `QA_PROVIDER` | `mock` | `mock` или `http` |
| `SECURITY_API_URL` / `QA_API_URL` | — | Адреса реальных сервисов (нужны при `http`) |
| `SECURITY_API_TOKEN` / `QA_API_TOKEN` | — | Bearer-токен к сервисам, необязательно |

Данные живут в памяти и сохраняются в `data/db.json`, при старте загружаются оттуда. Если базы нет, записывается сид. `POST /api/demo/reset` возвращает сид и заново запускает живой прогон у SUB-1006. Чтобы начать с чистого сида, удалите `data/db.json`.

## Эндпоинты

Все пути из комментария в `packages/shared`. Ошибки приходят как JSON `{ error }`, текст по-русски.

- `GET /api/submissions?partner=<имя>` — список заявок. Без `partner` возвращаются все (для проверяющего).
- `POST /api/submissions` — создать заявку: статус сразу `auto_check`, прогон стартует. Для H5 нужен `ownershipToken`, который проходит проверку владения доменом. Пароли тест-клиентов хранятся только как scrypt-хэш, в ответе — `hasPassword: true`.
- `GET /api/submissions/:id[?partner=]` — `SubmissionDetail` с полными находками, включая `internalNote`. С `?partner=<имя>` — представление для портала партнёра: без `internalNote` (в находках и в `decision`), секреты замаскированы, чужая заявка — 404.
- `GET /api/submissions/:id/report[?partner=]` — санитизированный `PartnerReport`:
  - `internalNote` вырезан, значения секретов замаскированы до префикса (`sk_live_4f…***`);
  - `mustFix` — все critical и high без принятого риска;
  - `canFixLater` — medium, low и high с принятым риском;
  - для `rejected` — только `reasonCode`, `reasonLabel` и `comment`, списки пустые.
- `POST /api/submissions/:id/decision` — решение проверяющего, только из статуса `in_review`:
  - 409, если `approved` при critical или при high без `acceptedRisks` (нужны `justification` и `fixDeadline`);
  - 400, если `changes_requested` без `comment` или `rejected` без `reasonCode`.
- `POST /api/submissions/:id/resubmit` — новая версия и новый прогон, только из `changes_requested`. Если такая версия уже подавалась — 409.
- `POST /api/submissions/:id/publish` — перевод `approved` → `published`.
- `GET /api/runs/:id[?partner=]` — полный `CheckRun`. Живой экран опрашивает его раз в секунду. С `?partner=` — без `internalNote` и с маскированием секретов.
- `POST /api/ownership/token {domain}` — возвращает `{ token: PF-XXXX-XXXX, fileUrl, dnsRecord, instructions[] }`.
- `POST /api/ownership/verify {domain, token, method?}` — возвращает `{ verified, method, checkedAt, reason? }`. Это мок: проходят `*.demo.bcc.kz`, `*.test`, `localhost`. Для остальных доменов `verified: false` и понятная причина в `reason`.
- `POST /api/demo/reset` — возвращает `{ ok: true }`.
- `GET /api/health` — показывает, какие провайдеры включены.

## Как устроено

```
src/
  index.ts                  запуск: загрузка/сид базы, возобновление прогонов, сервер
  app.ts                    маршруты Hono, CORS (только localhost), логгер, ошибки → { error }
  store.ts                  хранилище в памяти + data/db.json
  seed.ts                   сидовые заявки SUB-1001…1007, даты относительно «сейчас»
  catalog/checks.ts         каталог 52 проверок, перенесён из docs/research/checks-catalog.md
  providers/
    types.ts                SecurityScanProvider, QaTestProvider: точка замены моков
    index.ts                выбор реализации по env
    mock/                   моки, которые «живут» по времени (plan.ts), и профили находок (profiles.ts)
    http/                   заготовка клиентов к реальным сервисам
  services/
    runOrchestrator.ts      запуск провайдеров, опрос раз в секунду, слияние, вердикт, auto_check → in_review
    verdict.ts              счётчики и правила вердикта
    submissions.ts          команды и правила переходов, отчёт партнёру
    ownership.ts            подтверждение владения доменом (мок)
```

**Вердикт** (каталог, §4):

- есть critical — `blocked`;
- иначе есть high или medium — `ready_with_warnings`;
- только low или находок нет — `ready`.

Пропущенная critical-проверка (если причина не в незаявленном разрешении) или сервис в состоянии `error` не дают вердикт выше `ready_with_warnings`.

**Профили моков** выбираются детерминированно (`providers/mock/profiles.ts`):

- «Coffee Go», первая подача 1.0.3 или 1.0.4 — полный набор: 3 critical (IDOR, ПДн в журнале, ключ в бандле), 3 high, 3 medium, 2 low. Доказательства лежат по путям `/evidence/coffee-go/...` из `docs/research/evidence-contract.md`.
- Повторная подача после доработки или changelog со словом «исправ…» — остаются только medium и low, вердикт «Можно публиковать с замечаниями».
- Остальные сидовые приложения — свои профили.
- Незнакомое приложение — умеренный набор, выбранный по хэшу имени и версии.

**ИБ ждёт QA.** Изоляция клиентов (SEC-012…014) и SEC-016 запускаются после того, как агент «Новичок» создал заказ клиента A. На живом экране в это время видно «Безопасность ждёт агентов…».

## Как подключить реальный сервис ИБ или QA

1. Откройте `src/providers/http/index.ts`. Запуск (`POST {URL}/runs`) и опрос (`GET {URL}/runs/{id}`) уже написаны. Сверьте их с API коллег и допишите `mapStatus()`, который переводит ответ сервиса в `ProviderStatus`:
   - `progress`: состояние и счётчики, `currentActivity` по-русски;
   - `checks`: список `CheckResult`;
   - `findings`: список `Finding` со шкалой critical/high/medium/low, доказательствами и шагами воспроизведения;
   - `timeline` и `done`.
2. Запустите с переменными `SECURITY_PROVIDER=http SECURITY_API_URL=https://… npm run dev -w apps/api`. Для QA то же самое с `QA_PROVIDER` и `QA_API_URL`. Сервисы можно переключать по одному: ИБ реальный, QA мок, и наоборот.
3. UI, оркестратор и контракт менять не нужно. Внутренние сигнатуры сканера кладите только в `Finding.internalNote`: из отчёта партнёру это поле вырезается.

Пароли тест-клиентов в `Submission` не попадают. Если они понадобятся реальному QA, передавайте их из защищённого хранилища: сейчас это хэши в `store`, для интеграции нужен vault.
