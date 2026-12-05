import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Skeleton } from 'bcc-design';
import { DEMO_PARTNER, type SubmissionListItem, type SubmissionStatus } from '@preflight/shared';
import { api } from '../api/client';
import {
  EmptyState, PageHeader, StatusTag, formatDate, plural,
  IconAlert, IconCheckCircle, IconClock, IconPlus,
} from '../components';
import { RunSummary } from './RunSummary';
import { SOURCE_LABEL } from './labels';
import { DRAFT_KEY, readJson } from './storage';
import type { WizardForm } from './wizard/form';

/** Порядок в списке: сначала то, где нужно действие партнёра. */
const STATUS_PRIORITY: Record<SubmissionStatus, number> = {
  changes_requested: 0,
  approved: 1,
  auto_check: 2,
  in_review: 3,
  draft: 4,
  published: 5,
  rejected: 6,
};

interface Cta {
  label: string;
  view: 'accentPrimary' | 'accentSecondary' | 'neutralFilledSecondary';
  to: string;
}

function ctaFor(item: SubmissionListItem): Cta {
  const base = `/partner/submissions/${item.id}`;
  switch (item.status) {
    case 'auto_check': return { label: 'Смотреть прогон', view: 'accentSecondary', to: base };
    case 'in_review': return { label: 'Открыть отчёт', view: 'neutralFilledSecondary', to: base };
    case 'changes_requested': return { label: 'Подать исправленную версию', view: 'accentPrimary', to: `${base}?resubmit=1` };
    case 'approved': return { label: 'Опубликовать', view: 'accentPrimary', to: base };
    case 'rejected': return { label: 'Подробнее', view: 'neutralFilledSecondary', to: base };
    case 'published': return { label: 'Открыть', view: 'neutralFilledSecondary', to: base };
    default: return { label: 'Открыть', view: 'neutralFilledSecondary', to: base };
  }
}

function SummaryTile({ icon, value, label, caption, tone }: { icon: ReactNode; value: number; label: string; caption: string; tone: 'info' | 'warning' | 'success' }) {
  return (
    <div className={`pf-panel pp-tile pp-tile--${tone}`} data-pw={`tile-${tone}`}>
      <span className="pp-tile__icon">{icon}</span>
      <div>
        <p className="pp-tile__value">{value}</p>
        <p className="pp-tile__label">{label}</p>
        <p className="pp-tile__caption">{caption}</p>
      </div>
    </div>
  );
}

function AppAvatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
  return <span className="pp-app-avatar" aria-hidden="true">{initials}</span>;
}

function ListSkeleton() {
  return (
    <div className="pf-stack" aria-busy="true" aria-label="Загрузка заявок">
      <div className="pp-tiles">
        {[0, 1, 2].map((i) => <Skeleton key={i} visible br={16} style={{ height: 104 }} />)}
      </div>
      <Skeleton visible br={16} style={{ height: 320 }} />
    </div>
  );
}

export default function SubmissionsListPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = useMemo(() => readJson<{ form?: WizardForm }>(DRAFT_KEY)?.form ?? null, []);

  const load = useCallback(() => {
    setError(null);
    api.listSubmissions(DEMO_PARTNER)
      .then((list) => setItems(list))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Неизвестная ошибка'));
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

  const stats = useMemo(() => {
    const list = items ?? [];
    return {
      onCheck: list.filter((i) => i.status === 'auto_check' || i.status === 'in_review').length,
      changes: list.filter((i) => i.status === 'changes_requested').length,
      live: list.filter((i) => i.status === 'published' || i.status === 'approved').length,
      published: list.filter((i) => i.status === 'published').length,
    };
  }, [items]);

  const newButton = (
    <Button view="accentPrimary" size="m" iconLeft={<IconPlus size={18} />} onClick={() => navigate('/partner/new')} data-pw="new-submission">
      Новая заявка
    </Button>
  );

  const open = (to: string) => navigate(to);
  const onRowKey = (e: KeyboardEvent<HTMLDivElement>, to: string) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(to); }
  };

  return (
    <div className="pp-page" data-pw="partner-submissions">
      <PageHeader
        title="Мои заявки"
        subtitle={items ? `${DEMO_PARTNER} · ${items.length} ${plural(items.length, ['заявка', 'заявки', 'заявок'])}` : DEMO_PARTNER}
        actions={newButton}
      />

      {draft && (
        <div className="pf-panel pp-draft-banner" data-pw="draft-banner">
          <div>
            <p className="pp-draft-banner__title">Незаконченная заявка{draft.appName ? `: ${draft.appName}` : ''}</p>
            <p className="pf-muted pp-draft-banner__text">Черновик сохранён в этом браузере. Продолжите с того места, где остановились.</p>
          </div>
          <Button view="accentSecondary" size="s" onClick={() => navigate('/partner/new')}>Продолжить</Button>
        </div>
      )}

      {error && (
        <Alert autoCloseDelay={null} variant="error" title="Не удалось загрузить заявки" fullWidth disableTruncate actionButtonText="Повторить" actionButtonHandler={load}>
          Проверьте соединение и попробуйте ещё раз. ({error})
        </Alert>
      )}

      {!items && !error && <ListSkeleton />}

      {items && (
        <>
          <div className="pp-tiles">
            <SummaryTile tone="info" icon={<IconClock size={22} />} value={stats.onCheck} label="На проверке"
              caption="Автопроверка или ревью банка" />
            <SummaryTile tone="warning" icon={<IconAlert size={22} />} value={stats.changes} label="На доработке"
              caption={stats.changes ? 'Нужно исправить и подать заново' : 'Ничего не ждёт ваших действий'} />
            <SummaryTile tone="success" icon={<IconCheckCircle size={22} />} value={stats.published} label="Опубликовано"
              caption={stats.live - stats.published ? `Ещё ${stats.live - stats.published} одобрено и ждёт публикации` : 'Доступны клиентам в супераппе'} />
          </div>

          {sorted.length === 0 ? (
            <div className="pf-panel">
              <EmptyState
                title="Заявок пока нет"
                description="Подайте мини-приложение на проверку: платформа проверит безопасность и работоспособность, а банк примет решение о публикации."
                actionLabel="Подать первую заявку"
                onAction={() => navigate('/partner/new')}
              />
            </div>
          ) : (
            <div className="pf-panel pp-table" role="table" aria-label="Заявки">
              <div className="pp-table__row pp-table__row--head" role="row">
                <span role="columnheader">Мини-приложение</span>
                <span role="columnheader">Версия</span>
                <span role="columnheader">Статус</span>
                <span role="columnheader">Последний прогон</span>
                <span role="columnheader" className="pp-sr">Действие</span>
              </div>
              {sorted.map((item) => {
                const cta = ctaFor(item);
                const to = `/partner/submissions/${item.id}`;
                return (
                  <div
                    key={item.id}
                    className={`pp-table__row pp-table__row--item ${item.status === 'changes_requested' ? 'pp-table__row--attention' : ''}`}
                    role="row"
                    tabIndex={0}
                    onClick={() => open(to)}
                    onKeyDown={(e) => onRowKey(e, to)}
                    data-pw={`submission-row-${item.id}`}
                  >
                    <span role="cell" className="pp-table__app">
                      <AppAvatar name={item.appName} />
                      <span style={{ minWidth: 0 }}>
                        <span className="pp-table__app-name">{item.appName}</span>
                        <span className="pp-table__app-meta">{item.id} · {SOURCE_LABEL[item.sourceType]}</span>
                      </span>
                    </span>
                    <span role="cell" className="pp-table__version">{item.version}</span>
                    <span role="cell" className="pp-table__status">
                      <StatusTag status={item.status} />
                      <span className="pf-muted pp-table__date">{formatDate(item.updatedAt)}</span>
                    </span>
                    <span role="cell">
                      {item.status === 'rejected' ? (
                        <span className="pf-muted pp-small">Решение окончательное</span>
                      ) : (
                        <RunSummary verdict={item.verdict} counts={item.counts} running={item.status === 'auto_check' || item.runState === 'running'} />
                      )}
                    </span>
                    <span role="cell" className="pp-table__cta">
                      <Button
                        view={cta.view}
                        size="s"
                        onClick={(e: MouseEvent) => { e.stopPropagation(); open(cta.to); }}
                        data-pw={`cta-${item.id}`}
                      >
                        {cta.label}
                      </Button>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
