# Wayfinder (локальный трекер)

- `map.md` — карта (метка `wayfinder:map`).
- `tickets/NN-slug.md` — тикеты, дочерние к карте. Фронтматтер: `type` (research | prototype | grilling | task), `status` (open | closed), `assignee` (claim), `blocked_by` (список номеров).
- **Фронтир** — открытые тикеты без assignee, у которых все `blocked_by` закрыты.
- Решение записывается в секцию `## Resolution` тикета, тикет закрывается, в карту добавляется строка в «Decisions so far».
