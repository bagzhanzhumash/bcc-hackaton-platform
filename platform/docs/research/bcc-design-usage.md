# bcc-design 4.4.17: как пользоваться в BCC Preflight

Руководство для фронт-агентов (портал партнёра и консоль проверяющего). Все props сверены с `node_modules/bcc-design/typings/**/*.d.ts` и исходниками `esm/`. Каждый сниппет проходит `tsc` в `apps/web`.

**Перед работой:**
- Общие компоненты проекта: `import { ... } from '../components'` (API описан в разделе 9). Витрина на фикстурах — `/dev/components`.
- Импорт из bcc-design только так: `import { Button } from 'bcc-design'`. Поле `exports` пакета закрывает глубокие импорты (`bcc-design/esm/...`).
- CSS компонентов подключается сам. Токены (`--b-color-*`) ThemeProvider вешает на `<body>` классом `bcc-root_theme_bcc-light`, поэтому `var(--b-...)` работает в любом месте приложения, включая порталы модалок.
- Все стили bcc-design лежат в `@layer bcc-design-layer`, так что любое ваше правило без слоя их перекрывает и `!important` не требуется.

---

## 1. Токены

### Цвета (семантика → токен)

| Смысл | Фон сильный | Фон слабый | Текст | Иконка |
|---|---|---|---|---|
| success | `--b-color-object-bg-success-strong-500` (#00ab75) | `--b-color-object-bg-success-weak-100` | `--b-color-text-success-strong-600` | `--b-color-icon-success-strong-500` |
| warning | `--b-color-object-bg-warning-strong-500` (#f3b11e) | `--b-color-object-bg-warning-weak-100` | `--b-color-text-warning-strong-600` | `--b-color-icon-warning-strong-500` |
| error | `--b-color-object-bg-error-strong-500` (#de2521) | `--b-color-object-bg-error-weak-100` / `-200` | `--b-color-text-error-strong-500` | `--b-color-icon-error-strong-500` |
| info (process) | `--b-color-object-bg-process-strong-500` (#458aff) | `--b-color-object-bg-process-weak-100` | `--b-color-text-process-strong-500` | `--b-color-icon-process-strong-500` |
| brand (зелёный BCC) | `--b-color-object-bg-brand-strong-500` | `--b-color-object-bg-brand-weak-100` | `--b-color-text-brand-strong-600` | `--b-color-icon-brand-strong-600` |
| neutral | `--b-color-object-bg-inverse-strong-800` | `--b-color-object-bg-neutral-weak-100` | `--b-color-text-neutral-strong-900` (основной), `-700`, `-600` (вторичный), `--b-color-text-neutral-weak-400` (отключённый) | `--b-color-icon-neutral-strong-800`, `--b-color-icon-neutral-weak-500` |

- Фон страницы: `--b-color-object-bg-neutral-weak-50` (#f4f5fa). Карточки: `--b-color-object-bg-neutral-weak-0` (белый).
- Границы: `--b-color-stroke-neutral-strong-100` (тонкая), `--b-color-stroke-neutral-weak-300` (заметная), фокус — `--b-color-stroke-focus-strong-500`.
- Палитра для оттенков: `--b-color-red-50…950`, `--b-color-green-*`, `--b-color-yellow-*`, `--b-color-blue-*`, `--b-color-gray-*`.
- Токена `--b-color-bg-…` **нет**. Правильное имя: `--b-color-object-bg-…`.

### Типографика
- Шрифты: `--b-font-family-sans` (SuisseIntl) для текста, `--b-font-family-heading` (RobotoFlex) для заголовков.
- `--b-font-family-monospace` начинается с SuisseIntl и **не моноширинный**. Для кода берите `--pf-mono` из `components/components.css`.
- Размеры: body-1 16/24, body-2 14/20, caption-1 12/16, heading-3 28/32, heading-5 20/24, heading-6 18/24 (`--b-text-<name>-font-size` / `-line-height`).
- Скругления: `--b-border-radius-cof-N` = 2px × N (cof-4 = 8px, cof-8 = 16px).
- Отдельных токенов отступов нет. Используем шаг 4/8: 8, 12, 16, 24, 32. Можно также взять `Flex`/`Box`/`Grid` с пропом `gap`.

### Иконки
**bcc-design 4.4.17 не экспортирует иконки.** Пакет `bcc-design-icons` вшит внутрь (`esm/packages/bcc-design-icons`), но закрыт полем `exports`. Отдельный пакет иконок не установлен, а ставить новые зависимости нельзя. Поэтому в проекте свой набор линейных SVG 20×20 с `currentColor`:

```tsx
import { IconShield, IconChecklist, IconCheckCircle, IconXCircle, IconAlert, IconPlus, IconList } from '../components';
<IconShield size={16} />   // цвет задаёт CSS color родителя
```
Полный список: `apps/web/src/components/icons.tsx`. Если иконки не хватает, добавьте её туда же в том же стиле.

### Логотип
```tsx
import { Logotype } from 'bcc-design';
<Logotype.Bcc size="sm" />              // size: 'xs'|'sm'|'md'|'lg'|'xl'; appearance?: 'default'|'neutral'; invert?
<Logotype.CentercreditIcon size="md" />
```

---

## 2. Каркас (уже готов, `shell/Layout.tsx`)

Боковая панель `Sidebar type="admin"` со своим логотипом, шапка `HeaderDesktop type="custom"`, контент в `.pf-container` (max-width 1280, по центру). `SnackbarProvider` подключён в Layout, поэтому `useSnackbar()` доступен на любой странице.

### Sidebar
```tsx
import { Sidebar } from 'bcc-design';
import type { NavigationItem } from 'bcc-design';
const nav: NavigationItem[] = [{ title: 'Мои заявки', link: '/partner', icon: <IconList /> }];
<Sidebar type="admin" navigationList={nav} activeLink={pathname + search}
  handleNavigate={(link) => navigate(link)} customHeaderLogo={<Logotype.Bcc size="sm" />} />
```
Подводные камни:
- Активный пункт ищется по самому длинному префиксу `link` в `activeLink`. Отсюда `/reviewer?tab=all` побеждает `/reviewer`, а `/reviewer/SUB-1` подсвечивает «Очередь».
- Внутреннее состояние обновляется, только когда `activeLink` непустой. Пустая строка просто сохраняет предыдущий пункт.
- По умолчанию ширина 280px и `min-height: 100vh`. В проекте её переопределяет `.pf-shell__sidebar`.

### HeaderDesktop
```tsx
<HeaderDesktop type="custom" leftContent={<div>…</div>}
  userTitle="Coffee Go Kazakhstan" userSubtitle="Партнёр" userAvatar={<span>CG</span>}
  actionButtons={[{ icon: <IconRefresh />, onClick: () => {}, badge: 3 }]} />
```
Подводные камни:
- Высота `leftContent` ограничена 40px, контейнер — колонка с `align-items: start`. Чтобы растянуть контент, задайте ему `width: 100%`.
- `userSubtitle` выводится **сверху** серым, `userTitle` под ним жирным. Ширина текста по умолчанию 136px (в проекте увеличена до 220px).
- `actionButtons` принимают только иконки.

### Роль
`useRole()` из `shell/RoleContext.tsx`. Layout сам синхронизирует роль с URL: прямой переход на `/reviewer/...` включает роль «Проверяющий». Переключатель в шапке ведёт на корень роли.

---

## 3. Типографика и раскладка

```tsx
import { Typography, Card, Flex, Divider } from 'bcc-design';
<Typography.Title tag="h2" view="block">Заголовок блока</Typography.Title>   // tag обязателен; view: 'page'|'block'|'paragraph'
<Typography.Paragraph view="medium" color="secondary">Текст</Typography.Paragraph> // view: small|medium|large|xlarge; weight: light…bold
<Typography.Caption view="small">Подпись</Typography.Caption>
<Card size="m" type="primary" padding={24}>…</Card>   // size 's'|'m', type 'primary'|'secondary', disableShadow, onClick
<Flex direction="row" gap={12} alignItems="center">…</Flex>
<Divider noGap />
```
- `Typography.Title` поддерживает `caption`, `buttonProps`, `tooltipProps` (иконка «i» с подсказкой) и `showSkeleton`.
- Для заголовков страниц удобнее общий `PageHeader`. Для белых панелей подходит класс `.pf-panel` (рамка, скругление 16, мягкая тень).

---

## 4. Формы (визард подачи заявки)

```tsx
import { StepperDesktop, Input, Select, Textarea, Checkbox, RadioGroup, Switch, Button, Alert } from 'bcc-design';

<StepperDesktop orientation="horizontal" currentStep={2} descriptionShow
  steps={[{ title: 'Источник', description: 'H5 или mPaaS' }, { title: 'О приложении' }, { title: 'Проверка', status: 'error' }]} />
// currentStep начинается с 1; status: 'static'|'active'|'warning'|'error'|'completed'|'disabled'; есть substeps и StepperDesktopSkeleton

<Input label="Название" value={v} onChange={(_, { value }) => setV(value)}
  error={err} hint="До 40 символов" maxLength={40} showLettersLimit fullWidth />
// onChange(event, { value, name }). type: 'text'|'email'|'tel'|'password'|'number'|…; size 'sm'|'md'|'lg' (у sm нет label)

<Select label="Категория" options={[{ label: 'Еда', value: 'food' }]}
  value={cat} onChange={({ value }) => setCat(value as string)} fullWidth />
// onChange(payload) — ОДИН аргумент { value, name }; multiple + enableCheckboxes для мультивыбора

<Textarea label="Сценарии" labelType="outer" value={t} onChange={(_, { value }) => setT(value)} rows={5} fullWidth />
<Checkbox label="Оплата" checked={on} onChange={(_, { checked }) => setOn(checked)} />
<RadioGroup name="source" direction="horizontal" value={src} onChange={(v) => setSrc(v)}
  options={[{ value: 'h5', label: 'H5 — ссылка' }, { value: 'mpaas', label: 'mPaaS — ID приложения' }]} />
// onChange(newValue, event, payload) — первым идёт значение
<Switch label="iOS" checked={ios} onChange={(_, { checked }) => setIos(checked)} />
<Button view="accentPrimary" size="m" loading={busy} onClick={submit}>Отправить на проверку</Button>
```
- **У `Input` и `Select` `labelType` бывает только `'inner'`** (лейбл внутри поля, по умолчанию): `'outer'` не проходит tsc. Если нужен лейбл над полем, выведите `Typography.Caption`/`<label>` сами. `Textarea` поддерживает `labelType="outer"`.
- Варианты `Button.view`: `accentPrimary` (основная зелёная), `accentSecondary` (светло-зелёная), `accentTertiary`, `neutral`, `neutralFilled`, `neutralFilledSecondary` (серая), `destructive*`, `link`. Размеры: `s`, `m`, `l`, `xl`. Есть `iconLeft`/`iconRight` и `href`.
- Чекбоксы, переключатели и радио принимают `label`, `hint`, `error` и `tooltip` (из ToggleControl).
- Ошибку поля передавайте строкой в `error`, место под подпись резервируйте через `preserveCaptionSpace`.
- Загрузка файлов: `Dropzone` (`title`, `description`, `accept={{ 'image/png': ['.png'] }}`, `maxSize`, `maxFiles`, `disableImmediateUpload` + `onUploadHandler(files)`, `customFileStatuses`) и `Uploader` (одна картинка с обрезкой: `onUpload(file)`, `uploadedImage`, `type: 'square'|'circle'`). Для иконки приложения подходит `Uploader`. Без `disableImmediateUpload` Dropzone сам шлёт файл на `uploadLink`.
- `Stepper` (без Desktop) — мобильный вариант, на десктопе не используйте.
- Есть обёртки `Form`/`FormInput`/`FormSelect`/… (`withForm`). Для визарда проще контролируемые поля с локальным состоянием.

---

## 5. Таблицы и фильтры (очередь проверяющего)

```tsx
import { TableV2, Pagination } from 'bcc-design';
import type { ColumnV2, TableStructureV2 } from 'bcc-design';

const StatusCell = ({ status }: { status: SubmissionStatus }) => <StatusTag status={status} />;
<TableV2
  columns={[
    { id: 'app', type: 'basic', accessorKey: 'app', title: 'Мини-приложение', width: '320px' },
    { id: 'status', type: 'custom', accessorKey: 'status', title: 'Статус', isCustom: true },
  ]}
  data={items.map((i) => ({
    id: i.id,
    app: { title: i.appName, description: i.partnerName },                  // ячейка 'basic'
    status: { component: <StatusCell status={i.status} /> },                // ячейка isCustom
  }))}
  onRowClick={(row) => navigate(`/reviewer/${row.original.id}`)}
  disablePagination isEmpty={!items.length} emptyTitle="Очередь пуста" />
<Pagination currentPageIndex={page} pagesCount={5} onPageChange={setPage} />
```
- Встроенные типы ячеек (`column.type`): `basic {title, subheading, description, addon, tagProps}`, `tag` (TagProps), `progress {value, title}`, `button {title, onClick}`, `link`, `amount`, `checkbox`, `switch`, `dropdown`, `input`, `suffix`.
- Для произвольной ячейки задайте `isCustom: true`, а в данных `{ component: <MyCell/> }`. **Обязательно** берите React-компонент, а не `<div>`: в элемент добавляются пропсы `table` и `row`, и на DOM-узле это даёт предупреждения React.
- Есть встроенные секции поиска (`enableSearchSection`, `searchValue`, `onSearchChange`), фильтров (`enableFilterSection`, `filterData`) и состояния `isLoading`/`isEmpty`.
- `Filter` принимает чипы-фильтры: `items` с `filterType` `'tab'|'filter'|'select'|'sortable'`. Для простой очереди обычно достаточно `Tabs` или `Chip`.
- Если TableV2 мешает (сложная раскладка ячеек), допустима своя таблица на токенах.

---

## 6. Статусы, прогресс, загрузка

```tsx
<Tag color="error" type="primary" size="sm">Критичная</Tag>
// color: neutral|success|error|warning|info; type: primary (заливка) | secondary (светлый фон, по умолч.) | tertiary (без фона); size: sm|md
<Badge view="count">5</Badge>                 // view: 'icon'|'count'|'text'|'textIcon'
<Chip variant="active" size="s" clickable onClick={(e, { checked }) => {}}>Только критичные</Chip>
<ProgressBar progress={42} type="info" title="Выполнено" valueDisplay="5 из 13" />
// type: info|success|warning|error|disabled; enableInfiniteLoad; caption/suffix под полосой; segmentsAmount
<ProgressCircle percent={70} size="m" textShow />
<Spinner size="md" visible />                // fill — поверх relative-родителя; overlay 'light'|'dark'
<Skeleton visible br={16} style={{ height: 120 }} />
```
- Статусы заявок и серьёзность находок рисуйте **только** через общие `StatusTag` и `SeverityTag`, чтобы цвета совпадали везде.
- `Tag` с пустыми `children` и без иконок ничего не рендерит.
- `InfoField.StatusField` (`label`, `type`) и `Cell.StatusCell` / `Cell.GlyphCell` (`title`, `description`, `addon`, `tagProps`, `valueTitle`) подходят для «строк ключ–значение» в сводке заявки. Для простых сводок `InfoField.SimpleField` (`label`, `value`, `caption`, `valueSize`).

---

## 7. Алерты, snackbar, модалки, вкладки, аккордеон, тултип

```tsx
<Alert variant="warning" title="Высокие находки" fullWidth>Нужно обоснование и срок.</Alert>
// variant: success|error|warning|info; size sm|md|lg; hasCloser + onClose; actionButtonText + actionButtonHandler; styles

const snackbar = useSnackbar();               // возвращает null вне SnackbarProvider (Layout его уже даёт)
snackbar?.default({ title: 'Заявка отправлена', description: 'SUB-1024' });
snackbar?.destructive({ title: 'Не удалось сохранить' });   // также warning, loading, timer

<ModalV2 open={open} onClose={() => setOpen(false)} type="custom" status="warning"
  title="Вернуть на доработку?" description="Партнёр получит отчёт" width={560}
  actions={[{ view: 'accentSecondary', title: 'Отмена', onClick: close }, { view: 'accentPrimary', title: 'Отправить', onClick: send, loading }]}>
  …форма…
</ModalV2>
// status: inProcess|warning|success|error (иконка в шапке); footer — свой футер; stickyHeader/stickyFooter; maxWidth

<Tabs tabs={[{ id: 'sec', title: 'ИБ', counter: 5 }, { id: 'qa', title: 'QA', counter: 6 }]}
  selectedId={tab} onChange={(id: string | number) => setTab(String(id))} />

<Accordion items={[{ id: 'm', title: 'Средние · 3', detail: <div>…</div> }]} />
<Tooltip content="Требование BCC п. 4.3" position="top"><span>?</span></Tooltip>
```
Подводные камни:
- **`Alert` сам закрывается через 5 секунд** (`autoCloseDelay = 5000` по умолчанию, это поведение тоста). Для встроенных в страницу алертов всегда передавайте `autoCloseDelay={null}`, иначе статус, ошибка или «Владение подтверждено» исчезают со страницы. Найдено на интеграции, во всём web уже исправлено.
- **`Alert` перетирает `data-pw`** своим `data-pw="alert-component"`: в E2E ищите алерт по тексту или оборачивайте его в элемент с `data-pw`.
- **`TableV2`** не пробрасывает `data-*` на строки: в E2E ищите строку через `getByRole('row').filter({ hasText })`.
- **`Tabs.onChange`** типизирован как объединение функций, поэтому аннотируйте параметр: `(id: string | number) => …`.
- **`Accordion`** — FAQ-аккордеон без пропа «открыт по умолчанию»: все элементы стартуют свёрнутыми. `title` и `detail` принимают ReactNode, `closeOthersOnClick` включает режим «только один открытый». Заголовок элемента красится в брендовый зелёный.
- **`Breadcrumbs`**: не передавайте `className` (`restProps` перетирает родной класс). Тип `onClick` пересекается с нативным, поэтому сужайте его: `onClick={(b) => 'link' in b && navigate(b.link)}`. Разделитель «-» встроенный. Общий `PageHeader` всё это уже делает.
- **`Tooltip.content`** принимает только строку.
- **`ModalV2`** по умолчанию открывается в портале, закрывается по Escape и крестику. Чтобы запретить закрытие во время запроса, передавайте `closable={false}`.

---

## 8. Пустые состояния и галерея

```tsx
<WidgetEmpty type="no-data" size="m" title="Заявок пока нет" description="Подайте первую заявку"
  showActionButton actionButtonLabel="Новая заявка" actionButtonHandler={go} autoCenter />
// type: 'no-data'|'nothing-found'|'error' — с картинками BCC; description=" " скрывает предустановленный текст
<Gallery images={[{ src: '/evidence/coffee-go/menu-android.png', alt: 'Меню' }]} height={420} />
```
- Готовая обёртка: `EmptyState`.
- `Gallery` — карусель с встроенным просмотрщиком. Для доказательств используйте `EvidenceViewer`: он рисует рамку телефона, видео, журналы и заглушку для ещё не записанных файлов.

---

## 9. Общие компоненты проекта (`apps/web/src/components`)

| Компонент | Props | Назначение |
|---|---|---|
| `StatusTag` | `status: SubmissionStatus`, `size?: 'sm'\|'md'` | цвет и подпись из `STATUS_LABEL` |
| `SeverityTag` | `severity: Severity`, `size?`, `count?: number` | критичная — красная заливка |
| `VerdictBanner` | `verdict?: RunVerdict`, `counts?`, `eyebrow?`, `text?`, `actions?`, `compact?` | крупный вердикт и 5 счётчиков; без `verdict` — «Автопроверка идёт» |
| `ServiceProgressCard` | `progress: ServiceProgress` | карточка ИБ или QA |
| `RunLiveView` | `runId`, `onDone?(run)`, `onCheckClick?(check)`, `intervalMs?=1000`, `fetchRun?`, `showVerdict?=true`, `verdictActions?` | живой экран прогона |
| `FindingCard` | `finding: Finding\|PartnerFinding`, `audience: 'reviewer'\|'partner'`, `actions?`, `footer?`, `collapsible?`, `defaultExpanded?` | карточка находки, DOM id `finding-<id>` |
| `FindingsBySeverity` | `findings`, `audience`, `renderActions?(f)`, `renderFooter?(f)`, `expandedSeverities?`, `collapsibleCards?`, `emptyTitle?`, `emptyDescription?` | группы по серьёзности |
| `EvidenceViewer` | `evidence: Evidence[]` | скриншоты, видео, журналы |
| `CodeBlock` | `code`, `file?`, `startLine?`, `highlightLine?`, `plain?` | тёмный блок кода |
| `PageHeader` | `title`, `subtitle?`, `breadcrumbs?: {title, link?}[]`, `actions?`, `titleAddon?` | шапка страницы |
| `EmptyState` | `title`, `description?`, `type?`, `actionLabel?`, `onAction?`, `size?` | пустое состояние |
| утилиты | `formatDate(iso, {time?})`, `formatTime`, `formatDuration(ms)`, `plural(n, [1, 2, 5])`, `PLATFORM_LABEL` | ru-RU |

Фикстуры: `fixtures/demoRun.ts` — `demoRun` (завершён, blocked, 11 находок всех уровней), `demoFindings`, `demoPartnerFindings`, `demoChecks`, `demoRunAt(p)` (снимок прогона на доле p), `createRunSimulator(ms)` (передаётся в `RunLiveView` как `fetchRun`).

Конвенция кода: `CodeLocation.line` — номер **первой** строки `snippet`, и именно она подсвечивается.
