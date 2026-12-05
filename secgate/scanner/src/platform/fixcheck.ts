// «Исправил → перепроверили». Новая версия того же мини-аппа сравнивается с прошлой проверкой:
// 1) до охоты агентов старые PoC прогоняются против новой версии — это и есть проверка исправления;
// 2) после отчёта каждая прошлая находка получает статус: исправлено / не исправлено / не перепроверено,
//    а находки, которых раньше не было, — «новая».
import { one, q } from './db';
import { normEndpoint } from './sessions';
import { runPoc, type Poc } from './poc';
import type { ToolEnv } from './tools';

export interface PrevScan {
  id: string;
  version: string;
  decision: string | null;
  finished_at: string;
  code_hash: string | null;
}

export interface PrevFinding {
  id: string;
  title: string;
  severity: string;
  status: string;
  source: string;
  rule_id: string | null;
  category: string;
  file: string;
  line: number;
  poc: Poc | null;
  cls: string | null;
  endpoint: string | null;
}

export interface Replay {
  passed: boolean;
  failed: string[];
  error?: string;
}

export type FixStatus = 'fixed' | 'open' | 'not_rechecked';

export interface FixItem {
  prev_id: string;
  title: string;
  severity: string;
  kind: 'live' | 'code' | 'dependency' | 'crash';
  status: FixStatus;
  /** как установлено: повтор старого PoC, повторная находка, отсутствие в новом коде */
  how: string;
  now_id: string | null;
  replay?: Replay;
}

export interface FixCheck {
  prev_scan: string;
  prev_version: string;
  prev_decision: string | null;
  summary: { fixed: number; open: number; not_rechecked: number; new: number };
  items: FixItem[];
  new: { id: string; title: string; severity: string }[];
}

export interface NewRow {
  id: string;
  title: string;
  severity: string;
  status: string;
  source: string;
  rule_id: string | null;
  category: string;
  file: string;
  line: number;
  cls: string | null;
  endpoint: string | null;
}

export async function prevScanFor(appId: string, scanId: string): Promise<PrevScan | null> {
  return (
    (await one<PrevScan>(
      `SELECT id, version, decision, finished_at, code_hash FROM scans
        WHERE app_id = $1 AND id <> $2 AND finished_at IS NOT NULL AND status <> 'failed' AND stats IS NOT NULL
        ORDER BY created_at DESC LIMIT 1`,
      [appId, scanId]
    )) || null
  );
}

export async function prevFindings(prevId: string): Promise<PrevFinding[]> {
  const rows = await q<PrevFinding & { id: string }>(
    `SELECT f.id, f.title, f.severity, f.status, f.source, f.rule_id, f.category, f.file, f.line, f.poc, h.class AS cls, h.endpoint
       FROM findings f LEFT JOIN hypotheses h ON h.id = f.hypothesis_id
      WHERE f.scan_id = $1 ORDER BY f.id`,
    [prevId]
  );
  return rows.map((r) => ({ ...r, id: r.id.split('/').pop() || r.id }));
}

const kindOf = (f: { status: string; source: string }): FixItem['kind'] =>
  f.status === 'reproduced' ? 'live' : f.status === 'observed' ? 'crash' : f.source === 'sca' ? 'dependency' : 'code';

/** Разрушающие и роняющие стенд PoC повторно не гоняем */
export const replayable = (f: PrevFinding) => f.status === 'reproduced' && f.poc && Array.isArray(f.poc.steps) && f.cls !== 'crash';

export async function replayPrev(f: PrevFinding, env: ToolEnv, fixture: (n: string) => string): Promise<Replay> {
  try {
    const r = await runPoc(f.poc!, { env, fixture });
    return { passed: r.passed, failed: r.checks.filter((c) => !c.ok).map((c) => `${c.check.note || 'проверка'}: ${c.detail}`.slice(0, 200)), error: r.error };
  } catch (e) {
    return { passed: false, failed: [], error: e instanceof Error ? e.message : String(e) };
  }
}

const times = (t: string) => t.replace(/\s*\(\d+ раза?\)$/, '');

function same(p: PrevFinding, n: NewRow): boolean {
  const pk = kindOf(p);
  const nk = kindOf(n);
  // доказанное атакой: тот же класс атаки на том же эндпоинте
  if (p.cls && n.cls && p.endpoint && n.endpoint && p.cls === n.cls && normEndpoint(p.endpoint) === normEndpoint(n.endpoint)) return true;
  if (pk === 'crash' || nk === 'crash') return pk === nk && times(p.title) === times(n.title);
  if (pk === 'dependency' || nk === 'dependency') return pk === nk && p.rule_id === n.rule_id && p.file === n.file;
  if (pk === 'live' || nk === 'live') return false;
  if (p.rule_id && n.rule_id && p.rule_id === n.rule_id && p.file === n.file) return true;
  // находки кода (правила или ревью агентов — источник может смениться между версиями): тот же файл, та же категория, рядом по строкам
  return p.file === n.file && p.category === n.category && Math.abs(Number(p.line) - Number(n.line)) <= 15;
}

/**
 * unchanged — не изменилась клиентская / серверная часть пакета (хеши кода по сторонам). Тогда находка в этой части не может быть
 * «исправлена»: если её не нашли снова или PoC не повторился, это сбой проверки, а не исправление.
 */
export function buildFixCheck(
  prev: PrevScan,
  prevF: PrevFinding[],
  replays: Map<string, Replay>,
  rows: NewRow[],
  live: boolean,
  unchanged: { client: boolean; server: boolean } = { client: false, server: false }
): FixCheck {
  const used = new Set<string>();
  const items: FixItem[] = [];
  for (const p of prevF) {
    // сначала точное совпадение по названию (одно правило может дать несколько находок в одном файле), потом общее
    const match = rows.find((n) => !used.has(n.id) && same(p, n) && times(n.title) === times(p.title)) || rows.find((n) => !used.has(n.id) && same(p, n));
    if (match) used.add(match.id);
    const rp = replays.get(p.id);
    const kind = kindOf(p);
    // не менялась та часть пакета, где находка: мини-апп (client/) или сервер
    const sameCode = String(p.file || '').startsWith('client/') ? unchanged.client : unchanged.server;
    let status: FixStatus;
    let how: string;
    if (kind === 'live') {
      if (rp?.passed) {
        status = 'open';
        how = 'старый PoC против новой версии сработал';
      } else if (match && match.status === 'reproduced') {
        status = 'open';
        how = 'агенты снова доказали атакой';
      } else if (rp && sameCode) {
        // код не менялся, а PoC не повторился — это сбой повтора, а не исправление
        status = 'open';
        how = `код не изменился с прошлой версии; старый PoC не повторился (${(rp.error || rp.failed[0] || 'проверки не сошлись').slice(0, 80)}) — исправлением не считаем`;
      } else if (rp) {
        status = 'fixed';
        how = rp.error ? `старый PoC не прошёл (${rp.error.slice(0, 80)}), повторной находки нет` : 'старый PoC больше не срабатывает, повторной находки нет';
      } else if (match) {
        status = 'open';
        how = 'найдено снова в коде';
      } else {
        status = live ? 'fixed' : 'not_rechecked';
        how = live ? 'не найдено при новой проверке' : 'нет живой цели — атакой не перепроверить';
      }
    } else if (kind === 'crash') {
      status = match ? 'open' : live && !sameCode ? 'fixed' : 'not_rechecked';
      how = match ? 'сервер снова падает от того же запроса' : live && sameCode ? 'в этот раз не упал, но код не менялся — падение автоматически не повторяем' : live ?'в этот раз сервер от этого маршрута не падал (автоматически не воспроизводим)' : 'нет живой цели';
    } else if (!match && sameCode) {
      status = 'open';
      how = 'код пакета не изменился с прошлой версии — исправления нет';
    } else {
      status = match ? 'open' : 'fixed';
      how = match ? (kind === 'dependency' ? 'уязвимая версия всё ещё в манифесте' : 'то же место в новом коде') : kind === 'dependency' ? 'уязвимой версии больше нет' : 'в новом коде этого места больше нет';
    }
    items.push({ prev_id: p.id, title: p.title, severity: p.severity, kind, status, how, now_id: match ? match.id : null, replay: rp });
  }
  const fresh = rows.filter((n) => !used.has(n.id)).map((n) => ({ id: n.id, title: n.title, severity: n.severity }));
  const count = (s: FixStatus) => items.filter((i) => i.status === s).length;
  return {
    prev_scan: prev.id,
    prev_version: prev.version,
    prev_decision: prev.decision,
    summary: { fixed: count('fixed'), open: count('open'), not_rechecked: count('not_rechecked'), new: fresh.length },
    items,
    new: fresh
  };
}
