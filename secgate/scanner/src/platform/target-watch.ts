// Сторож стенда. Цель перестала отвечать посреди проверки — значит, какой-то запрос её уронил.
// Что делаем: запоминаем запросы прямо перед падением (это и есть находка «отказ в обслуживании»),
// ставим агентов на паузу (их запросы ждут в scope-прокси, а не жгут шаги об мёртвый порт),
// ждём подъёма. Гипотезы, которые сорвало падение, — «не проверено», а не «не подтвердилось».
import { pauseScope, killScope, WATCHDOG, type TrafficRecord } from './scope-proxy';
import { httpViaProxy } from './tools';
import { waitTarget } from './lab';
import { Workspace } from '../workspace';

export interface CrashEvent {
  at: string;
  via: 'traffic' | 'process-exit';
  /** первый запрос, на который цель не ответила */
  first_fail: TrafficRecord | null;
  /** что вероятнее всего уронило: запрос, на котором оборвалось соединение, иначе последние ответившие */
  suspects: TrafficRecord[];
  /** последние запросы, на которые цель ещё ответила */
  prior: TrafficRecord[];
  recovered: boolean;
  down_ms: number;
}

/** соединение оборвалось посреди ответа — процесс умер, обрабатывая именно этот запрос */
const RESET = /hang up|ECONNRESET|reset|aborted|EPIPE/i;
/** со стороны партнёра часто nginx: приложение лежит, а шлюз отвечает 502/504 */
const GATEWAY = new Set([502, 504]);

export class TargetWatch {
  epoch = 0;
  down = false;
  dead: string | null = null;
  crashes: CrashEvent[] = [];
  private recent: TrafficRecord[] = [];
  private fails = 0;
  private firstFail: TrafficRecord | null = null;
  private gate: Promise<boolean> | null = null;

  constructor(
    private o: {
      scanId: string;
      baseUrl: string;
      remote: boolean;
      /** сколько ждать подъёма стенда */
      recoverMs: number;
      say: (kind: string, text: string, data?: unknown) => Promise<void>;
    }
  ) {}

  private bad(t: TrafficRecord): boolean {
    return Boolean(t.transport) || (this.o.remote && GATEWAY.has(t.status));
  }

  /** каждый запрос агентов к цели проходит сюда (коллбек scope-прокси) */
  onTraffic(t: TrafficRecord) {
    if (t.actor === 'цель' || t.actor === WATCHDOG || t.decision !== 'allow' || this.dead) return;
    if (this.bad(t)) {
      if (!this.fails) this.firstFail = t;
      this.fails++;
      // обрыв посреди ответа — процесс умер на этом запросе: под pm2/k8s он поднимется за секунду,
      // и второго отказа подряд можно не дождаться. Иначе — два отказа подряд, а не один медленный обработчик
      const reset = t.transport && RESET.test(t.error || '');
      if (!this.down && (reset || this.fails >= 2)) void this.trip('traffic');
      return;
    }
    this.fails = 0;
    this.firstFail = null;
    this.recent.push(t);
    if (this.recent.length > 12) this.recent.shift();
  }

  /** процесс песочницы завершился — это видно раньше, чем по трафику */
  onExit() {
    if (!this.down && !this.dead) void this.trip('process-exit');
  }

  /** дождаться, пока стенд снова отвечает; false — не поднимется, живая проверка закончилась */
  async ready(): Promise<boolean> {
    if (this.dead) return false;
    if (this.gate) return this.gate;
    return true;
  }

  private async trip(via: CrashEvent['via']) {
    this.down = true;
    this.epoch++;
    const since = Date.now();
    const first = this.firstFail;
    const reset = first && first.transport && RESET.test(first.error || '');
    const ev: CrashEvent = {
      at: new Date().toISOString(),
      via,
      first_fail: first,
      suspects: reset ? [first!] : this.recent.slice(-3),
      prior: this.recent.slice(-6),
      recovered: false,
      down_ms: 0
    };
    this.crashes.push(ev);
    let open!: (ok: boolean) => void;
    this.gate = new Promise<boolean>((r) => (open = r));
    pauseScope(this.o.scanId, this.gate);
    const who = ev.suspects[0];
    await this.o.say(
      'target-down',
      `${this.o.remote ? 'Dev-сервер партнёра' : 'Стенд'} перестал отвечать${who ? ` ${reset ? 'на запросе' : 'сразу после запроса'} ${who.method} ${pathOf(who.url)} (${who.actor})` : ''} — ${reset ? 'процесс умер, обрабатывая его' : 'похоже, запрос его уронил'}. Ставлю исполнителей на паузу и жду подъёма до ${Math.round(this.o.recoverMs / 1000)} с.`,
      { suspects: ev.suspects.map((s) => s.id), first_fail: first?.id }
    );
    const ok = await this.waitUp();
    ev.recovered = ok;
    ev.down_ms = Date.now() - since;
    this.fails = 0;
    this.firstFail = null;
    this.recent = [];
    this.gate = null;
    if (ok) {
      this.down = false;
      pauseScope(this.o.scanId, null);
      open(true);
      await this.o.say('target-up', `Стенд снова отвечает (лежал ${Math.round(ev.down_ms / 1000)} с) — снимаю паузу. Падение записано находкой «отказ в обслуживании».`);
    } else {
      this.dead = `не поднялся за ${Math.round(this.o.recoverMs / 1000)} с после падения`;
      killScope(this.o.scanId, this.dead);
      open(false);
      await this.o.say(
        'target-dead',
        `${this.o.remote ? 'Dev-сервер партнёра' : 'Стенд'} ${this.dead}. Живая проверка остановлена: оставшиеся гипотезы — «не проверено». Попросите партнёра поднять сервер и запустите проверку заново.`
      );
    }
  }

  private async waitUp(): Promise<boolean> {
    // песочницу поднимает супервизор (lab.ts) — просто ждём порт
    if (!this.o.remote) return waitTarget(this.o.recoverMs);
    const until = Date.now() + this.o.recoverMs;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 3000));
      const r = await httpViaProxy(
        { scanId: this.o.scanId, actor: WATCHDOG, ws: new Workspace([]), countTool: () => undefined, target: this.o.baseUrl },
        { method: 'GET', url: this.o.baseUrl }
      ).catch(() => null);
      if (r && r.decision === 'allow' && r.status > 0 && !GATEWAY.has(r.status)) return true;
    }
    return false;
  }
}

export function pathOf(url: string): string {
  let p: string;
  try {
    p = new URL(url).pathname;
  } catch {
    p = url;
  }
  try {
    return decodeURIComponent(p);
  } catch {
    return p;
  }
}
