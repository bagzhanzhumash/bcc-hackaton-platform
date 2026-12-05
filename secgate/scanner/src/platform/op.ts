// CLI оператора: то же, что в веб-интерфейсе, но из терминала.
//   npm run op -- list
//   npm run op -- new [стенд] [--llm]
//   npm run op -- watch <id>
//   npm run op -- board <id>
//   npm run op -- findings <id>
//   npm run op -- approve <id> "комментарий"
//   npm run op -- rework <id> "комментарий"
//   npm run op -- memory "запрос"
import http from 'node:http';
import { ports } from './config';

function api<T>(method: string, path: string, data?: unknown): Promise<{ status: number; body: T }> {
  return new Promise((resolve, reject) => {
    const payload = data === undefined ? null : Buffer.from(JSON.stringify(data));
    const r = http.request(
      {
        host: '127.0.0.1',
        port: ports.ui,
        method,
        path,
        agent: false,
        headers: payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 0, body: JSON.parse(raw) as T });
          } catch {
            reject(new Error(raw.slice(0, 200)));
          }
        });
      }
    );
    r.on('error', () => reject(new Error(`платформа не отвечает на 127.0.0.1:${ports.ui} — запустите npm start`)));
    if (payload) r.write(payload);
    r.end();
  });
}

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`
};

const WHO: Record<string, string> = {
  system: 'Система',
  orchestrator: 'Оркестратор',
  planner: 'Планировщик',
  skeptic: 'Скептик',
  worker: 'Исполнитель',
  verifier: 'Верификатор',
  'scope-proxy': 'Граница',
  rules: 'Правила',
  operator: 'Оператор'
};

const STATUS: Record<string, string> = {
  running: 'идёт',
  awaiting_decision: 'ждёт решения',
  approved: 'допущено',
  rework: 'на доработке',
  failed: 'ошибка'
};

type Row = Record<string, unknown>;

async function main() {
  const [cmd = 'list', ...args] = process.argv.slice(2);
  if (cmd === 'list') {
    const { body } = await api<Row[]>('GET', '/api/scans');
    if (!body.length) return console.log('Проверок пока нет. Начать: npm run op -- new');
    for (const s of body)
      console.log(`${c.bold(String(s.id))}  ${String(s.app_name).padEnd(22)} ${String(STATUS[String(s.status)] || s.status).padEnd(14)} риск ${String(s.risk_score ?? '—').padStart(3)}  ${c.dim(String(s.mode))}`);
    return;
  }
  if (cmd === 'new') {
    const testbed = args.find((a) => !a.startsWith('--')) || 'zerno-coffee';
    const { status, body } = await api<Row>('POST', '/api/scans', { testbed, use_llm: args.includes('--llm') });
    if (status !== 202) return console.log(c.red(String(body.error)));
    console.log(`Проверка ${c.bold(String(body.id))} запущена. Следить: npm run op -- watch ${body.id}`);
    return watch(String(body.id));
  }
  if (cmd === 'watch') return watch(args[0]);
  if (cmd === 'board') {
    const { body } = await api<{ hypotheses: Row[] }>('GET', `/api/scans/${args[0]}`);
    for (const h of body.hypotheses) console.log(`${c.bold(String(h.id))} ${String(h.status).padEnd(15)} ${h.title}  ${c.dim(String(h.endpoint))}`);
    return;
  }
  if (cmd === 'findings') {
    const { body } = await api<{ findings: Row[] }>('GET', `/api/scans/${args[0]}`);
    for (const f of body.findings) {
      const sev = String(f.severity);
      const col = sev === 'critical' || sev === 'high' ? c.red : sev === 'medium' ? c.yellow : c.dim;
      console.log(`${c.bold(String(f.id))} ${col(sev.padEnd(8))} ${f.status === 'reproduced' ? c.green('воспроизведено') : c.dim('по коду       ')} ${f.title}`);
    }
    return;
  }
  if (cmd === 'approve' || cmd === 'rework') {
    const { status, body } = await api<Row>('POST', `/api/scans/${args[0]}/decision`, { decision: cmd, note: args.slice(1).join(' ') });
    return console.log(status === 200 ? c.green('Решение записано в журнал аудита.') : c.red(String(body.error)));
  }
  if (cmd === 'memory') {
    const { body } = await api<Row[]>('GET', `/api/memory?q=${encodeURIComponent(args.join(' '))}`);
    for (const m of body) console.log(`${c.dim(String(m.similarity ?? ''))} ${m.text}`);
    return;
  }
  console.log('Команды: list | new [стенд] [--llm] | watch <id> | board <id> | findings <id> | approve <id> "…" | rework <id> "…" | memory "…"');
}

async function watch(id: string) {
  let after = 0;
  for (;;) {
    const { body } = await api<Row[]>('GET', `/api/scans/${id}/timeline?after=${after}`);
    for (const e of body) {
      after = Number(e.id);
      const t = new Date(String(e.at)).toLocaleTimeString('ru-RU');
      console.log(`${c.dim(t)} ${c.cyan((WHO[String(e.actor)] || String(e.actor)).padEnd(12))} ${e.text}`);
    }
    const { body: d } = await api<{ scan: Row }>('GET', `/api/scans/${id}`);
    if (d.scan && d.scan.status !== 'running') {
      console.log(c.bold(`\nСтатус: ${STATUS[String(d.scan.status)] || d.scan.status}. Риск ${d.scan.risk_score}/100.`));
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

main().catch((e) => {
  console.error(c.red(e instanceof Error ? e.message : String(e)));
  process.exit(1);
});
