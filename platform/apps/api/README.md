# BCC Preflight API (`apps/api`)

REST API платформы BCC Preflight на Node и Hono. Сервис ИБ — SecGate (`secgate/`, провайдер `secgate`: живая проверка или записи реальных ответов); сервис QA — реальный QA-сервис Диаса (`QA/`, импорт прогона) для его цели и мок для остальных заявок. Контракт описан в `packages/shared/src/index.ts`, термины — в `CONTEXT.md`.

## Запуск

```bash
npm run dev -w apps/api                              # http://localhost:8787/api, tsx watch
PREFLIGHT_RUN_SECONDS=8 npm run dev -w apps/api      # короткие прогоны для e2e
npm run typecheck -w apps/api
```

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `PORT` | `8787` | Порт сервера |
| `PREFLIGHT_RUN_SECONDS` | `75` | Длительность прогона (мок QA и проигрывание записей SecGate/QA) |
| `PREFLIGHT_DB_FILE` | `apps/api/data/db.json` | JSON-база (в `.gitignore`) |
| `SECURITY_PROVIDER` | `auto` | `auto` (= `secgate`), `secgate`, `mock` (старый мок, только для отладки) или `http` (см. «SecGate») |
| `SECGATE_URL` | — | Адрес HTTP-сервиса SecGate (`http://127.0.0.1:8790`) — живая проверка для известного кода |
| `SECGATE_TIMEOUT_SEC` | `180` | Предел живой проверки SecGate, после него — фолбэк на запись |
| `QA_PROVIDER` | `auto` | `auto`, `mock`, `preflight-qa` или `http` (см. «QA-сервис Диаса») |
| `QA_DIR` | `<корень репо>/QA` | Каталог QA-сервиса Диаса |
| `QA_RUN` | самый свежий в `QA_DIR/runs/` с `report.json` | Какой прогон импортировать |
| `QA_LIVE` | — | `1` — живой режим QA (заготовка: macOS + BCCGalaxy + VPN) |
| `QA_LIVE_TIMEOUT_MIN` | `30` | Предел живого прогона, минут |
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
- `GET /api/qa-media/:run/:file` — скриншоты и видео QA-сервиса из `QA_DIR/runs/:run/artifact/site/media/`. Только плоские имена `png/jpg/jpeg/webm` внутри каталога media, всё остальное (в том числе `..%2F`) — 404. Поддерживает `Range`, `Cache-Control: max-age=86400`.
- `GET /api/health` — показывает, какие провайдеры включены.

## Как устроено

```
src/
  index.ts                  запуск: загрузка/сид базы, возобновление прогонов, сервер
  app.ts                    маршруты Hono, CORS (только localhost), логгер, ошибки → { error }
  store.ts                  хранилище в памяти + data/db.json
  seed.ts                   сидовые заявки SUB-1001…1008, даты относительно «сейчас» (ИБ — записи SecGate, SUB-1008 — реальный прогон QA)
  catalog/checks.ts         каталог 52 проверок, перенесён из docs/research/checks-catalog.md
  providers/
    types.ts                SecurityScanProvider, QaTestProvider: точка замены моков
    index.ts                выбор реализации по env
    secgate/                SecGate: source.ts (формат и 17 правил), mapping.ts (ScanResult → контракт), select.ts (запись
                            для заявки), playback.ts (проигрывание), live.ts (POST /scan, GET /scan/:id),
                            recordings/*.json (реальные ответы), samples/clean-h5 (чистый H5-пример)
    mock/                   мок QA (plan.ts, profiles.ts); мок ИБ остался только для SECURITY_PROVIDER=mock
    preflightQa/            QA-сервис Диаса: source.ts (чтение прогона), mapping.ts (report.json → контракт),
                            playback.ts (проигрывание по времени), live.ts (живой режим), media.ts (/api/qa-media)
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

**Профили мока QA** выбираются детерминированно (`providers/mock/profiles.ts`, берутся только проверки QA-0xx):

- «Coffee Go», первая подача 1.0.3 или 1.0.4 — полный набор багов QA. Доказательства лежат по путям `/evidence/coffee-go/...` из `docs/research/evidence-contract.md`.
- Повторная подача после доработки или changelog со словом «исправ…» — остаются только medium и low.
- Остальные сидовые приложения — свои профили; незнакомое приложение — умеренный набор по хэшу имени и версии.

Проверки ИБ SEC-0xx из профилей используются только старым моком ИБ (`SECURITY_PROVIDER=mock`), в сиде и по умолчанию их нет.

## Как подключить реальный сервис ИБ или QA

1. Откройте `src/providers/http/index.ts`. Запуск (`POST {URL}/runs`) и опрос (`GET {URL}/runs/{id}`) уже написаны. Сверьте их с API коллег и допишите `mapStatus()`, который переводит ответ сервиса в `ProviderStatus`:
   - `progress`: состояние и счётчики, `currentActivity` по-русски;
   - `checks`: список `CheckResult`;
   - `findings`: список `Finding` со шкалой critical/high/medium/low, доказательствами и шагами воспроизведения;
   - `timeline` и `done`.
2. Запустите с переменными `SECURITY_PROVIDER=http SECURITY_API_URL=https://… npm run dev -w apps/api`. Для QA то же самое с `QA_PROVIDER` и `QA_API_URL`. Сервисы можно переключать по одному: ИБ реальный, QA мок, и наоборот.
3. UI, оркестратор и контракт менять не нужно. Внутренние сигнатуры сканера кладите только в `Finding.internalNote`: из отчёта партнёру это поле вырезается.

Пароли тест-клиентов в `Submission` не попадают. Если они понадобятся реальному QA, передавайте их из защищённого хранилища: сейчас это хэши в `store`, для интеграции нужен vault.

## QA-сервис Диаса (`QA/`, провайдер `preflight-qa`)

QA-агент Диаса проходит сценарии в симуляторе BCCGalaxy на профилях iOS 390×844 и Android 360×800 и пишет машинный отчёт `QA/runs/<run>/report.json`. Провайдер `preflight-qa` превращает его в `CheckRun` Preflight.

**Как включить.** Ничего делать не нужно: по умолчанию `QA_PROVIDER=auto`.

- `auto` — заявки, у которых `mpaasAppId` или `h5Url` содержит цель прогона (из `report.target` → `bcc-hackathon-starter`, без учёта регистра), идут через `preflight-qa`; остальные — через мок. Если `QA_DIR` недоступен — всё через мок.
- `preflight-qa` — все заявки получают импорт прогона `QA_RUN` (удобно для демо любого приложения).
- `mock` — только мок, как раньше. ИБ от выбора QA не зависит (см. «SecGate»).

```bash
npm run dev -w apps/api                                         # auto, прогон — самый свежий в ../QA/runs
QA_RUN=20261204-1948 QA_PROVIDER=preflight-qa npm run dev -w apps/api
QA_DIR=/path/to/QA npm run dev -w apps/api
```

**Режим «импорт»** (по умолчанию, без VPN). Готовый прогон «проигрывается» за `PREFLIGHT_RUN_SECONDS`: проверки раскрываются по очереди пропорционально реальным длительностям, находка появляется, когда завершается первая проваленная проверка, `currentActivity` — «Сценарий bill-05 · iOS: Счёт уже оплачен…». В карточке проверки остаётся реальная длительность из QA.

**Сид.** `SUB-1008` «BCC Hackathon Starter» (mPaaS `bcc-hackathon-starter`, «Организаторы хакатона BCC», 1.0.0, iOS и Android, разрешения payment/auth/share/geo) — на ревью, прогон №1 завершён с реальными данными QA Диаса (время прогона — из `report.generatedAt`) и записью SecGate `hackathon-starter` (9 high, 1 low). Вердикт — `blocked` (критичные баги QA). Если `QA_DIR` недоступен, сид пропускает SUB-1008 и пишет предупреждение в лог.

**Режим «живой»** (`QA_LIVE=1`, заготовка, в тестах не запускается). Запускает `node harness/gemma-run.mjs <runId> --priority critical --profile ios` в `QA_DIR` через `child_process` (в новый каталог `runs/preflight-<время>/` с копией `scenarios.json`, готовые прогоны не трогаются), последняя строка вывода агента идёт в `currentActivity`. Требования: macOS, `/Applications/BCCGalaxy.app`, `QA_DIR/.env` с доступом к AI-шлюзу банка (VPN), утилита `pi`. Если что-то недоступно или процесс упал — сервис QA на 3 с в состоянии `error` с понятным `currentActivity` («Живой прогон QA недоступен: … Переключаемся на импорт прогона …»), затем фолбэк на импорт. Агент gemma пишет только вердикты модели, поэтому находки и доказательства после живого прогона пока тоже из импорта.

### Маппинг `report.json` → `packages/shared`

| QA-сервис | Preflight |
|---|---|
| `results[]` (сценарий × профиль, 136 строк) | `CheckResult`: `id` = `${id}-${profile}`, `service: 'qa'`, `category` по префиксу id (nav → «Навигация и „Назад“», pay → «Мосты: оплата», bill → «Счёт в ресторане», cart → «Корзина и заказ» и т. д., см. `mapping.ts`), `status` pass → `passed`, fail → `failed`, `platform`, `durationMs` = `runs[-1].seconds`, `findingId` у проваленных |
| `bugs[]` | `Finding`: `id` = `<RUN>-BUG-xx`, `checkId` = первый сценарий × первый профиль, `description` = `actual`, `impact` = `extra.json[id].impact`, `reproSteps` = `steps`, `platforms` = `profiles`, `codeLocation` из `cause` (первый файл и первая строка регэкспом, `snippet` — текст `cause`), `recommendation` = «Добейтесь ожидаемого поведения. Ожидалось: `expected`», `guidelineRef` = «QA Preflight · сценарий <id>», `internalNote` = host-конфиг фальшивого хоста и исходная серьёзность |
| `bugs[].evidence` | пути `runs/.../evidence/...` в репозиторий не попадают (~500 МБ). Берём `artifact/site/media/<scenario>-<profile>-{1,2,…,final}.png` и `<scenario>-<profile>.webm` для каждого профиля, `Evidence.url` = `/api/qa-media/<run>/<file>`, подписи — из `extra.json[id].look`, у видео — секунда бага (`videoSecond`) |
| `observations[]` | `Finding` с серьёзностью `low` «Наблюдение QA: …» (раскрываются в конце прогона) |
| `notCovered[]` | строки ленты уровня `warn` «Не покрыто QA: …» |
| `verdict` (markdown) | строка ленты «Вывод QA-сервиса: …»; вердикт прогона считает Preflight (`verdict.ts`) |
| `counts` | не копируются: `CheckRun.counts` считается по проверкам и находкам (136 проверок QA + ИБ) |

### Решение по серьёзности

У Диаса high означает «публиковать нельзя», а в Preflight блокирует только critical (high одобряется с принятием риска). Решение: **баг с темой «Деньги» в `extra.json` и серьёзностью high → `critical`**. Это двойное списание (BUG-01), неверная сумма оплаты (BUG-02) и неработающий промокод, из-за которого клиент платит полную сумму (BUG-05): прямой вред клиенту или банку, и это согласуется с вердиктом Диаса «публиковать нельзя». Остальные баги — как у Диаса (BUG-03, BUG-04 high; BUG-06, 07, 09, 10 medium; BUG-08 low). Денежные баги medium (BUG-09, BUG-10) не повышаются. Исходная серьёзность и причина повышения видны проверяющему во внутренней заметке.

### Вопросы к Диасу

1. Стабилен ли формат `report.json` (поля `results[].runs[].seconds`, `bugs[].cause`, `extra.json`)? Нужна версия схемы в отчёте.
2. Согласен ли он с повышением «Деньги + high → critical» или high у него всегда блокер (тогда маппить все high → critical)?
3. Можно ли класть в `artifact/site/media` скриншоты и для проваленных сценариев без багов и для части пройденных — и `host-log.json` по багам (сейчас доступен только путь в `evidence/`)?
4. Где брать сценарии партнёра для живого режима: наши «сценарии словами» → его `prompts/qa-run.txt` / `scenarios.json`? Нужен вход API или CLI с `runId` и путём к пакету mPaaS.
5. Живой режим: какой процесс считать «готовым прогоном» — `run-qa.sh` (Claude) с `report.json` или `gemma-run.mjs`, который пишет только вердикты модели? Нужен ли сигнал прогресса (например, `runs/<id>/status.json`) для живого экрана.
6. `codeLocation`: можно ли отдавать файл и строку отдельными полями, а не текстом в `cause`?

## SecGate (`secgate/`, провайдер ИБ `secgate`), issue #18

SecGate — шлюз безопасности мини-аппов: инвентаризация пакета и 17 детерминированных правил площадки (`secgate/scanner/src/rules.ts`), в полном режиме — ещё агенты DeepSeek/Claude. Провайдер `secgate` превращает его ответ `ScanResult` в проверки и находки ИБ Preflight. Мок ИБ в сиде и в новых прогонах не используется (QA — по-прежнему мок и `preflight-qa`).

**Как включить.** Ничего делать не нужно: `SECURITY_PROVIDER=auto` (по умолчанию) = `secgate`.

- **Живой режим** — задан `SECGATE_URL` и сервис отвечает на `/health`. Для заявок с известным кодом — H5-ссылка на демо Coffee Go (`apps/demo-miniapp` на `:5180` или его демо-домен `coffee-go.demo.bcc.kz`) — Preflight отправляет `POST /scan` с локальными путями (`client_path` = `apps/demo-miniapp/public`, `server_path` = временный каталог с копией `server.mjs`), опрашивает `GET /scan/:id` раз в секунду (`currentActivity` — этап SecGate) и маппит ответ. mPaaS `bcc-hackathon-starter` и прочие заявки — только записи. Ошибка (сервис не отвечает, проверка упала, дольше `SECGATE_TIMEOUT_SEC`) → строка ленты `warn` с причиной и фолбэк на запись.
- **Проигрывание записи** (по умолчанию, без сервиса). Запись реального ответа SecGate проигрывается за `PREFLIGHT_RUN_SECONDS`: правила раскрываются по очереди, находка появляется, когда завершается её проверка. Длительность проверок условная (в SecGate правила работают миллисекунды).

```bash
cd secgate/scanner && SCANNER_PORT=8790 node --import tsx src/server.ts     # npm-скрипты с --use-env-proxy падают на Node 24.3
SECGATE_URL=http://127.0.0.1:8790 npm run dev -w apps/api
```

**Записи** (`src/providers/secgate/recordings/`, реальные ответы SecGate в режиме rules-only):

| Запись | Что сканировалось | Находки |
|---|---|---|
| `coffee-go.json` | Coffee Go 1.0.3 (`apps/demo-miniapp`) | 1 critical (MA-SEC-001 ключ в `main.js`), 1 high (MA-NET-002 трекер), 1 low (MA-PII-001) |
| `hackathon-starter.json` | BCC Hackathon Starter 1.0.0 | 9 high (HTTP и незаявленные домены), 1 low |
| `zerno-1.2.0.json` | тестовый стенд SecGate «Зерно» 1.2.0 | 4 critical, 7 high, 3 medium, 2 low |
| `zerno-1.3.0.json` | «Зерно» 1.3.0 | 3 critical, 6 high, 3 medium, 1 low (в сиде не используется) |
| `clean-h5.json` | `samples/clean-h5` — чистый H5-пример (только задекларированный HTTPS-домен, без секретов и ПДн в журнале), просканирован SecGate по-настоящему | нет |

**Какая запись у какой заявки** (`select.ts`, по порядку):

1. `mpaasAppId`/`h5Url` содержит `bcc-hackathon-starter` → `hackathon-starter`.
2. H5 демо Coffee Go → живая проверка (если `SECGATE_URL`), иначе `coffee-go`; после доработки — `clean-h5`.
3. Повторная подача или changelog со словом «исправ…» → `clean-h5` (единственный реальный чистый скан; имитирует исправленную сборку).
4. Сидовые приложения — по таблице ниже.
5. Незнакомое приложение: H5 → `coffee-go`, mPaaS → `hackathon-starter`.

| Заявка сида | Запись SecGate | ИБ: critical / high / medium / low | Вердикт прогона |
|---|---|---|---|
| SUB-1001 Coffee Go (прогоны №6 и №7) | `coffee-go` | 1 / 1 / 0 / 1 | blocked |
| SUB-1002 Coffee Go Бизнес-ланч | `coffee-go` | 1 / 1 / 0 / 1 | blocked (на доработке) |
| SUB-1003 Coffee Go Подписка | `hackathon-starter`, подмножество F-001 (MA-NET-001 HTTP) | 0 / 1 / 0 / 0 | ready_with_warnings, опубликована с принятым риском по этой находке |
| SUB-1004 Kino.kz Билеты | `hackathon-starter`, подмножество F-005 (MA-NET-002) | 0 / 1 / 0 / 0 | ready_with_warnings — одобрение с принятием риска |
| SUB-1005 TaxiGo | `clean-h5` | 0 / 0 / 0 / 0 | ready |
| SUB-1006 Аптека Плюс (живой прогон при старте) | `hackathon-starter`, подмножество F-001, F-003, F-010 | 0 / 2 / 0 / 1 | ready_with_warnings |
| SUB-1007 QuickLoan | `zerno-1.2.0` | 4 / 7 / 3 / 2 | blocked (отклонена) |
| SUB-1008 BCC Hackathon Starter | `hackathon-starter` | 0 / 9 / 0 / 1 | blocked (из-за QA) |

**Вымышленные приложения сида** (Бизнес-ланч, Подписка, Kino.kz, Аптека Плюс, QuickLoan) своего кода не имеют и переиспользуют записи реальных сканов других приложений: пути файлов в находках — из сканированного приложения. Это написано во внутренней заметке каждой находки («Демо: для … показана запись реального скана SecGate … приложения …»), а в ленте прогона видно, какая запись проигрывается.

### Маппинг `ScanResult` → `packages/shared`

| SecGate | Preflight |
|---|---|
| правило без находок (17 правил + правила агентских находок) | `CheckResult` `passed`: `id` = `rule_id`, `title` = название правила |
| каждая находка правила | свой `CheckResult` `failed`: `id` = `rule_id` (при нескольких — `rule_id-1`, `-2`…), `findingId` |
| `category` правила | категория проверки: secrets «Секреты и ключи», privacy «Персональные данные и сеть», auth «Аутентификация и личность клиента», injection «Инъекции и выполнение кода», business_logic «Деньги и бизнес-логика», platform «Мосты платформы», config «Конфигурация сервера», supply_chain «Зависимости» |
| `severity` | 1:1, `info` → `low` |
| `title` / `impact` / `fix` | `title` / `impact` / `recommendation`; `description` — «<title>. Где: <file>:<line> (код мини-приложения / серверный код партнёра).» |
| `file`, `line`, `evidence` | `codeLocation` и одно доказательство `kind: 'code'` со сниппетом |
| `rule_id` | `guidelineRef` «SecGate MA-SEC-001» |
| `confidence`, `source`, `confirmed_by`, `verdict`, `verifier_note` | `internalNote` (только для банка, вырезается для партнёра) |
| — | `platforms` = iOS и Android (код мини-аппа общий), `id` находки = `<RUN>-<checkId>` |
| `risk_score`, `verdict_hint`, `inventory` | строки ленты; вердикт прогона считает Preflight (`verdict.ts`) |

Секреты в сниппетах для партнёра маскируются до префикса (`services/submissions.ts`): `cg_live_DE…***`, `zk_live_7f…***`, `JWT_SECRET = … || 'zern…***'`.
