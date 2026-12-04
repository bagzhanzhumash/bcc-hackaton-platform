import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, Skeleton, TableV2, Tabs } from 'bcc-design';
import type { ColumnV2 } from 'bcc-design';
import type { SubmissionListItem } from '@preflight/shared';
import { PageHeader, StatusTag, formatDate, plural, IconRefresh } from '../components';
import { reviewerData } from './data';
import { OfflineBadge, SeverityCounts, SourceTag, VerdictMini } from './ui';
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

// ───────────── Ячейки таблицы (компоненты: TableV2 добавляет им props table/row) ─────────────

function AppCell({ item }: { item: SubmissionListItem }) {
  return (
    <span className="rv-appcell">
      <span className="rv-appcell__icon" aria-hidden="true">{item.appName.slice(0, 1)}</span>
      <span className="rv-appcell__text">
        <span className="rv-appcell__name">{item.appName}</span>
        <span className="rv-appcell__partner">{item.partnerName}</span>
      </span>
    </span>
  );
}

/** Версия + источник (H5/mPaaS) в одной ячейке — чтобы таблица помещалась на 1280 px без горизонтальной прокрутки. */
function VersionCell({ item }: { item: SubmissionListItem }) {
  return (
    <span className="rv-stack-cell">
      <span className="rv-version-line"><span className="rv-strong">{item.version}</span><SourceTag source={item.sourceType} /></span>
      <span className="rv-sub pf-mono">{item.id}</span>
    </span>
  );
}

function VerdictCell({ item }: { item: SubmissionListItem }) {
  return <VerdictMini verdict={item.verdict} running={item.runState === 'running' || item.status === 'auto_check'} />;
}

function CountsCell({ item }: { item: SubmissionListItem }) {
  return <SeverityCounts counts={item.counts} />;
}

function TimeCell({ item }: { item: SubmissionListItem }) {
  if (item.status === 'in_review') {
    const long = ageHours(item.updatedAt) > 24;
    return (
      <span className="rv-stack-cell">
        <span className={long ? 'rv-wait rv-wait--long' : 'rv-wait'}>ждёт {formatAge(item.updatedAt)}</span>
        <span className="rv-sub">с {formatDate(item.updatedAt)}</span>
      </span>
    );
  }
  return (
    <span className="rv-stack-cell">
      <span>{formatDate(item.updatedAt)}</span>
      <span className="rv-sub">обновлена</span>
    </span>
  );
}

function StatusCell({ item }: { item: SubmissionListItem }) {
  return <StatusTag status={item.status} />;
}

const columns: ColumnV2[] = [
  { id: 'app', type: 'custom', accessorKey: 'app', title: 'Приложение и партнёр', isCustom: true, disableSort: true, width: '250px' },
  { id: 'version', type: 'custom', accessorKey: 'version', title: 'Версия', isCustom: true, disableSort: true, width: '130px' },
  { id: 'verdict', type: 'custom', accessorKey: 'verdict', title: 'Вердикт платформы', isCustom: true, disableSort: true, width: '150px' },
  { id: 'counts', type: 'custom', accessorKey: 'counts', title: 'Находки', isCustom: true, disableSort: true, width: '136px', tooltipTitle: 'Критичные · высокие · средние · низкие' },
  { id: 'time', type: 'custom', accessorKey: 'time', title: 'Ожидание', isCustom: true, disableSort: true, width: '160px' },
  { id: 'status', type: 'custom', accessorKey: 'status', title: 'Статус', isCustom: true, disableSort: true, width: '116px' },
];

// ───────────── KPI ─────────────

function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: 'error' | 'success' }) {
  return (
    <div className={`pf-panel rv-kpi ${tone ? `rv-kpi--${tone}` : ''}`}>
      <span className="rv-kpi__label">{label}</span>
      <span className="rv-kpi__value">{value}</span>
      {hint && <span className="rv-kpi__hint">{hint}</span>}
    </div>
  );
}

export default function QueuePage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: QueueTab = isTab(params.get('tab')) ? (params.get('tab') as QueueTab) : 'review';
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setItems(await reviewerData.listSubmissions());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить очередь');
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

  const all = items ?? [];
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

  const data = rows.map((item) => ({
    id: item.id,
    app: { component: <AppCell item={item} /> },
    version: { component: <VersionCell item={item} /> },
    verdict: { component: <VerdictCell item={item} /> },
    counts: { component: <CountsCell item={item} /> },
    time: { component: <TimeCell item={item} /> },
    status: { component: <StatusCell item={item} /> },
  }));

  const setTab = (id: string | number) => {
    const next = new URLSearchParams(params);
    if (id === 'review') next.delete('tab'); else next.set('tab', String(id));
    setParams(next, { replace: true });
  };

  return (
    <div className="rv-queue" data-pw="reviewer-queue">
      <PageHeader
        title="Очередь проверки"
        subtitle="Заявки партнёров после автопроверки ИБ и QA. Сначала — ждущие решения, с блокерами выше."
        titleAddon={<OfflineBadge />}
        actions={
          <Button view="neutralFilledSecondary" size="m" iconLeft={<IconRefresh size={18} />} loading={refreshing} onClick={load}>
            Обновить
          </Button>
        }
      />

      <div className="rv-kpis">
        {items ? (
          <>
            <Kpi label="Ждут решения" value={kpi.queue} hint={`${plural(kpi.queue, ['заявка', 'заявки', 'заявок'])} на ревью`} />
            <Kpi label="С блокерами" value={kpi.blockers} hint="есть критичные находки" tone={kpi.blockers ? 'error' : undefined} />
            <Kpi label="Среднее время ревью" value="3 ч 40 мин" hint="за 30 дней · демо-значение" />
            <Kpi label="Одобрено за неделю" value={kpi.approvedWeek} hint="включая опубликованные" tone="success" />
          </>
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} visible br={16} style={{ height: 104 }} />)
        )}
      </div>

      <section className="pf-panel rv-queue__panel">
        <div className="rv-queue__toolbar">
          <Tabs
            tabs={TAB_TITLES.map((t) => ({ id: t.id, title: t.title, counter: items ? counters[t.id] : undefined }))}
            selectedId={tab}
            onChange={(id: string | number) => setTab(id)}
            truncateText={false}
          />
          <div className="rv-queue__search">
            <Input
              size="sm"
              placeholder="Поиск по названию, партнёру или номеру"
              value={query}
              onChange={(_, { value }) => setQuery(value)}
              clear
              onClear={() => setQuery('')}
              fullWidth
              aria-label="Поиск по названию, партнёру или номеру заявки"
              data-pw="queue-search"
            />
          </div>
        </div>

        {error && (
          <div style={{ padding: '0 20px 16px' }}>
            <Alert autoCloseDelay={null} variant="error" title="Не удалось загрузить очередь" fullWidth actionButtonText="Повторить" actionButtonHandler={load}>{error}</Alert>
          </div>
        )}

        <div className="rv-table" data-pw="queue-table">
          <TableV2
            columns={columns}
            data={data}
            onRowClick={(row) => navigate(`/reviewer/submissions/${(row.original as { id: string }).id}`)}
            disablePagination
            isLoading={!items && !error}
            isEmpty={!!items && rows.length === 0}
            emptyTitle={query ? 'Ничего не найдено' : 'Здесь пока пусто'}
            emptyDescription={query ? 'Измените запрос или откройте вкладку «Все».' : 'Заявки с этим статусом появятся автоматически.'}
          />
        </div>
      </section>
    </div>
  );
}
