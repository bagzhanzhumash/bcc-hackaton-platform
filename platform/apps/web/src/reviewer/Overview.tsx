import type { ReactNode } from 'react';
import { Tag } from 'bcc-design';
import { PERMISSION_LABEL, type Finding, type Submission } from '@preflight/shared';
import { SeverityTag, PLATFORM_LABEL, formatDate, IconCheckCircle, IconAlert, IconGlobe, IconLock, IconXCircle } from '../components';
import type { RunDiff } from './helpers';

// ───────────── Паспорт заявки ─────────────

function Field({ label, children, wide, span2 }: { label: string; children: ReactNode; wide?: boolean; span2?: boolean }) {
  return (
    <div className={`rv-pass__field ${wide ? 'rv-pass__field--wide' : ''} ${span2 ? 'rv-pass__field--span2' : ''}`}>
      <dt className="rv-pass__label">{label}</dt>
      <dd className="rv-pass__value">{children}</dd>
    </div>
  );
}

export function Passport({ submission: s }: { submission: Submission }) {
  const current = s.versions[s.versions.length - 1];
  const scenarios = s.scenarios.split('\n').map((x) => x.trim()).filter(Boolean);
  return (
    <section className="pf-panel rv-pass" data-pw="passport" aria-label="Паспорт заявки">
      <dl className="rv-pass__grid">
        <Field label={s.sourceType === 'h5' ? 'Источник · H5' : 'Источник · mPaaS'}>
          {s.sourceType === 'h5' ? (
            <>
              <a className="rv-pass__link" href={s.h5Url} target="_blank" rel="noopener noreferrer">
                <IconGlobe size={16} /> {s.h5Url?.replace(/^https?:\/\//, '')}
              </a>
              {s.ownership?.verified ? (
                <span className="rv-pass__ok"><IconCheckCircle size={14} /> Владение подтверждено {formatDate(s.ownership.verifiedAt, { time: false })} · {s.ownership.method === 'dns' ? 'DNS-запись' : 'файл на домене'}</span>
              ) : (
                <span className="rv-pass__warn"><IconAlert size={14} /> Владение доменом не подтверждено</span>
              )}
            </>
          ) : (
            <>
              <span className="pf-mono rv-pass__mono">{s.mpaasAppId}</span>
              <span className="rv-pass__muted">Пакет {s.packageSizeMb !== undefined ? `${s.packageSizeMb.toLocaleString('ru-RU')} МБ` : '—'} · забран из консоли mPaaS</span>
            </>
          )}
        </Field>
        <Field label="Профили">
          <span className="pf-row" style={{ gap: 6 }}>
            {s.platforms.map((p) => (
              <Tag key={p} size="sm" color="neutral" type="secondary">{PLATFORM_LABEL[p]} {p === 'ios' ? '390×844' : '360×800'}</Tag>
            ))}
          </span>
        </Field>
        <Field label="Разрешения (мосты)">
          <span className="pf-row" style={{ gap: 6 }}>
            {s.permissions.map((p) => <Tag key={p} size="sm" color="info" type="secondary">{PERMISSION_LABEL[p]}</Tag>)}
          </span>
        </Field>
        <Field label="Тестовые клиенты">
          <ul className="rv-pass__clients">
            {s.testClients.map((c) => (
              <li key={c.label}><span className="rv-pass__client-label">{c.label}</span><span className="pf-mono rv-pass__mono">{c.login}</span></li>
            ))}
          </ul>
          <span className="rv-pass__muted"><IconLock size={13} /> Пароли хранятся в сейфе и не показываются</span>
        </Field>
        <Field label={`Что изменено в версии ${current?.version ?? ''}`} span2>
          <span className="rv-pass__text">{current?.changelog || '—'}</span>
          <span className="rv-pass__muted">Подана {formatDate(current?.submittedAt)} · {s.partnerContact}</span>
        </Field>
        <Field label={`Сценарии партнёра · ${scenarios.length}`} wide>
          <ol className="rv-pass__scenarios">
            {scenarios.map((x, i) => <li key={i}>{x}</li>)}
          </ol>
        </Field>
      </dl>
    </section>
  );
}

// ───────────── Легенда правил ─────────────

export function RulesLegend() {
  return (
    <section className="rv-legend" aria-label="Правила решения" data-pw="rules-legend">
      <div className="rv-legend__item rv-legend__item--critical">
        <SeverityTag severity="critical" />
        <span><b>Нельзя пропускать:</b> публикация заблокирована</span>
      </div>
      <div className="rv-legend__item rv-legend__item--high">
        <SeverityTag severity="high" />
        <span><b>Только с принятием риска</b>, обоснованием и сроком</span>
      </div>
      <div className="rv-legend__item">
        <span className="pf-row" style={{ gap: 4, flexWrap: 'nowrap' }}><SeverityTag severity="medium" /><SeverityTag severity="low" /></span>
        <span><b>Можно опубликовать</b>, партнёр исправит в следующей версии</span>
      </div>
    </section>
  );
}

// ───────────── Сравнение с прошлым прогоном ─────────────

function DiffCol({ title, tone, items, icon, onOpen, empty }: {
  title: string;
  tone: 'fixed' | 'added' | 'remained';
  items: Finding[];
  icon: ReactNode;
  onOpen?: (f: Finding) => void;
  empty: string;
}) {
  return (
    <div className={`rv-diff__col rv-diff__col--${tone}`}>
      <div className="rv-diff__col-head">{icon}<span>{title}</span><b>{items.length}</b></div>
      {items.length ? (
        <ul className="rv-diff__list">
          {items.slice(0, 5).map((f) => (
            <li key={f.id}>
              {onOpen ? (
                <button type="button" onClick={() => onOpen(f)} className="rv-diff__item">
                  <span className={`rv-dot pf-sev-dot--${f.severity}`} /> <span className="rv-diff__t" title={f.title}>{f.title}</span>
                </button>
              ) : (
                <span className="rv-diff__item rv-diff__item--static">
                  <span className={`rv-dot pf-sev-dot--${f.severity}`} /> <span className="rv-diff__t" title={f.title}>{f.title}</span>
                </span>
              )}
            </li>
          ))}
          {items.length > 5 && <li className="rv-diff__more">и ещё {items.length - 5}</li>}
        </ul>
      ) : (
        <p className="rv-diff__empty">{empty}</p>
      )}
    </div>
  );
}

export function RunComparison({ diff, prevNumber, prevVersion, onOpen }: {
  diff: RunDiff;
  prevNumber: number;
  prevVersion: string;
  onOpen: (f: Finding) => void;
}) {
  return (
    <section className="pf-panel rv-diff" data-pw="run-diff">
      <header className="rv-section-head">
        <h3 className="rv-section-title">Что изменилось с прогона №{prevNumber}</h3>
        <span className="rv-section-sub">Версия {prevVersion} → текущая, сравнение по проверкам</span>
      </header>
      <div className="rv-diff__cols">
        <DiffCol title="Исправлено" tone="fixed" items={diff.fixed} icon={<IconCheckCircle size={18} />} empty="Ничего не исправлено" />
        <DiffCol title="Новые" tone="added" items={diff.added} icon={<IconXCircle size={18} />} onOpen={onOpen} empty="Новых находок нет" />
        <DiffCol title="Остались" tone="remained" items={diff.remained} icon={<IconAlert size={18} />} onOpen={onOpen} empty="Не осталось" />
      </div>
    </section>
  );
}
