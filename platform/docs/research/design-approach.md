# Дизайн-подход: скиллы × bcc-design

Для фронта и дизайна используем два скилла — `frontend-design:frontend-design` и `ui-ux-pro-max:ui-ux-pro-max`, — но **визуальный язык задаёт только дизайн-система BCC** (`bcc-design` + `bcc-styles`, Storybook BCC Arcade). Скиллы отвечают за то, *как устроен экран*, а не за то, *как он выглядит*.

## Приоритет при конфликте

1. **bcc-design / Storybook** — компоненты, токены цвета, типографика, отступы, радиусы, иконки, тени. Если компонент есть в `bcc-design` — используем его, а не самописный.
2. **ui-ux-pro-max** — UX-правила: доступность, формы, навигация, таблицы, состояния, обратная связь.
3. **frontend-design** — композиция, иерархия, внимание к деталям, один «сильный момент» на экран.

## Что берём из скиллов

**ui-ux-pro-max** (чек-лист приоритетов 1→10 из SKILL.md; поиск по базе):

```bash
S=~/.claude/plugins/marketplaces/ui-ux-pro-max-skill/.claude/skills/ui-ux-pro-max
python3 $S/scripts/search.py "multi-step form wizard validation" --domain ux
python3 $S/scripts/search.py "data table filters sorting admin" --domain ux
python3 $S/scripts/search.py "dashboard status severity" --domain ux
python3 $S/scripts/search.py "accessibility focus contrast" --domain ux
python3 $S/scripts/search.py "react performance state" --stack react
```

- Доступность: контраст ≥ 4.5:1, видимый фокус, aria-label у иконок-кнопок, порядок Tab = визуальный.
- Формы: видимые подписи, ошибка рядом с полем, helper-текст, прогрессивное раскрытие (визард по шагам).
- Навигация: предсказуемое «назад», глубокие ссылки (каждая заявка и вкладка — свой URL).
- Состояния: загрузка (Skeleton), пусто (WidgetEmpty/EmptyState), ошибка (Alert), успех (Snackbar); анимации 150–300 мс, `prefers-reduced-motion`.
- Данные: не передавать смысл только цветом — серьёзность = цвет + подпись + иконка.

**frontend-design**:

- Ясная иерархия: на каждом экране сначала главный ответ (вердикт / статус / следующее действие), потом детали.
- Продуманная композиция и плотность: экран проверяющего — плотный рабочий инструмент; портал партнёра — спокойный и ведущий за руку.
- «Сильные моменты» в рамках ДС: баннер вердикта, живой прогон агентов, просмотр доказательств в рамке телефона, липкая панель решения.
- Шлифовка: выравнивания, ритм отступов по токенам, переполнение текста, длинные названия, пустые и крайние случаи.

## Что из скиллов НЕ берём

- Палитры, шрифтовые пары, «стили» (glassmorphism, brutalism и т.п.) и результат `--design-system` — эстетика уже задана BCC.
- Новые шрифты, сырые hex-цвета, собственные тени/радиусы — только `var(--b-...)` из bcc-styles.
- Эмодзи вместо иконок в интерфейсе платформы (иконки — из bcc-design). Исключение — демо-мини-приложение партнёра Coffee Go: это чужой продукт со своим брендом.
- Tailwind/shadcn и другие UI-библиотеки (и новые зависимости вообще).

## Storybook как эталон

- Список историй: `https://dev-bcc-design-frontend-arcade-storybook.apps.dev-okd-1-dc-1-d.clouds.bcc.kz/index.json`.
- Отрисовка отдельной истории для сравнения: `.../iframe.html?id=<story-id>&viewMode=story` — можно снять Playwright-скриншот и сравнить со своим экраном.
- Props — по JSDoc в `node_modules/bcc-design/typings/components/**`.

## Кто как применяет

| Агент | Когда | Что делает |
|---|---|---|
| Портал партнёра, консоль проверяющего | До начала кода | Вызывает Skill `ui-ux-pro-max:ui-ux-pro-max` и `frontend-design:frontend-design`, делает 3–5 поисков `--domain ux` по своим экранам, затем строит на bcc-design |
| Ревью кода и UX | На скриншотах готовых экранов | Проходит чек-лист ui-ux-pro-max (приоритеты 1→10) и шлифует по frontend-design, не выходя за рамки ДС |
