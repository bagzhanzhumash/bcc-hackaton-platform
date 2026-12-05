import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BadgeCheck, FilePenLine, Hourglass, Plus, RotateCcw, ScanSearch, Send, Sparkles } from 'lucide-react';
import { DEMO_PARTNER, type SubmissionListItem, type SubmissionStatus } from '@preflight/shared';
import { api, errorMessage } from '../api/client';
import {
  Button, Callout, EmptyState, PageHeader, Segmented, Skeleton, StatusBadge, cn, countLabel, formatRelative,
} from '../components';
import { SOURCE_LABEL } from './labels';
import { DRAFT_KEY, readJson } from './storage';
import { AppMark, RunSummary } from './ui';
import type { WizardForm } from './wizard/form';

/** Порядок в списке: сначала то, где нужно действие партнёра. */
const STATUS_PRIORITY: Record<SubmissionStatus, number> = {
  changes_requested: 0, approved: 1, auto_check: 2, in_review: 3, draft: 4, published: 5, rejected: 6,
};

type Filter = 'all' | 'action' | 'checking' | 'done';
const FILTER_STATUSES: Record<Exclude<Filter, 'all'>, SubmissionStatus[]> = {
  action: ['changes_requested', 'approved'],
  checking: ['auto_check', 'in_review'],
  done: ['published', 'rejected'],
};

const EMPTY_FILTER_TITLE: Record<Filter, string> = {
  all: 'Заявок нет',
  action: 'Ничего не ждёт ваших действий',
  checking: 'Сейчас ничего не проверяется',
  done: 'Завершённых заявок пока нет',
};

interface Cta { label: string; variant: 'primary' | 'secondary' | 'ghost'; to: string }

function ctaFor(item: SubmissionListItem): Cta {
  const base = `/partner/submissions/${item.id}`;
  switch (item.status) {
    case 'auto_check': return { label: 'Смотреть прогон', variant: 'secondary', to: base };
    case 'in_review': return { label: 'Открыть отчёт', variant: 'ghost', to: base };
    case 'changes_requested': return { label: 'Подать исправленную версию', variant: 'primary', to: `${base}?resubmit=1` };
    case 'approved': return { label: 'Опубликовать', variant: 'primary', to: base };
    case 'rejected': return { label: 'Подробнее', variant: 'ghost', to: base };
    default: return { label: 'Открыть', variant: 'ghost', to: base };
  }
}

// ───────────── «Следующий шаг» — одна главная подсказка над списком ─────────────

interface NextStep { tone: 'high' | 'ok' | 'cobalt' | 'neutral'; icon: ReactNode; title: string; text: string; action?: { label: string; to: string } }

function nextStepFor(items: SubmissionListItem[]): NextStep {
  const byPriority = [...items].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]);
  const changes = items.filter((i) => i.status === 'changes_requested');
  if (changes.length) {
    const first = changes[0];
    const blockers = first.counts ? first.counts.critical + first.counts.high : 0;
    return {
      tone: 'high',
      icon: <RotateCcw size={22} />,
      title: changes.length > 1
        ? `${countLabel(changes.length, ['заявка ждёт', 'заявки ждут', 'заявок ждут'])} исправлений`
        : `${first.appName} ${first.version} вернули на доработку`,
      text: blockers
        ? `Банк прислал отчёт: ${countLabel(blockers, ['замечание', 'замечания', 'замечаний'])} нужно исправить до повторной подачи. В отчёте — доказательства и как исправить.`
        : 'Банк прислал отчёт о доработке. Учтите комментарий проверяющего и подайте новую версию.',
      action: { label: 'Открыть отчёт о доработке', to: `/partner/submissions/${first.id}` },
    };
  }
  const approved = byPriority.find((i) => i.status === 'approved');
  if (approved) {
    return {
      tone: 'ok',
      icon: <BadgeCheck size={22} />,
      title: `${approved.appName} ${approved.version} одобрено банком`,
      text: 'Осталось опубликовать: после этого мини-приложение появится в каталоге супераппа.',
      action: { label: 'Перейти к публикации', to: `/partner/submissions/${approved.id}` },
    };
  }
  const checking = items.filter((i) => i.status === 'auto_check' || i.status === 'in_review');
  if (checking.length) {
    const running = checking.find((i) => i.status === 'auto_check');
    return {
      tone: 'cobalt',
      icon: running ? <ScanSearch size={22} /> : <Hourglass size={22} />,
      title: running ? `Идёт автопроверка ${running.appName} ${running.version}` : 'Ждём решения банка',
      text: running
        ? 'Сервисы ИБ и QA проверяют версию. Ход проверки можно смотреть вживую — или вернуться позже, статус обновится сам.'
        : 'Автопроверка завершена, проверяющий изучает результаты. Обычно решение приходит за 1–2 рабочих дня.',
      action: running ? { label: 'Смотреть прогон', to: `/partner/submissions/${running.id}` } : undefined,
    };
  }
  return {
    tone: 'neutral',
    icon: <Sparkles size={22} />,
    title: 'Ничего не ждёт ваших действий',
    text: 'Новую версию или новое мини-приложение подайте через новую заявку.',
  };
}

const NEXT_TONE: Record<NextStep['tone'], { edge: string; icon: string }> = {
  high: { edge: 'before:bg-high', icon: 'bg-high-soft text-high-ink' },
  ok: { edge: 'before:bg-ok', icon: 'bg-ok-soft text-ok-ink' },
  cobalt: { edge: 'before:bg-cobalt', icon: 'bg-cobalt-soft text-cobalt' },
  neutral: { edge: 'before:bg-line-strong', icon: 'bg-ink/[0.06] text-ink-2' },
};

function NextStepPanel({ step }: { step: NextStep }) {
  const t = NEXT_TONE[step.tone];
  return (
    <section
      className={cn('panel relative flex flex-col gap-4 overflow-hidden py-5 pl-6 pr-5 before:absolute before:inset-y-0 before:left-0 before:w-1 sm:flex-row sm:items-center', t.edge)}
      data-pw="next-step"
      aria-label="Следующий шаг"
    >
      <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-md', t.icon)}>{step.icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink-3">Следующий шаг</p>
        <h2 className="mt-0.5 text-xl font-semibold">{step.title}</h2>
        <p className="mt-1 max-w-[72ch] text-base text-ink-2">{step.text}</p>
      </div>
      {step.action && (
        <Button asChild variant="secondary" className="shrink-0">
          <Link to={step.action.to}>{step.action.label}<ArrowRight size={16} /></Link>
        </Button>
      )}
    </section>
  );
}

// ───────────── Путь публикации — подсказка для новичка ─────────────

const JOURNEY: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <Send size={16} />, title: 'Подача', text: 'Пять шагов мастера: приложение, источник, окружение, сценарии.' },
  { icon: <ScanSearch size={16} />, title: 'Автопроверка', text: 'ИБ и QA проверяют безопасность и работоспособность, 15–20 минут.' },
  { icon: <Hourglass size={16} />, title: 'Ревью банка', text: 'Проверяющий изучает отчёт и принимает решение за 1–2 рабочих дня.' },
  { icon: <BadgeCheck size={16} />, title: 'Публикация', text: 'После одобрения вы сами публикуете приложение в каталоге.' },
];

function JourneyStrip({ className }: { className?: string }) {
  return (
    <section className={cn('rounded-lg border border-dashed border-line-strong p-5', className)} aria-label="Как проходит публикация">
      <h2 className="text-md font-semibold">Как проходит публикация</h2>
      <ol className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {JOURNEY.map((j, i) => (
          <li key={j.title} className="relative flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-surface text-ink-2 ring-1 ring-line">{j.icon}</span>
            <span className="min-w-0">
              <span className="block text-base font-semibold"><span className="tabular text-ink-3">{i + 1}.</span> {j.title}</span>
              <span className="mt-0.5 block text-sm text-ink-3">{j.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ───────────── Таблица ─────────────

function ListSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Загрузка заявок">
      <Skeleton className="h-[108px] rounded-lg" />
      <div className="panel space-y-0 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-0">
            <Skeleton className="h-10 w-10 rounded-md" />
            <div className="flex-1 space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-3 w-32" /></div>
            <Skeleton className="h-6 w-28" />
            <Skeleton className="hidden h-8 w-40 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SubmissionRow({ item }: { item: SubmissionListItem }) {
  const navigate = useNavigate();
  const cta = ctaFor(item);
  const to = `/partner/submissions/${item.id}`;
  const attention = item.status === 'changes_requested' || item.status === 'approved';
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(to); }
  };
  return (
    <div
      role="row"
      tabIndex={0}
      onClick={() => navigate(to)}
      onKeyDown={onKey}
      data-pw={`submission-row-${item.id}`}
      className={cn(
        'group relative grid cursor-pointer grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 border-b border-line px-5 py-4 transition-colors last:border-0 hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-offset-[-2px] md:grid-cols-[minmax(0,2.2fr)_72px_minmax(0,1.2fr)_minmax(0,1.6fr)_236px]',
        attention && 'bg-high-soft/25',
      )}
    >
      {attention && <span aria-hidden className={cn('absolute inset-y-0 left-0 w-[3px]', item.status === 'approved' ? 'bg-ok' : 'bg-high')} />}
      <span role="cell" className="flex min-w-0 items-center gap-3">
        <AppMark name={item.appName} />
        <span className="min-w-0">
          <span className="block truncate text-md font-semibold text-ink group-hover:text-cobalt-ink">{item.appName}</span>
          <span className="block truncate text-sm text-ink-3">
            <span className="font-mono text-xs">{item.id}</span>, {SOURCE_LABEL[item.sourceType]}
            <span className="md:hidden">, версия {item.version}</span>
          </span>
        </span>
      </span>
      <span role="cell" className="tabular hidden font-mono text-sm text-ink md:block">{item.version}</span>
      <span role="cell" className="flex flex-col items-end gap-1 md:items-start">
        <StatusBadge status={item.status} />
        <span className="text-xs text-ink-3">{formatRelative(item.updatedAt)}</span>
      </span>
      <span role="cell" className="col-span-2 md:col-span-1">
        {item.status === 'rejected' ? (
          <span className="text-sm text-ink-3">Решение окончательное</span>
        ) : (
          <RunSummary verdict={item.verdict} counts={item.counts} running={item.status === 'auto_check' || item.runState === 'running'} />
        )}
      </span>
      <span role="cell" className="col-span-2 flex md:col-span-1 md:justify-end">
        <Button asChild variant={cta.variant} size="sm" className="w-full md:w-auto">
          <Link to={cta.to} onClick={(e) => e.stopPropagation()} data-pw={`cta-${item.id}`}>{cta.label}</Link>
        </Button>
      </span>
    </div>
  );
}

export default function SubmissionsListPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const draft = useMemo(() => readJson<{ form?: WizardForm }>(DRAFT_KEY)?.form ?? null, []);

  const load = useCallback(() => {
    setError(null);
    api.listSubmissions(DEMO_PARTNER).then(setItems).catch((e: unknown) => setError(errorMessage(e)));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Пока идёт автопроверка — тихо обновляем список, чтобы статус сменился сам.
  useEffect(() => {
    if (!items?.some((i) => i.status === 'auto_check')) return;
    const t = setInterval(() => { api.listSubmissions(DEMO_PARTNER).then(setItems).catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [items]);

  const sorted = useMemo(
    () => [...(items ?? [])].sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] || Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
    [items],
  );
  const visible = filter === 'all' ? sorted : sorted.filter((i) => FILTER_STATUSES[filter].includes(i.status));
  const count = (f: Exclude<Filter, 'all'>) => sorted.filter((i) => FILTER_STATUSES[f].includes(i.status)).length;

  return (
    <div data-pw="partner-submissions">
      <PageHeader
        title="Мои заявки"
        subtitle={items ? `${DEMO_PARTNER}, ${countLabel(items.length, ['заявка', 'заявки', 'заявок'])}` : DEMO_PARTNER}
        actions={
          <Button variant="primary" size="lg" iconLeft={<Plus size={18} />} onClick={() => navigate('/partner/new')} data-pw="new-submission">
            Новая заявка
          </Button>
        }
      />

      {draft && (
        <Callout
          tone="neutral"
          icon={<FilePenLine size={18} className="text-ink-2" />}
          title={`Незаконченная заявка${draft.appName ? `: ${draft.appName}` : ''}`}
          actions={<Button variant="secondary" size="sm" onClick={() => navigate('/partner/new')}>Продолжить</Button>}
          className="mb-6"
          data-pw="draft-banner"
        >
          Черновик сохранён в этом браузере. Продолжите с того места, где остановились.
        </Callout>
      )}

      {error && (
        <Callout tone="danger" title="Не удалось загрузить заявки" actions={<Button size="sm" onClick={load}>Повторить</Button>} className="mb-6">
          {error}
        </Callout>
      )}

      {!items && !error && <ListSkeleton />}

      {items && sorted.length === 0 && (
        <div className="space-y-6">
          <div className="panel">
            <EmptyState
              size="lg"
              title="Заявок пока нет"
              description="Подайте мини-приложение на проверку: платформа проверит безопасность и работоспособность, а банк примет решение о публикации."
              action={<Button variant="primary" size="lg" iconLeft={<Plus size={18} />} onClick={() => navigate('/partner/new')}>Подать первую заявку</Button>}
            />
          </div>
          <JourneyStrip />
        </div>
      )}

      {items && sorted.length > 0 && (
        <div className="space-y-6">
          <NextStepPanel step={nextStepFor(items)} />

          <section className="panel overflow-hidden" aria-label="Заявки">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
              <Segmented<Filter>
                value={filter}
                onValueChange={setFilter}
                size="sm"
                aria-label="Фильтр заявок"
                className="max-w-full overflow-x-auto"
                options={[
                  { value: 'all', label: 'Все', count: sorted.length },
                  { value: 'action', label: 'Ждут вас', count: count('action') },
                  { value: 'checking', label: 'На проверке', count: count('checking') },
                  { value: 'done', label: 'Завершены', count: count('done') },
                ]}
              />
              <p className="hidden text-sm text-ink-3 sm:block">Сначала заявки, где нужно ваше действие</p>
            </div>
            <div role="table" aria-label="Заявки">
              <div role="row" className="hidden grid-cols-[minmax(0,2.2fr)_72px_minmax(0,1.2fr)_minmax(0,1.6fr)_236px] gap-x-4 border-b border-line bg-sunken px-5 py-2 text-sm font-medium text-ink-3 md:grid">
                <span role="columnheader">Мини-приложение</span>
                <span role="columnheader">Версия</span>
                <span role="columnheader">Статус</span>
                <span role="columnheader">Последний прогон</span>
                <span role="columnheader" className="text-right"><span className="sr-only">Действие</span></span>
              </div>
              {visible.length === 0 ? (
                <EmptyState
                  size="sm"
                  type="nothing-found"
                  title={EMPTY_FILTER_TITLE[filter]}
                  action={<Button variant="link" onClick={() => setFilter('all')}>Показать все заявки</Button>}
                />
              ) : (
                visible.map((item) => <SubmissionRow key={item.id} item={item} />)
              )}
            </div>
          </section>

          <JourneyStrip />
        </div>
      )}
    </div>
  );
}
