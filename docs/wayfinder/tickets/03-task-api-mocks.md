---
type: task
status: closed
assignee:
blocked_by: [2]
---
## Question
Реализовать `apps/api`: REST по контракту `packages/shared`, хранилище в памяти + JSON, интерфейсы `SecurityScanProvider`/`QaTestProvider` с мок-реализациями (живой прогрессс ~60–90 с), сидовые заявки (Coffee Go с критичными, чистое, только минорные), санитизированный отчёт партнёру.

## Resolution

`apps/api` (Hono + @hono/node-server, порт 8787) — [`apps/api/README.md`](../../../apps/api/README.md).

- Провайдеры за интерфейсами `SecurityScanProvider`/`QaTestProvider` (`apps/api/src/providers/types.ts`); моки «живут» по времени (`PREFLIGHT_RUN_SECONDS`, по умолчанию 75 с), заготовки `Http*Provider` включаются через env (маппинг — TODO до контракта коллег).
- Оркестратор `services/runOrchestrator.ts` собирает результаты, считает counts/verdict по каталогу §4 и переводит заявку auto_check → in_review.
- Бизнес-правила `services/submissions.ts`: решение только из in_review по завершённому прогону; approved при critical → 409 всегда (даже с «принятием риска»); каждая high требует обоснования и срока; resubmit только из changes_requested с новой версией; publish только из approved.
- Санитизация для партнёра: `/report`, а также `?partner=` на `GET /submissions`, `/submissions/:id`, `/runs/:id` — без `internalNote` (в находках и решении), секреты замаскированы, чужая заявка → 404.
- Код-ревью перед презентацией: для окончательно отклонённой заявки партнёр больше не получает технических деталей ни в одном ответе — в `/submissions/:id?partner=` нет `currentRun`, вердиктов и счётчиков прогонов, системные заметки обезличены («Автопроверка завершена»); `/runs/:id?partner=` → 404; в списке `?partner=` у rejected нет verdict/counts. Публикацию в истории записывает `actor: 'partner'` (её нажимает партнёр). Сид SUB-1003 сдвинут в последнюю неделю, чтобы KPI «Одобрено за неделю» не был нулём.
- Пароли тест-клиентов — только scrypt-хэш, наружу `hasPassword: true`.
