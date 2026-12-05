# Preflight — мини-апп для mPaaS

Консоль проверяющего BCC Preflight в виде мини-приложения для суперприложения BCC KZ. Собран на стартере хакатона (дизайн-система `@bcc/bcc-design-miniapp`), проект IDE — из `bcc-hackaton-sercure`.

Экраны:
- **Заявки** (`pages/queue`) — заявки партнёров по группам: ждут решения, автопроверка, доработка, решение принято.
- **Заявка** (`pages/submission`) — путь заявки, вердикт платформы, безопасность (SecGate) и QA с главными находками, решение проверяющего. В демо решение сохраняется на телефоне.

Данные встроены в пакет — бэкенд не нужен, мини-апп работает в bcc.sandbox сразу. Источник — API платформы Preflight (`platform/`): ответы SecGate и QA-сервиса Диаса.

```bash
npm install                                   # ДС, MTK и SDK — из libs/
node scripts/export-preflight-data.mjs        # обновить данные из API платформы (:8787)
npm run typecheck
```

Загрузка в mPaaS — BCCGalaxy: «Открыть проект» → эта папка → Choose App → Upload Version (X.Y.Z). Подробный чек-лист — в тикете «Загрузка мини-аппа Preflight в mPaaS и проверка в bcc.sandbox».
