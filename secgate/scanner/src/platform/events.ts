// Лента событий (для людей) и журнал аудита (для безопасности).
import { q } from './db';

export type Actor =
  | 'operator'
  | 'orchestrator'
  | 'planner'
  | 'skeptic'
  | 'worker'
  | 'verifier'
  | 'scope-proxy'
  | 'rules'
  | 'system';

// Главный агент получает в свой транскрипт итоги событий (не шаги исполнителей) — так он видит картину целиком,
// не читая чужие истории.
type RootSink = (actor: string, kind: string, text: string) => Promise<unknown>;
const sinks = new Map<string, RootSink>();
export const attachRoot = (scanId: string, sink: RootSink) => sinks.set(scanId, sink);
export const detachRoot = (scanId: string) => sinks.delete(scanId);

export async function say(scanId: string, actor: Actor | string, kind: string, text: string, data?: unknown) {
  await q('INSERT INTO timeline (scan_id, actor, kind, text, data) VALUES ($1, $2, $3, $4, $5)', [
    scanId,
    actor,
    kind,
    text,
    data === undefined ? null : JSON.stringify(data)
  ]);
  const sink = sinks.get(scanId);
  if (sink && kind !== 'step' && kind !== 'thinking') await sink(actor, kind, text).catch(() => {});
}

export async function audit(
  scanId: string | null,
  actor: string,
  action: string,
  target: string,
  detail?: unknown,
  ok = true
) {
  await q('INSERT INTO audit (scan_id, actor, action, target, detail, ok) VALUES ($1, $2, $3, $4, $5, $6)', [
    scanId,
    actor,
    action,
    target.slice(0, 500),
    detail === undefined ? null : JSON.stringify(detail),
    ok
  ]);
}
