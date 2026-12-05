// Подписи и вид для экранов Preflight. Цвета — только статусы тегов дизайн-системы.
import type { Counts, PfService, PfSubmission, Severity, Status, Verdict } from './types';

type TagStatus = 'neutral' | 'success' | 'error' | 'warning' | 'info';

export const STATUS: Record<Status, { text: string; tag: TagStatus }> = {
  draft: { text: 'Черновик', tag: 'neutral' },
  auto_check: { text: 'Автопроверка', tag: 'info' },
  in_review: { text: 'На ревью', tag: 'warning' },
  changes_requested: { text: 'На доработке', tag: 'error' },
  approved: { text: 'Одобрена', tag: 'success' },
  rejected: { text: 'Отклонена', tag: 'neutral' },
  published: { text: 'Опубликована', tag: 'success' },
};

export const SEVERITY: Record<Severity, { text: string; tag: TagStatus; variant: 'primary' | 'secondary' }> = {
  critical: { text: 'Критичная', tag: 'error', variant: 'primary' },
  high: { text: 'Высокая', tag: 'error', variant: 'secondary' },
  medium: { text: 'Средняя', tag: 'warning', variant: 'secondary' },
  low: { text: 'Низкая', tag: 'neutral', variant: 'secondary' },
};

export const VERDICT: Record<Verdict, { title: string; text: string; notice: 'error' | 'warning' | 'success' }> = {
  blocked: { title: 'Не готово к публикации', text: 'Есть критичные находки — одобрить нельзя, пока партнёр их не исправит.', notice: 'error' },
  ready_with_warnings: { title: 'Можно публиковать с замечаниями', text: 'Критичных находок нет. Высокие можно принять с обоснованием и сроком.', notice: 'warning' },
  ready: { title: 'Готово к публикации', text: 'Проверки не нашли проблем. Решение за проверяющим.', notice: 'success' },
};

const SEV_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

export function plural(n: number, forms: [string, string, string]): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2];
}

const MONTHS = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];
export function shortDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hh}:${mm}`;
}

/** Ненулевые счётчики в виде тегов: «3 критичные», «2 высокие». */
export function countTags(c: Counts | undefined) {
  if (!c) return [];
  const words: Record<Severity, [string, string, string]> = {
    critical: ['критичная', 'критичные', 'критичных'],
    high: ['высокая', 'высокие', 'высоких'],
    medium: ['средняя', 'средние', 'средних'],
    low: ['низкая', 'низкие', 'низких'],
  };
  return SEV_ORDER.filter((s) => c[s] > 0).map((s) => ({
    key: s,
    text: `${c[s]} ${plural(c[s], words[s])}`,
    tag: SEVERITY[s].tag,
    variant: SEVERITY[s].variant,
  }));
}

export interface QueueItem {
  id: string;
  appName: string;
  meta: string;
  status: { text: string; tag: TagStatus };
  counts: ReturnType<typeof countTags>;
}

export interface QueueGroup { key: string; title: string; items: QueueItem[] }

const GROUPS: { key: string; title: string; statuses: Status[] }[] = [
  { key: 'review', title: 'Ждут решения', statuses: ['in_review'] },
  { key: 'auto', title: 'Идёт автопроверка', statuses: ['auto_check'] },
  { key: 'changes', title: 'У партнёра на доработке', statuses: ['changes_requested'] },
  { key: 'done', title: 'Решение принято', statuses: ['approved', 'published', 'rejected'] },
];

export function queueGroups(list: PfSubmission[]): QueueGroup[] {
  return GROUPS.map((g) => ({
    key: g.key,
    title: g.title,
    items: list
      .filter((s) => g.statuses.indexOf(s.status) >= 0)
      .sort((a, b) => ((b.run && b.run.counts.critical) || 0) - ((a.run && a.run.counts.critical) || 0))
      .map((s) => ({
        id: s.id,
        appName: s.appName,
        meta: `${s.version}, ${s.source === 'h5' ? 'H5' : 'mPaaS'}`,
        status: STATUS[s.status],
        counts: countTags(s.run ? s.run.counts : undefined).slice(0, 2),
      })),
  })).filter((g) => g.items.length > 0);
}

export interface Step { key: string; title: string; note: string; state: 'done' | 'current' | 'todo' | 'warn' | 'error' }

function lastAt(s: PfSubmission, st: Status): string {
  for (let i = s.history.length - 1; i >= 0; i--) if (s.history[i].status === st) return shortDate(s.history[i].at);
  return '';
}

export function timeline(s: PfSubmission): Step[] {
  const st = s.status;
  const decided = st === 'approved' || st === 'published' || st === 'rejected' || st === 'changes_requested';
  const decision: Step =
    st === 'changes_requested' ? { key: 'd', title: 'Вернули на доработку', note: lastAt(s, 'changes_requested'), state: 'warn' }
    : st === 'rejected' ? { key: 'd', title: 'Отклонена', note: lastAt(s, 'rejected'), state: 'error' }
    : st === 'approved' || st === 'published' ? { key: 'd', title: 'Одобрена', note: lastAt(s, 'approved'), state: 'done' }
    : { key: 'd', title: 'Решение', note: '', state: 'todo' };
  return [
    { key: 's', title: 'Подана', note: lastAt(s, 'auto_check'), state: 'done' },
    { key: 'a', title: 'Автопроверка ИБ и QA', note: st === 'auto_check' ? 'идёт прогон' : s.run ? `прогон №${s.run.number}` : '', state: st === 'auto_check' ? 'current' : 'done' },
    { key: 'r', title: 'Ревью банка', note: st === 'in_review' ? 'ждёт решения' : '', state: st === 'in_review' ? 'current' : decided ? 'done' : 'todo' },
    decision,
    { key: 'p', title: 'Публикация', note: st === 'published' ? lastAt(s, 'published') : st === 'approved' ? 'партнёр публикует сам' : '', state: st === 'published' ? 'done' : st === 'approved' ? 'current' : 'todo' },
  ];
}

export function serviceView(svc: PfService, title: string, engine: string) {
  const c = svc.counts;
  const verdict = c.critical ? { text: 'Блокирует публикацию', tag: 'error' as TagStatus }
    : c.high ? { text: 'Нужно принять риск', tag: 'warning' as TagStatus }
    : c.medium || c.low ? { text: 'Есть замечания', tag: 'success' as TagStatus }
    : { text: 'Без замечаний', tag: 'success' as TagStatus };
  const counted = svc.total - svc.skipped;
  return {
    title,
    engine,
    verdict,
    score: `${svc.passed} из ${counted} ${plural(counted, ['проверки', 'проверок', 'проверок'])} пройдено`,
    progress: counted ? Math.round((svc.passed / counted) * 100) : 0,
    findings: svc.findings.slice(0, 3).map((f) => ({ ...f, sev: SEVERITY[f.severity] })),
    more: Math.max(0, svc.findings.length - 3),
  };
}
