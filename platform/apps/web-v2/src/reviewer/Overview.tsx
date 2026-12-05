import { useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, CircleCheckBig, CirclePlus, Globe, KeyRound, Package, Repeat2, ShieldCheck, ShieldQuestion, Smartphone } from 'lucide-react';
import { PERMISSION_LABEL, type Finding, type Submission } from '@preflight/shared';
import { PLATFORM_LABEL, SeverityBadge, Tag, cn, formatDate, plural } from '../components';
import type { RunDiff } from './helpers';
import { SevDot } from './ui';

// ───────────── Паспорт заявки ─────────────

function Cell({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 bg-surface px-5 py-4', className)}>
      <dt className="mb-1.5 text-sm font-medium text-ink-3">{label}</dt>
      <dd className="min-w-0 text-base text-ink">{children}</dd>
    </div>
  );
}

/** Паспорт заявки. collapsible — свёрнут в строку с ключевыми фактами (когда главное на экране — вердикт и находки). */
export function Passport({ submission: s, collapsible }: { submission: Submission; collapsible?: boolean }) {
  const [open, setOpen] = useState(!collapsible);
  const current = s.versions[s.versions.length - 1];
  const scenarios = s.scenarios.split('\n').map((x) => x.trim()).filter(Boolean);
  const host = s.sourceType === 'h5' ? s.h5Url?.replace(/^https?:\/\//, '') : s.mpaasAppId;
  const facts = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {s.sourceType === 'h5' ? <Globe size={14} className="shrink-0 text-ink-3" /> : <Package size={14} className="shrink-0 text-ink-3" />}
        <span className="truncate font-medium text-ink">{host}</span>
        {s.sourceType === 'h5' && (s.ownership?.verified
          ? <ShieldCheck size={14} className="shrink-0 text-ok" aria-label="Владение подтверждено" />
          : <ShieldQuestion size={14} className="shrink-0 text-high" aria-label="Владение не подтверждено" />)}
      </span>
      <span>{s.platforms.map((p) => PLATFORM_LABEL[p]).join(' и ')}</span>
      <span>{s.permissions.length} {plural(s.permissions.length, ['разрешение', 'разрешения', 'разрешений'])}</span>
      <span>{scenarios.length} {plural(scenarios.length, ['сценарий', 'сценария', 'сценариев'])}</span>
    </span>
  );
  return (
    <section className="panel overflow-hidden" data-pw="passport" aria-label="Паспорт заявки">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn('flex w-full items-center gap-x-4 px-5 py-3 text-left transition-colors hover:bg-sunken', open && 'border-b border-line')}
        >
          <h2 className="shrink-0 text-lg font-semibold">Паспорт заявки</h2>
          <span className="min-w-0 flex-1">{!open ? facts : <span className="text-sm text-ink-3">Что подал партнёр: источник, окружение, доступы и сценарии</span>}</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-cobalt">
            {open ? 'Свернуть' : 'Показать'}
            <ChevronDown size={16} className={cn('transition-transform duration-200', open && 'rotate-180')} />
          </span>
        </button>
      ) : (
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
          <h2 className="text-lg font-semibold">Паспорт заявки</h2>
          <span className="text-sm text-ink-3">Что подал партнёр: источник, окружение, доступы и сценарии</span>
        </header>
      )}
      {open && <dl className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 xl:grid-cols-3">
        <Cell label={s.sourceType === 'h5' ? 'Источник · H5' : 'Источник · mPaaS'} className="xl:col-span-1">
          {s.sourceType === 'h5' ? (
            <div className="flex flex-col gap-1.5">
              <a className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-cobalt hover:underline hover:underline-offset-4" href={s.h5Url} target="_blank" rel="noopener noreferrer">
                <Globe size={15} className="shrink-0" />
                <span className="truncate">{s.h5Url?.replace(/^https?:\/\//, '')}</span>
              </a>
              {s.ownership?.verified ? (
                <span className="inline-flex items-start gap-1.5 text-sm text-ok-ink">
                  <ShieldCheck size={15} className="mt-px shrink-0" />
                  Владение подтверждено {formatDate(s.ownership.verifiedAt, { time: false })} · {s.ownership.method === 'dns' ? 'DNS-запись' : 'файл на домене'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-high-ink">
                  <ShieldQuestion size={15} /> Владение доменом не подтверждено
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold"><Package size={15} className="text-ink-3" />{s.mpaasAppId}</span>
              <span className="text-sm text-ink-3">
                Пакет {s.packageSizeMb !== undefined ? `${s.packageSizeMb.toLocaleString('ru-RU')} МБ` : '—'} · забран из консоли mPaaS
              </span>
            </div>
          )}
        </Cell>
        <Cell label="Профили">
          <span className="flex flex-wrap gap-1.5">
            {s.platforms.map((p) => (
              <Tag key={p} size="sm" icon={<Smartphone size={13} />}>
                {PLATFORM_LABEL[p]} <span className="tabular font-normal text-ink-3">{p === 'ios' ? '390×844' : '360×800'}</span>
              </Tag>
            ))}
          </span>
        </Cell>
        <Cell label="Разрешения (мосты)">
          <span className="flex flex-wrap gap-1.5">
            {s.permissions.length ? s.permissions.map((p) => <Tag key={p} tone="cobalt" size="sm">{PERMISSION_LABEL[p]}</Tag>) : <span className="text-ink-3">Не запрошены</span>}
          </span>
        </Cell>
        <Cell label="Тестовые клиенты">
          <ul className="flex flex-col gap-1">
            {s.testClients.map((c) => (
              <li key={c.label} className="flex items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-xs bg-board text-2xs font-bold text-board-ink">{c.label}</span>
                <span className="truncate font-mono text-sm">{c.login}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-ink-3">
            <KeyRound size={13} /> Пароли хранятся в сейфе и не показываются
          </p>
        </Cell>
        <Cell label={`Что изменено в версии ${current?.version ?? ''}`} className="sm:col-span-1 xl:col-span-2">
          <p className="max-w-[72ch] text-base leading-6">{current?.changelog || '—'}</p>
          <p className="mt-1 text-xs text-ink-3">Подана {formatDate(current?.submittedAt)} · {s.partnerContact}</p>
        </Cell>
        <Cell label={`Сценарии партнёра · ${scenarios.length}`} className="sm:col-span-2 xl:col-span-3">
          <ol className={cn('grid gap-x-8 gap-y-1.5', scenarios.length > 3 && 'md:grid-cols-2')}>
            {scenarios.map((x, i) => (
              <li key={i} className="flex gap-2.5 text-base leading-6">
                <span className="tabular mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-xs bg-ink/[0.07] text-2xs font-bold text-ink-2">{i + 1}</span>
                <span className="min-w-0">{x}</span>
              </li>
            ))}
          </ol>
        </Cell>
      </dl>}
    </section>
  );
}

// ───────────── Легенда правил ─────────────

/** Правила решения — тонкая полоса сразу под табло вердикта. */
export function RulesLegend() {
  return (
    <section aria-label="Правила решения" data-pw="rules-legend" className="grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-3">
      <div className="flex flex-col items-start gap-1.5 bg-surface px-4 py-3">
        <SeverityBadge severity="critical" size="xs" />
        <span className="text-sm text-ink-2"><b className="font-semibold text-ink">Нельзя пропускать:</b> публикация заблокирована</span>
      </div>
      <div className="flex flex-col items-start gap-1.5 bg-surface px-4 py-3">
        <SeverityBadge severity="high" size="xs" />
        <span className="text-sm text-ink-2"><b className="font-semibold text-ink">Только с принятием риска</b>, обоснованием и сроком</span>
      </div>
      <div className="flex flex-col items-start gap-1.5 bg-surface px-4 py-3">
        <span className="flex shrink-0 gap-1"><SeverityBadge severity="medium" size="xs" /><SeverityBadge severity="low" size="xs" /></span>
        <span className="text-sm text-ink-2"><b className="font-semibold text-ink">Можно опубликовать</b>, партнёр исправит позже</span>
      </div>
    </section>
  );
}

// ───────────── Сравнение с прошлым прогоном ─────────────

const DIFF_TONE = {
  fixed: { head: 'text-ok-ink', icon: <CircleCheckBig size={17} className="text-ok" />, count: 'bg-ok-soft text-ok-ink' },
  added: { head: 'text-critical-ink', icon: <CirclePlus size={17} className="text-critical" />, count: 'bg-critical-soft text-critical-ink' },
  remained: { head: 'text-medium-ink', icon: <Repeat2 size={17} className="text-medium-ink" />, count: 'bg-medium-soft text-medium-ink' },
} as const;

function DiffCol({ title, tone, items, onOpen, empty }: {
  title: string;
  tone: keyof typeof DIFF_TONE;
  items: Finding[];
  onOpen?: (f: Finding) => void;
  empty: string;
}) {
  const t = DIFF_TONE[tone];
  return (
    <div className="min-w-0 bg-surface px-4 py-3.5">
      <div className={cn('mb-2 flex items-center gap-2 text-base font-semibold', t.head)}>
        {t.icon}
        <span>{title}</span>
        <span className={cn('tabular ml-auto rounded-xs px-1.5 py-0.5 text-xs font-bold', t.count)}>{items.length}</span>
      </div>
      {items.length ? (
        <ul className="flex flex-col">
          {items.slice(0, 5).map((f) => {
            const inner = (
              <>
                <SevDot severity={f.severity} className="mt-[7px]" />
                <span className={cn('min-w-0 flex-1 truncate', tone === 'fixed' && 'text-ink-3 line-through decoration-ink-3/50')} title={f.title}>{f.title}</span>
                {onOpen && <ArrowRight size={14} className="mt-[3px] shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />}
              </>
            );
            return (
              <li key={f.id}>
                {onOpen ? (
                  <button type="button" onClick={() => onOpen(f)} className="group -mx-1.5 flex w-[calc(100%+12px)] items-start gap-2 rounded px-1.5 py-1 text-left text-sm text-ink hover:bg-sunken">
                    {inner}
                  </button>
                ) : (
                  <span className="flex items-start gap-2 py-1 text-sm">{inner}</span>
                )}
              </li>
            );
          })}
          {items.length > 5 && <li className="pt-1 text-sm text-ink-3">и ещё {items.length - 5}</li>}
        </ul>
      ) : (
        <p className="text-sm text-ink-3">{empty}</p>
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
    <section className="panel overflow-hidden" data-pw="run-diff">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3">
        <h2 className="text-lg font-semibold">Что изменилось с прогона №{prevNumber}</h2>
        <span className="text-sm text-ink-3">Версия {prevVersion} → текущая, сравнение по проверкам</span>
      </header>
      <div className="grid gap-px bg-line md:grid-cols-3">
        <DiffCol title="Исправлено" tone="fixed" items={diff.fixed} empty="Ничего не исправлено" />
        <DiffCol title="Новые" tone="added" items={diff.added} onOpen={onOpen} empty="Новых находок нет" />
        <DiffCol title="Остались" tone="remained" items={diff.remained} onOpen={onOpen} empty="Не осталось" />
      </div>
    </section>
  );
}
