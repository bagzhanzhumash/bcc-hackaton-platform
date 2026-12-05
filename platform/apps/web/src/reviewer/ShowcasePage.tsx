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
import { trackSteps } from './StatusOverview';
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
  const top = sortFindings(stats.findings).slice(0, 2);
  return (
    <section className={`sc-svc sc-svc--${v.tone}`} data-pw={`showcase-${service}`}>
      <header className="sc-svc__head">
        <span className={`sc-svc__icon sc-svc__icon--${service}`}>{SVC[service].icon}</span>
        <h2>{SVC[service].title}</h2>
        <span className={`sc-svc__verdict sc-svc__verdict--${v.tone}`}>{v.text}</span>
      </header>
      <p className="sc-svc__score"><b>{stats.passed}</b> из {counted} {plural(counted, ['проверки', 'проверок', 'проверок'])} пройдено</p>
      <TileStrip checks={checks} size={checks.length > 60 ? 'sm' : 'lg'} />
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
          <ul>{rows.slice(0, 4).map((r) => <li key={r.category}>{r.category}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

/** Короткая дата для слайда: «4 дек., 23:09» без года. */
function short(note: string) {
  return note.replace(/\s\d{4}\sг\.,?/, ',').replace(/,,/, ',');
}

function Timeline({ detail }: { detail: SubmissionDetail }) {
  const TITLE: Record<string, string> = { 'Автопроверка ИБ и QA': 'Автопроверка', 'Публикация в супераппе': 'Публикация' };
  const list = trackSteps(detail.submission, detail.currentRun).map((st) => ({
    ...st,
    title: TITLE[st.title] ?? st.title,
    note: st.state === 'todo' ? '' : st.note.replace(/^прогон №\d+,\s*/, '').replace(/^повторная подача,\s*/, ''),
  }));
  return (
    <ol className="sc-tl" aria-label="Путь заявки" data-pw="showcase-timeline">
      {list.map((st) => (
        <li key={st.key} className={`sc-tl__step sc-tl__step--${st.state}`}>
          <span className="sc-tl__mark" aria-hidden />
          <span className="sc-tl__title">{st.title}</span>
          {st.note && <span className="sc-tl__note">{short(st.note)}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Блок решения проверяющего: что можно сделать с заявкой и почему. */
function Decision({ detail }: { detail: SubmissionDetail }) {
  const s = detail.submission;
  const c = detail.currentRun?.counts;
  const d = s.decision;
  if (s.status === 'approved' || s.status === 'published' || s.status === 'rejected' || s.status === 'changes_requested') {
    const map = {
      approved: { tone: 'ok', title: 'Заявка одобрена', text: d?.acceptedRisks.length ? `Принято рисков: ${d.acceptedRisks.length}, с обоснованием и сроком исправления.` : 'Партнёр может публиковать мини-приложение.' },
      published: { tone: 'ok', title: 'Одобрена и опубликована', text: d?.acceptedRisks.length ? `Принято рисков: ${d.acceptedRisks.length}, с обоснованием и сроком исправления.` : 'Мини-приложение доступно клиентам супераппа.' },
      changes_requested: { tone: 'warn', title: 'Вернули на доработку', text: 'Партнёр получил отчёт с доказательствами и подсказками, как исправить.' },
      rejected: { tone: 'error', title: 'Отклонена окончательно', text: 'Партнёр получил причину и комментарий без технических деталей.' },
    } as const;
    const m = map[s.status];
    return (
      <section className={`sc-dec sc-dec--${m.tone}`} data-pw="showcase-decision">
        <p className="sc-dec__label">Решение проверяющего</p>
        <h2>{m.title}</h2>
        <p className="sc-dec__text">{m.text}</p>
        {d?.reviewer && <p className="sc-dec__who">{d.reviewer}</p>}
      </section>
    );
  }
  const blocked = !!c?.critical;
  const risk = !blocked && !!c?.high;
  return (
    <section className={`sc-dec ${blocked ? 'sc-dec--error' : risk ? 'sc-dec--warn' : 'sc-dec--ok'}`} data-pw="showcase-decision">
      <p className="sc-dec__label">Решение проверяющего</p>
      <span className={`sc-btn ${blocked ? 'sc-btn--disabled' : 'sc-btn--primary'}`}>
        {blocked ? 'Одобрение недоступно' : risk ? 'Одобрить с принятием риска' : 'Одобрить'}
      </span>
      <p className="sc-dec__text">
        {blocked
          ? `${c!.critical} ${plural(c!.critical, ['критичная находка', 'критичные находки', 'критичных находок'])} — одобрить нельзя`
          : risk
            ? `По каждой высокой находке — обоснование и срок исправления`
            : 'Критичных и высоких находок нет'}
      </p>
      <span className="sc-btn sc-btn--dark">Вернуть на доработку</span>
      <span className="sc-btn sc-btn--ghost">Отклонить окончательно</span>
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

        <Timeline detail={detail} />

        <div className="sc-top">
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
        <Decision detail={detail} />
        </div>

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
      <div className="sl-frame" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${k})` }}>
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
