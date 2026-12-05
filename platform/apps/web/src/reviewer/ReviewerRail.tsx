import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Logotype } from 'bcc-design';
import { STATUS_LABEL, type SubmissionListItem, type SubmissionStatus } from '@preflight/shared';
import { IconQueue } from '../components';
import { reviewerData } from './data';
import { formatAge, sortQueue } from './helpers';
import './rail.css';

interface Group { key: string; title: string; statuses: SubmissionStatus[] }

const GROUPS: Group[] = [
  { key: 'review', title: 'Ждут решения', statuses: ['in_review'] },
  { key: 'auto', title: 'Идёт автопроверка', statuses: ['auto_check'] },
  { key: 'changes', title: 'У партнёра на доработке', statuses: ['changes_requested'] },
  { key: 'done', title: 'Решение принято', statuses: ['approved', 'published', 'rejected'] },
];

function priority(it: SubmissionListItem): 'critical' | 'high' | 'none' {
  if (it.counts?.critical) return 'critical';
  if (it.counts?.high) return 'high';
  return 'none';
}

function initials(name: string) {
  return name.replace(/[«»"]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function RailItem({ it, active, onOpen }: { it: SubmissionListItem; active: boolean; onOpen: () => void }) {
  const p = priority(it);
  const c = it.counts;
  const running = it.status === 'auto_check' || it.runState === 'running';
  return (
    <li>
      <button
        type="button"
        className={`rail-item rail-item--${p} ${active ? 'rail-item--active' : ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={onOpen}
        data-pw={`rail-${it.id}`}
      >
        <span className="rail-item__icon" aria-hidden>{initials(it.appName)}</span>
        <span className="rail-item__body">
          <span className="rail-item__name">{it.appName}</span>
          <span className="rail-item__meta">
            <span>{it.version}</span>
            <span className={`rail-item__status rail-item__status--${it.status}`}>{STATUS_LABEL[it.status]}</span>
          </span>
        </span>
        <span className="rail-item__side">
          {running ? (
            <span className="rail-item__pulse" aria-label="Идёт проверка" />
          ) : c && (c.critical || c.high) ? (
            <span className="rail-item__counts">
              {c.critical > 0 && <span className="rail-cnt rail-cnt--critical" aria-label={`Критичных: ${c.critical}`}>{c.critical}</span>}
              {c.high > 0 && <span className="rail-cnt rail-cnt--high" aria-label={`Высоких: ${c.high}`}>{c.high}</span>}
            </span>
          ) : null}
          {it.status === 'in_review' && <span className="rail-item__age">{formatAge(it.updatedAt)}</span>}
        </span>
      </button>
    </li>
  );
}

/** Левая панель консоли проверяющего: заявки вместо меню, сгруппированные по тому, что с ними делать. */
export function ReviewerRail() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await reviewerData.listSubmissions());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // Перечитываем при каждом переходе (после решения статус меняется) и раз в 5 с, пока есть автопроверки.
  useEffect(() => { load(); }, [load, pathname]);
  const hasRunning = !!items?.some((i) => i.status === 'auto_check');
  useEffect(() => {
    const t = setInterval(load, hasRunning ? 5000 : 20000);
    return () => clearInterval(t);
  }, [load, hasRunning]);

  const activeId = pathname.match(/\/reviewer\/submissions\/([^/]+)/)?.[1];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (items ?? []).filter((i) => i.status !== 'draft');
    return sortQueue(q ? list.filter((i) => `${i.appName} ${i.partnerName} ${i.id}`.toLowerCase().includes(q)) : list);
  }, [items, query]);

  return (
    <aside className="rail" aria-label="Заявки на проверку" data-pw="reviewer-rail">
      <div className="rail__brand">
        <Logotype.Bcc size="sm" />
        <span className="rail__product">Preflight</span>
      </div>

      <button
        type="button"
        className={`rail__overview ${pathname === '/reviewer' ? 'rail__overview--active' : ''}`}
        onClick={() => navigate('/reviewer')}
        aria-current={pathname === '/reviewer' ? 'page' : undefined}
      >
        <IconQueue size={18} /> Очередь проверки
        {items && <span className="rail__overview-count">{items.filter((i) => i.status === 'in_review').length}</span>}
      </button>

      <label className="rail__search">
        <span className="rail__sr">Найти заявку</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Найти заявку"
          data-pw="rail-search"
        />
      </label>

      <nav className="rail__list" aria-label="Список заявок">
        {!items && !failed && <p className="rail__hint">Загружаем заявки…</p>}
        {failed && !items && (
          <p className="rail__hint">Список не загрузился. <button type="button" className="rail__retry" onClick={load}>Повторить</button></p>
        )}
        {items && filtered.length === 0 && <p className="rail__hint">{query ? 'Ничего не нашлось. Измените запрос.' : 'Заявок пока нет.'}</p>}
        {GROUPS.map((g) => {
          const list = filtered.filter((i) => g.statuses.includes(i.status));
          if (!list.length) return null;
          return (
            <section key={g.key} className="rail__group">
              <h2 className="rail__group-title">{g.title}<span>{list.length}</span></h2>
              <ul>
                {list.map((it) => (
                  <RailItem key={it.id} it={it} active={it.id === activeId} onOpen={() => navigate(`/reviewer/submissions/${it.id}`)} />
                ))}
              </ul>
            </section>
          );
        })}
      </nav>
    </aside>
  );
}
