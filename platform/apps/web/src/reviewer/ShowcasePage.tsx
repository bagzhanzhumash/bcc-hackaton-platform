import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Logotype, Spinner } from 'bcc-design';
import {
  SEVERITY_LABEL, SEVERITY_ORDER, STATUS_LABEL, VERDICT_LABEL,
  type CheckRun, type ServiceKind, type SubmissionDetail, type SubmissionListItem, type SubmissionStatus,
} from '@preflight/shared';
import { plural, IconShield, IconChecklist } from '../components';
import { reviewerData } from './data';
import { serviceStats, sortFindings } from './helpers';
import { TileStrip, tileRows } from './CheckTiles';
import './slide.css';
import './showcase.css';

const W = 1920;
const H = 1080;

/** Порядок, в котором добираем заявки с другими статусами, чтобы в панели было 4 разных статуса. */
const STATUS_PICK: SubmissionStatus[] = ['in_review', 'auto_check', 'changes_requested', 'approved', 'published', 'rejected'];

function pickFour(all: SubmissionListItem[], selectedId: string): SubmissionListItem[] {
  const selected = all.find((i) => i.id === selectedId);
  const out: SubmissionListItem[] = selected ? [selected] : [];
  for (const st of STATUS_PICK) {
    if (out.length >= 4) break;
    if (out.some((i) => i.status === st)) continue;
    const it = all.find((i) => i.status === st && i.id !== selectedId);
    if (it) out.push(it);
  }
  return out;
}

const VERDICT_SENTENCE: Record<string, string> = {
  blocked: 'Есть критичные находки — одобрить нельзя, пока партнёр их не исправит.',
  ready_with_warnings: 'Критичных находок нет. Высокие можно принять с обоснованием и сроком.',
  ready: 'Проверки не нашли проблем. Решение за проверяющим.',
};

const SVC: Record<ServiceKind, { title: string; icon: JSX.Element }> = {
  security: { title: 'Безопасность', icon: <IconShield size={28} /> },
  qa: { title: 'QA', icon: <IconChecklist size={28} /> },
};

function svcVerdict(run: CheckRun, service: ServiceKind) {
  const { counts } = serviceStats(run, service);
  if (counts.critical) return { text: 'Блокирует публикацию', tone: 'error' as const };
  if (counts.high) return { text: 'Нужно принять риск', tone: 'warning' as const };
  if (counts.medium || counts.low) return { text: 'Есть замечания', tone: 'ok' as const };
  return { text: 'Без замечаний', tone: 'ok' as const };
}

function ServicePanel({ run, service }: { run: CheckRun; service: ServiceKind }) {
  const stats = serviceStats(run, service);
  const v = svcVerdict(run, service);
  const counted = stats.total - stats.skipped;
  const rows = tileRows(run, service);
  const checks = rows.flatMap((r) => r.checks);
  const top = sortFindings(stats.findings).slice(0, 3);
  return (
    <section className={`sc-svc sc-svc--${v.tone}`} data-pw={`showcase-${service}`}>
      <header className="sc-svc__head">
        <span className={`sc-svc__icon sc-svc__icon--${service}`}>{SVC[service].icon}</span>
        <h2>{SVC[service].title}</h2>
        <span className={`sc-svc__verdict sc-svc__verdict--${v.tone}`}>{v.text}</span>
      </header>
      <p className="sc-svc__score"><b>{stats.passed}</b> из {counted} {plural(counted, ['проверки', 'проверок', 'проверок'])} пройдено</p>
      <TileStrip checks={checks} size={checks.length > 70 ? 'sm' : 'lg'} />
      {top.length ? (
        <ul className="sc-svc__finds">
          {top.map((f) => (
            <li key={f.id}>
              <span className={`sc-sev sc-sev--${f.severity}`}>{SEVERITY_LABEL[f.severity]}</span>
              <span className="sc-svc__find">{f.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="sc-svc__clean">
          <p>Все проверки пройдены</p>
          <ul>{rows.slice(0, 8).map((r) => <li key={r.category}>{r.category}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

function initials(name: string) {
  return name.replace(/[«»"]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function Showcase({ detail, items }: { detail: SubmissionDetail; items: SubmissionListItem[] }) {
  const s = detail.submission;
  const run = detail.currentRun!;
  const version = s.versions[s.versions.length - 1]?.version ?? run.version;
  return (
    <div className="sc" data-pw="showcase">
      <aside className="sc-rail">
        <div className="sc-rail__brand">
          <Logotype.Bcc size="md" />
          <span>Preflight</span>
        </div>
        <h2 className="sc-rail__title">Заявки</h2>
        <ul className="sc-rail__list">
          {items.map((it) => (
            <li key={it.id} className={`sc-item ${it.id === s.id ? 'sc-item--active' : ''}`}>
              <span className="sc-item__icon">{initials(it.appName)}</span>
              <span className="sc-item__body">
                <span className="sc-item__name">{it.appName}</span>
                <span className={`sc-status sc-status--${it.status}`}>{STATUS_LABEL[it.status]}</span>
              </span>
            </li>
          ))}
        </ul>
      </aside>

      <main className="sc-main">
        <header className="sc-head">
          <div>
            <h1>{s.appName} <span>{version}</span></h1>
            <p>{s.partnerName}</p>
          </div>
          <span className={`sc-status sc-status--lg sc-status--${s.status}`}>{STATUS_LABEL[s.status]}</span>
        </header>

        <section className={`sc-verdict sc-verdict--${run.verdict ?? 'ready'}`} aria-label="Вердикт платформы">
          <div className="sc-verdict__text">
            <p className="sc-verdict__label">Вердикт платформы</p>
            <h2>{run.verdict ? VERDICT_LABEL[run.verdict] : 'Проверка идёт'}</h2>
            <p>{run.verdict ? VERDICT_SENTENCE[run.verdict] : ''}</p>
          </div>
          <ul className="sc-counts">
            {SEVERITY_ORDER.map((sev) => (
              <li key={sev} className={`sc-count sc-count--${sev} ${run.counts?.[sev] ? '' : 'sc-count--zero'}`}>
                <b>{run.counts?.[sev] ?? 0}</b>
                <span>{SEVERITY_LABEL[sev]}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="sc-services">
          <ServicePanel run={run} service="security" />
          <ServicePanel run={run} service="qa" />
        </div>
      </main>
    </div>
  );
}

/** Главный экран консоли проверяющего в формате 16:9 для презентации: 4 заявки, вердикт, ИБ и QA. */
export default function ShowcasePage() {
  const { id = '' } = useParams();
  const [k, setK] = useState(() => Math.min(window.innerWidth / W, window.innerHeight / H));
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [items, setItems] = useState<SubmissionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const on = () => setK(Math.min(window.innerWidth / W, window.innerHeight / H));
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  useEffect(() => {
    Promise.all([reviewerData.getSubmission(id), reviewerData.listSubmissions()])
      .then(([d, list]) => { setDetail(d); setItems(pickFour(list, id)); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Ошибка загрузки'));
    document.title = `Обзор ${id} — BCC Preflight`;
  }, [id]);

  return (
    <div className="sl-stage">
      <div className="sl-frame" style={{ width: W, height: H, transform: `scale(${k})` }}>
        {error ? (
          <div className="sl-msg">Не удалось загрузить заявку {id}: {error}. <Link to={`/reviewer/submissions/${id}`}>Вернуться к заявке</Link></div>
        ) : !detail || !items ? (
          <div className="sl-msg"><Spinner size="lg" visible /></div>
        ) : detail.currentRun?.state !== 'done' ? (
          <div className="sl-msg">Прогон ещё не завершён. Экран появится, когда автопроверка закончится.</div>
        ) : (
          <Showcase detail={detail} items={items} />
        )}
      </div>
      <nav className="sl-switch" aria-label="Экраны презентации">
        <Link to={`/reviewer/submissions/${id}`}>К заявке</Link>
        <Link to={`/reviewer/submissions/${id}/slide/security`}>ИБ</Link>
        <Link to={`/reviewer/submissions/${id}/slide/qa`}>QA</Link>
      </nav>
    </div>
  );
}
