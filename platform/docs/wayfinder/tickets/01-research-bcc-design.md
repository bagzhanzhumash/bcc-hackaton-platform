---
type: research
status: closed
assignee:
blocked_by: []
---
## Question
Какие компоненты `bcc-design` 4.4.17 и как (props, паттерны, ThemeProvider, токены цвета/типографики, иконки) использовать для: layout десктоп-портала (Sidebar/Header), форм-визарда (Stepper, Input, Select, Uploader, Checkbox), таблиц очереди (TableV2), статусов (Tag/Badge), прогресса (ProgressBar/Circle), галереи скриншотов (Gallery/Modal), алертов и snackbar? Итог — `docs/research/bcc-design-usage.md` с готовыми сниппетами.

## Resolution

Руководство по bcc-design 4.4.17 — [`docs/research/bcc-design-usage.md`](../../research/bcc-design-usage.md): токены цвета и типографики, сниппеты по группам компонентов, подводные камни (props сверены с `.d.ts` и `esm/`).

- Каркас: `apps/web/src/shell/Layout.tsx` — Sidebar `type="admin"` + `Logotype.Bcc`, HeaderDesktop, переключатель роли Партнёр/Проверяющий, «Сбросить демо» через ModalV2, SnackbarProvider, контейнер ≤ 1280 px.
- Общие компоненты — `apps/web/src/components/` (импорт `from '../components'`): StatusTag, SeverityTag, VerdictBanner, ServiceProgressCard, RunLiveView, FindingCard, FindingsBySeverity, EvidenceViewer, CodeBlock, PageHeader, EmptyState, утилиты формата, свои SVG-иконки (bcc-design 4.4.17 иконки не экспортирует).
- Фикстуры `apps/web/src/fixtures/demoRun.ts`; витрина `/dev/components` — только по прямой ссылке, в навигации её нет.
- Ключевые подводные камни: `Alert` по умолчанию закрывается через 5 с — всегда `autoCloseDelay={null}`; у `Input`/`Select` только `labelType="inner"`; `ModalV2` ставит не-accent кнопки перед accent (для «Отмена → действие» в destructive-окне «Отмена» — `neutralFilledSecondary`); bcc-design сам пишет `data-pw` внутри Alert/TableV2.
- Код-ревью перед презентацией: широкие кадры доказательств («Инспектор Preflight», 1280×760) больше не обрезаются рамкой телефона — EvidenceViewer определяет альбомный кадр и показывает его целиком (и в модалке просмотра); моноширинный шрифт `--pf-mono` начинается с `ui-monospace, Menlo`.
