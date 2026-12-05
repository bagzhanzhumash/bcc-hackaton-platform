import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Clock3, RefreshCw, Search, X } from 'lucide-react';
import type { SubmissionListItem } from '@preflight/shared';
import {
  Button, Callout, CountsInline, EmptyState, Input, Skeleton, StatusBadge, Tabs, TabsList, TabsTrigger,
  cn, formatDate, formatTime, plural,
} from '../components';
import { errorMessage } from '../api/client';
import { reviewerData } from './data';
import { OfflineBadge, SourceTag, VerdictMini } from './ui';
import { QUEUE_TAB_STATUSES, ageHours, formatAge, sortQueue, type QueueTab } from './helpers';

const TAB_TITLES: { id: QueueTab; title: string }[] = [
  { id: 'review', title: 'Ждут решения' },
  { id: 'auto', title: 'На автопроверке' },
  { id: 'changes', title: 'На доработке' },
  { id: 'done', title: 'Решённые' },
  { id: 'all', title: 'Все' },
];

function isTab(v: string | null): v is QueueTab {
  return !!v && TAB_TITLES.some((t) => t.id === v);
}

/** Вес находок для сортировки «по критичности»: критичные важнее любого числа высоких и т.д. */
function severityWeight(i: SubmissionListItem) {
  const c = i.counts;
  if (!c) return -1;
  return c.critical * 1e6 + c.high * 1e4 + c.medium * 1e2 + c.low;
}

/** Цвет полосы приоритета слева от строки: что ждёт решения и насколько остро. */
function priorityEdge(i: SubmissionListItem): string | undefined {
  if (i.status !== 'in_review') return undefined;
  if (i.counts?.critical) return 'bg-critical';
  if (i.counts?.high) return 'bg-high';
  return 'bg-cobalt/50';
}

const col = createColumnHelper<SubmissionListItem>();

const columns = [
  col.accessor('appName', {
    id: 'app',
    header: 'Приложение и партнёр',
    sortingFn: (a, b) => a.original.appName.localeCompare(b.original.appName, 'ru'),
    cell: ({ row }) => {
      const i = row.original;
      const edge = priorityEdge(i);
      return (
        <div className="flex min-w-0 items-center gap-3">
          {edge && <span aria-hidden className={cn('absolute inset-y-0 left-0 w-[3px]', edge)} />}
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-board text-base font-bold text-board-ink">
            {i.appName.slice(0, 1)}
          </span>
          <span className="min-w-0">
            <Link
              to={`/reviewer/submissions/${i.id}`}
              onClick={(e) => e.stopPropagation()}
              title={i.appName}
              className="block truncate text-md font-semibold text-ink hover:text-cobalt hover:underline hover:underline-offset-4"
            >
              {i.appName}
            </Link>
            <span className="block truncate text-sm text-ink-3" title={i.partnerName}>{i.partnerName}</span>
          </span>
        </div>
      );
    },
  }),
  col.accessor('version', {
    id: 'version',
    header: 'Версия',
    enableSorting: false,
    cell: ({ row }) => (
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-1.5">
          <span className="tabular text-base font-semibold text-ink">{row.original.version}</span>
          <SourceTag source={row.original.sourceType} />
        </span>
        <span className="font-mono text-xs text-ink-3">{row.original.id}</span>
      </div>
    ),
  }),
  col.accessor('verdict', {
    id: 'verdict',
    header: 'Вердикт платформы',
    enableSorting: false,
    cell: ({ row }) => <VerdictMini verdict={row.original.verdict} running={row.original.runState === 'running' || row.original.status === 'auto_check'} />,
  }),
  col.accessor((i) => severityWeight(i), {
    id: 'counts',
    header: 'Находки',
    sortDescFirst: true,
    cell: ({ row }) => <CountsInline counts={row.original.counts} />,
  }),
  col.accessor((i) => Date.parse(i.updatedAt), {
    id: 'time',
    header: 'Ожидание',
    sortDescFirst: false,
    cell: ({ row }) => {
      const i = row.original;
      if (i.status === 'in_review') {
        const long = ageHours(i.updatedAt) > 24;
        return (
          <div className="flex flex-col gap-0.5">
            <span className={cn('inline-flex items-center gap-1.5 text-base font-semibold', long ? 'text-high-ink' : 'text-ink')}>
              <Clock3 size={14} className={long ? 'text-high' : 'text-ink-3'} />
              ждёт {formatAge(i.updatedAt)}
            </span>
            <span className="text-xs text-ink-3">с {formatDate(i.updatedAt)}</span>
          </div>
        );
      }
      return (
        <div className="flex flex-col gap-0.5">
          <span className="whitespace-nowrap text-base text-ink">{formatDate(i.updatedAt, { short: true })}, {formatTime(i.updatedAt).slice(0, 5)}</span>
          <span className="text-xs text-ink-3">обновлена</span>
        </div>
      );
    },
  }),
  col.accessor('status', {
    id: 'status',
    header: 'Статус',
    enableSorting: false,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
];

const COL_WIDTH: Record<string, string> = {
  app: 'w-[26%]',
  version: 'w-[12%]',
  verdict: 'w-[14%]',
  counts: 'w-[14%]',
  time: 'w-[18%]',
  status: 'w-[16%]',
};

// ───────────── Сводка сверху ─────────────

function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint: string; tone?: 'critical' | 'ok' }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
      <span className="text-sm font-medium text-ink-2">{label}</span>
      <span
        className={cn(
          'tabular text-3xl font-bold tracking-[-0.02em]',
          tone === 'critical' ? 'text-critical' : tone === 'ok' ? 'text-ok-ink' : 'text-ink',
        )}
      >
        {value}
      </span>
      <span className="text-xs text-ink-3">{hint}</span>
    </div>
  );
}

function SortIcon({ dir }: { dir: false | 'asc' | 'desc' }) {
  if (dir === 'asc') return <ArrowUp size={13} />;
  if (dir === 'desc') return <ArrowDown size={13} />;
  return <ArrowUpDown size={13} className="opacity-45 group-hover:opacity-90" />;
}

export default function QueuePage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: QueueTab = isTab(params.get('tab')) ? (params.get('tab') as QueueTab) : 'review';
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([]);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setItems(await reviewerData.listSubmissions());
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить очередь'));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Пока есть заявки на автопроверке — обновляем очередь раз в 5 с.
  const hasRunning = !!items?.some((i) => i.status === 'auto_check');
  useEffect(() => {
    if (!hasRunning) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [hasRunning, load]);

  const all = useMemo(() => items ?? [], [items]);
  const counters = useMemo(() => {
    const r = {} as Record<QueueTab, number>;
    TAB_TITLES.forEach(({ id }) => {
      const st = QUEUE_TAB_STATUSES[id];
      r[id] = st ? all.filter((i) => st.includes(i.status)).length : all.length;
    });
    return r;
  }, [all]);

  const kpi = useMemo(() => {
    const inReview = all.filter((i) => i.status === 'in_review');
    const blockers = inReview.filter((i) => (i.counts?.critical ?? 0) > 0).length;
    const week = Date.now() - 7 * 86_400_000;
    const approvedWeek = all.filter((i) => (i.status === 'approved' || i.status === 'published') && Date.parse(i.updatedAt) >= week).length;
    return { queue: inReview.length, blockers, approvedWeek };
  }, [all]);

  const rows = useMemo(() => {
    const st = QUEUE_TAB_STATUSES[tab];
    const q = query.trim().toLowerCase();
    return sortQueue(all.filter((i) => (!st || st.includes(i.status)) && (!q || `${i.appName} ${i.partnerName} ${i.id}`.toLowerCase().includes(q))));
  }, [all, tab, query]);

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (r) => r.id,
  });

  const setTab = (id: string) => {
    const next = new URLSearchParams(params);
    if (id === 'review') next.delete('tab'); else next.set('tab', id);
    setParams(next, { replace: true });
  };

  const open = (id: string) => navigate(`/reviewer/submissions/${id}`);

  return (
    <div data-pw="reviewer-queue">
      <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-bold tracking-[-0.025em]">Очередь проверки</h1>
            <OfflineBadge />
          </div>
          <p className="mt-2 max-w-[72ch] text-md text-ink-2">
            Заявки партнёров после автопроверки ИБ и QA. Сначала — ждущие решения, с блокерами выше.
          </p>
        </div>
        <Button variant="secondary" iconLeft={<RefreshCw size={16} className={refreshing ? 'animate-spin' : undefined} />} onClick={load} disabled={refreshing}>
          Обновить
        </Button>
      </header>

      {/* Сводка: одна панель, разделённая на ячейки, — не четыре одинаковые карточки */}
      <section aria-label="Сводка очереди" className="panel mb-6 grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4 [&>*]:bg-surface">
        {items ? (
          <>
            <Stat label="Ждут решения" value={kpi.queue} hint={`${plural(kpi.queue, ['заявка', 'заявки', 'заявок'])} на ревью`} />
            <Stat label="С блокерами" value={kpi.blockers} hint="есть критичные находки" tone={kpi.blockers ? 'critical' : undefined} />
            <Stat label="Среднее время ревью" value={<span className="text-2xl">3 ч 40 мин</span>} hint="за 30 дней · демо-значение" />
            <Stat label="Одобрено за неделю" value={kpi.approvedWeek} hint="включая опубликованные" tone="ok" />
          </>
        ) : (
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2.5 px-5 py-4"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-8 w-16" /><Skeleton className="h-3 w-32" /></div>
          ))
        )}
      </section>

      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-line px-4 pt-2 sm:px-5">
          <Tabs value={tab} onValueChange={setTab} className="min-w-0 max-w-full flex-[1_0_auto]">
            <TabsList aria-label="Фильтр по статусу" className="border-b-0">
              {TAB_TITLES.map((t) => (
                <TabsTrigger key={t.id} value={t.id} count={items ? counters[t.id] : undefined}>
                  {t.title}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="w-full pb-3 sm:w-[300px]">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Название, партнёр или номер"
              aria-label="Поиск по названию, партнёру или номеру заявки"
              data-pw="queue-search"
              className="h-9 text-base"
              leading={<Search size={16} />}
              trailing={query ? (
                <button type="button" aria-label="Очистить поиск" onClick={() => setQuery('')} className="grid h-7 w-7 place-items-center rounded text-ink-3 hover:bg-ink/[0.06] hover:text-ink">
                  <X size={15} />
                </button>
              ) : undefined}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-sunken px-5 py-2 text-sm text-ink-3">
          {sorting.length === 0 ? (
            <span>Порядок: сначала ждущие решения, внутри — по критичности находок, затем дольше ждущие</span>
          ) : (
            <>
              <span>Сортировка по столбцу «{String(table.getColumn(sorting[0].id)?.columnDef.header ?? '')}»</span>
              <button type="button" onClick={() => setSorting([])} className="font-semibold text-cobalt hover:underline hover:underline-offset-4">
                Вернуть порядок по приоритету
              </button>
            </>
          )}
          {items && <span className="ml-auto tabular">{rows.length} {plural(rows.length, ['заявка', 'заявки', 'заявок'])}</span>}
        </div>

        {error && (
          <div className="p-4">
            <Callout tone="danger" title="Не удалось загрузить очередь" actions={<Button size="sm" onClick={load}>Повторить</Button>}>{error}</Callout>
          </div>
        )}

        <div className="scroll-thin overflow-x-auto" data-pw="queue-table">
          <table className="w-full min-w-[920px] table-fixed border-collapse text-left">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-line">
                  {hg.headers.map((h) => {
                    const canSort = h.column.getCanSort();
                    const dir = h.column.getIsSorted();
                    return (
                      <th
                        key={h.id}
                        scope="col"
                        aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : canSort ? 'none' : undefined}
                        title={h.id === 'counts' ? 'Критичные · высокие · средние · низкие' : undefined}
                        className={cn('h-10 px-4 text-xs font-semibold text-ink-3 first:pl-5', COL_WIDTH[h.id])}
                      >
                        {canSort ? (
                          <button
                            type="button"
                            onClick={h.column.getToggleSortingHandler()}
                            className={cn('group inline-flex items-center gap-1 rounded-xs hover:text-ink', dir && 'text-ink')}
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            <SortIcon dir={dir} />
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {!items && !error && Array.from({ length: 5 }, (_, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  {columns.map((_c, j) => (
                    <td key={j} className="px-4 py-4 first:pl-5"><Skeleton className={cn('h-4', j === 0 ? 'w-40' : 'w-20')} /></td>
                  ))}
                </tr>
              ))}
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => open(row.original.id)}
                  className="group cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-cobalt-soft/40"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="relative px-4 py-3 align-middle first:pl-5">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {items && rows.length === 0 && (
            <EmptyState
              type={query ? 'nothing-found' : 'no-data'}
              title={query ? 'Ничего не найдено' : 'Здесь пока пусто'}
              description={query ? 'Измените запрос или откройте вкладку «Все».' : 'Заявки с этим статусом появятся автоматически.'}
              size="sm"
              action={query ? <Button onClick={() => setQuery('')}>Сбросить поиск</Button> : undefined}
            />
          )}
        </div>
      </section>
    </div>
  );
}
