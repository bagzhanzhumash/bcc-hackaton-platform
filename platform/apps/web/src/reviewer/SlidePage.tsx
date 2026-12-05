import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Logotype, Spinner } from 'bcc-design';
import { SEVERITY_LABEL, SEVERITY_ORDER, type CheckRun, type Finding, type ServiceKind, type SubmissionDetail } from '@preflight/shared';
import { PLATFORM_LABEL, formatDate, plural } from '../components';
import { reviewerData } from './data';
import { serviceStats, sortFindings } from './helpers';
import { TileLegend, TileStrip, tileRows } from './CheckTiles';
import './slide.css';

const W = 1920;
const H = 1080;

const SERVICE_TITLE: Record<ServiceKind, string> = { security: 'Безопасность', qa: 'QA' };
const SERVICE_SUB: Record<ServiceKind, string> = {
  security: 'Автопроверка ИБ: секреты, хранение данных, сеть, мосты супераппа',
  qa: 'Автопроверка QA: сценарии клиента на iOS и Android в симуляторе',
};

function headline(run: CheckRun, service: ServiceKind): string {
  const { counts } = serviceStats(run, service);
  const noun = service === 'security'
    ? (n: number) => plural(n, ['критичная уязвимость', 'критичные уязвимости', 'критичных уязвимостей'])
    : (n: number) => plural(n, ['критичная ошибка', 'критичные ошибки', 'критичных ошибок']);
  if (counts.critical) return `${counts.critical} ${noun(counts.critical)} ${counts.critical === 1 ? 'блокирует' : 'блокируют'} публикацию`;
  if (counts.high) return `Критичных нет, ${counts.high} ${plural(counts.high, ['высокая находка требует', 'высокие находки требуют', 'высоких находок требуют'])} принять риск`;
  const minor = counts.medium + counts.low;
  if (minor) return `Можно публиковать: ${minor} ${plural(minor, ['замечание', 'замечания', 'замечаний'])} на следующую версию`;
  return 'Все проверки пройдены, замечаний нет';
}

function useFit() {
  const calc = () => Math.min(window.innerWidth / W, window.innerHeight / H);
  const [k, setK] = useState(calc);
  useEffect(() => {
    const on = () => setK(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return k;
}

function FindingTile({ f }: { f: Finding }) {
  return (
    <li className={`sl-find sl-find--${f.severity}`}>
      <span className={`sl-sev sl-sev--${f.severity}`}>{SEVERITY_LABEL[f.severity]}</span>
      <span className="sl-find__title">{f.title}</span>
      <span className="sl-find__impact">{f.impact}</span>
      {f.platforms.length > 0 && <span className="sl-find__plat">{f.platforms.map((p) => PLATFORM_LABEL[p]).join(' и ')}</span>}
    </li>
  );
}

function Slide({ detail, run, service }: { detail: SubmissionDetail; run: CheckRun; service: ServiceKind }) {
  const s = detail.submission;
  const stats = serviceStats(run, service);
  const allRows = tileRows(run, service);
  // Много категорий — показываем отдельно только те, где есть провалы, а чистые сворачиваем в одну строку.
  const clean = allRows.filter((r) => !r.worst);
  const rows = allRows.length > 9 && clean.length > 1
    ? [...allRows.filter((r) => r.worst), {
        category: `Ещё ${clean.length} ${plural(clean.length, ['категория', 'категории', 'категорий'])} без ошибок`,
        checks: clean.flatMap((r) => r.checks), passed: clean.reduce((n, r) => n + r.passed, 0), counted: clean.reduce((n, r) => n + r.counted, 0), worst: undefined,
      }]
    : allRows;
  const maxTiles = Math.max(...rows.map((r) => r.checks.length));
  const counted = stats.total - stats.skipped;
  const top = sortFindings(stats.findings).slice(0, 3);
  // Кадр с устройства показываем, только если это реальный снимок симулятора, а не служебная картинка.
  const shot = top.flatMap((f) => f.evidence).find((e) => e.kind === 'screenshot' && e.url && e.deviceFramed);
  const density = rows.length > 9 || maxTiles > 30 ? 'dense' : maxTiles <= 8 ? 'sparse' : 'normal';
  const platforms = service === 'qa'
    ? (['ios', 'android'] as const).map((p) => {
        const list = run.checks.filter((c) => c.service === 'qa' && c.platform === p && c.status !== 'skipped');
        return { p, passed: list.filter((c) => c.status === 'passed').length, total: list.length };
      }).filter((x) => x.total > 0)
    : [];

  return (
    <article className={`sl sl--${service} ${shot ? 'sl--shot' : ''}`} data-pw={`slide-${service}`}>
      <header className="sl-head">
        <div className="sl-brand">
          <Logotype.Bcc size="md" />
          <span className="sl-brand__product">Preflight</span>
        </div>
        <div className="sl-app">
          <span className="sl-app__name">{s.appName} {run.version}</span>
          <span className="sl-app__meta">{s.partnerName}, прогон №{run.number} от {formatDate(run.finishedAt ?? run.startedAt)}</span>
        </div>
      </header>

      <div className="sl-body">
        <section className="sl-verdict">
          <p className="sl-verdict__service">{SERVICE_TITLE[service]}<span>{SERVICE_SUB[service]}</span></p>
          <h1 className="sl-verdict__title">{headline(run, service)}</h1>
          <p className="sl-verdict__score">
            <b>{stats.passed}</b> из {counted} {plural(counted, ['проверки', 'проверок', 'проверок'])} пройдено
          </p>
          {platforms.length > 0 && (
            <ul className="sl-plat">
              {platforms.map((x) => (
                <li key={x.p}><span>{PLATFORM_LABEL[x.p]}</span><b>{x.passed}/{x.total}</b></li>
              ))}
            </ul>
          )}
          <ul className="sl-counts" aria-label="Находки по серьёзности">
            {SEVERITY_ORDER.map((sev) => (
              <li key={sev} className={`sl-count sl-count--${sev} ${stats.counts[sev] ? '' : 'sl-count--zero'}`}>
                <b>{stats.counts[sev]}</b>
                <span>{SEVERITY_LABEL[sev]}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={`sl-board sl-board--${density}`} aria-label="Проверки по категориям">
          <div className="sl-board__head">
            <h2>Каждая клетка — одна проверка</h2>
            <TileLegend size="lg" />
          </div>
          <ul className="sl-board__rows">
            {rows.map((r) => (
              <li key={r.category} className={`sl-row ${r.worst ? `sl-row--${r.worst}` : ''}`}>
                <span className="sl-row__cat">{r.category}</span>
                <span className="sl-row__val">{r.passed}/{r.counted}</span>
                <TileStrip checks={r.checks} size="lg" />
              </li>
            ))}
          </ul>
        </section>
        {shot && (
          <figure className="sl-shot">
            <img src={shot.url} alt={shot.caption} />
            <figcaption>{shot.caption}</figcaption>
          </figure>
        )}
      </div>

      <footer className="sl-foot">
        {top.length ? (
          <>
            <h2 className="sl-foot__title">Главное, что нашла проверка</h2>
            <ol className="sl-finds">{top.map((f) => <FindingTile key={f.id} f={f} />)}</ol>
          </>
        ) : (
          <p className="sl-foot__ok">Сервис не нашёл проблем. Окончательное решение принимает проверяющий банка.</p>
        )}
      </footer>
    </article>
  );
}

/** Слайд 16:9 для презентации: итог одного сервиса крупно, читается с проектора. */
export default function SlidePage() {
  const { id = '', service: svcParam } = useParams();
  const service: ServiceKind = svcParam === 'qa' ? 'qa' : 'security';
  const k = useFit();
  const [detail, setDetail] = useState<SubmissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    reviewerData.getSubmission(id).then(setDetail).catch((e) => setError(e instanceof Error ? e.message : 'Ошибка загрузки'));
  }, [id]);

  useEffect(() => {
    document.title = `${SERVICE_TITLE[service]}: слайд ${id} — BCC Preflight`;
  }, [id, service]);

  const run = detail?.currentRun;
  return (
    <div className="sl-stage">
      <div className="sl-frame" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${k})` }}>
        {error ? (
          <div className="sl-msg">Не удалось загрузить заявку {id}: {error}. <Link to={`/reviewer/submissions/${id}`}>Вернуться к заявке</Link></div>
        ) : !detail ? (
          <div className="sl-msg"><Spinner size="lg" visible /></div>
        ) : !run || run.state !== 'done' ? (
          <div className="sl-msg">Прогон ещё не завершён. Слайд появится, когда автопроверка закончится.</div>
        ) : (
          <Slide detail={detail} run={run} service={service} />
        )}
      </div>
      <nav className="sl-switch" aria-label="Слайды">
        <Link to={`/reviewer/submissions/${id}`}>К заявке</Link>
        <Link to={`/reviewer/submissions/${id}/slide/security`} aria-current={service === 'security' ? 'page' : undefined}>ИБ</Link>
        <Link to={`/reviewer/submissions/${id}/slide/qa`} aria-current={service === 'qa' ? 'page' : undefined}>QA</Link>
      </nav>
    </div>
  );
}
