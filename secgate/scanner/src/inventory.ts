// Этап 1. Паспорт мини-аппа — чистый код, без LLM.
import type { Endpoint, Inventory, Submission } from './types';
import type { Workspace } from './workspace';

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|sjs)$/;

export function buildInventory(ws: Workspace, submission: Submission): Inventory {
  const files = ws.files();
  const clientFiles = files.filter((f) => f.startsWith('client/'));
  const serverFiles = files.filter((f) => f.startsWith('server/'));

  let pageList: string[] = [];
  if (ws.has('client/app.json')) {
    try {
      const appJson = JSON.parse(ws.read('client/app.json')) as { pages?: string[] };
      pageList = Array.isArray(appJson.pages) ? appJson.pages : [];
    } catch {
      pageList = [];
    }
  }

  const domains = new Set<string>();
  const myApis = new Set<string>();
  const bridges = new Set<string>();
  for (const f of clientFiles) {
    if (!CODE.test(f) && !f.endsWith('.axml')) continue;
    const text = ws.read(f);
    for (const m of text.matchAll(/\bhttps?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi)) domains.add(m[1].toLowerCase());
    for (const m of text.matchAll(/\bmy\.([a-zA-Z]+)\s*\(/g)) myApis.add(m[1]);
    for (const m of text.matchAll(/\b([a-z]+Bridge)\b/g)) bridges.add(m[1]);
  }

  const declared = new Set(submission.declared_domains.map((d) => d.toLowerCase()));
  const undeclared = [...domains].filter((d) => !declared.has(d) && d !== 'localhost');

  // серверного кода нет (обычный случай: партнёр присылает только мини-апп) — эндпоинты берём из запросов клиента
  const serverEndpoints = findEndpoints(ws, serverFiles);
  const endpoints = serverEndpoints.length ? serverEndpoints : findClientCalls(ws, clientFiles);
  const lines = files.reduce((n, f) => n + ws.lines(f).length, 0);

  return {
    files: files.length,
    lines,
    pages: pageList.length,
    page_list: pageList,
    size_kb: Math.round(ws.bytes('client') / 1024),
    domains: [...domains].sort(),
    undeclared_domains: undeclared.sort(),
    my_apis: [...myApis].sort(),
    bridges: [...bridges].sort(),
    server_endpoints: endpoints.length,
    endpoints,
    endpoints_from: serverEndpoints.length ? 'server' : 'client'
  };
}

/** Запросы мини-аппа к API: строки вида '/api/…' и метод рядом (method: 'POST', request.post(…)) */
function findClientCalls(ws: Workspace, clientFiles: string[]): Endpoint[] {
  const out: Endpoint[] = [];
  const seen = new Set<string>();
  for (const f of clientFiles.filter((x) => CODE.test(x))) {
    const lines = ws.lines(f);
    lines.forEach((text, i) => {
      for (const m of text.matchAll(/['"`](\/(?:api|v\d+|rest|graphql|gw)\b[^'"`\s?#]*)/g)) {
        // хвост после литерала: '/api/orders/' + id → /api/orders/:id; '/api/x', 'POST' → метод вторым аргументом
        let after = text.slice((m.index ?? 0) + m[0].length + 1);
        let raw = m[1].replace(/\$\{[^}]+\}/g, ':id');
        if (raw.endsWith('/') && /^\s*\+/.test(after)) {
          raw += ':id';
          // '/api/orders/' + id + '/confirm' → /api/orders/:id/confirm
          const tail = after.match(/^\s*\+\s*[\w.$[\]()]+\s*\+\s*['"`]([^'"`\s?#]*)['"`]/);
          if (tail) {
            raw += tail[1].replace(/\$\{[^}]+\}/g, ':id');
            after = after.slice(tail[0].length);
          }
        }
        const path = raw.replace(/\/+$/, '') || '/';
        const near = lines.slice(Math.max(0, i - 3), i + 4).join(' ');
        const mm =
          after.match(/^(?:\s*\+\s*[\w.$[\]()]+)?\s*,\s*['"](GET|POST|PUT|PATCH|DELETE)['"]/i) ||
          after.match(/^\s*,\s*['"](GET|POST|PUT|PATCH|DELETE)['"]/i) ||
          near.match(/method\s*:\s*['"](GET|POST|PUT|PATCH|DELETE)['"]/i) || text.match(/\.(get|post|put|patch|delete)\s*\(/i) || near.match(/\b(post|put|patch|delete)\s*\(/i);
        const method = mm ? mm[1].toUpperCase() : 'GET';
        const key = method + ' ' + path;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ method, path, file: f, line: i + 1 });
      }
    });
  }
  return out.slice(0, 80);
}

/** Express-подобные маршруты: router.get('/x') + app.use('/prefix', ..., router) */
function findEndpoints(ws: Workspace, serverFiles: string[]): Endpoint[] {
  const codeFiles = serverFiles.filter((f) => CODE.test(f));
  const prefixByFile = new Map<string, string>();

  for (const f of codeFiles) {
    const text = ws.read(f);
    const varToFile = new Map<string, string>();
    for (const m of text.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      varToFile.set(m[1], m[2].replace(/^\.\//, '').replace(/\.js$/, ''));
    }
    for (const m of text.matchAll(/\bapp\.use\(\s*['"]([^'"]+)['"]\s*,([^)]*)\)/g)) {
      const args = m[2].split(',').map((s) => s.trim());
      const last = (args[args.length - 1] || '').replace(/\.router$/, '');
      const target = varToFile.get(last);
      if (!target) continue;
      const dir = f.slice(0, f.lastIndexOf('/') + 1);
      prefixByFile.set(dir + target + '.js', m[1]);
    }
  }

  const out: Endpoint[] = [];
  for (const f of codeFiles) {
    const lines = ws.lines(f);
    lines.forEach((text, i) => {
      const m = text.match(/\b(?:router|app)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/);
      if (!m) return;
      const prefix = prefixByFile.get(f) || '';
      const path = (prefix + (m[2] === '/' ? '' : m[2])) || '/';
      out.push({ method: m[1].toUpperCase(), path, file: f, line: i + 1 });
    });
  }
  return out;
}

/** Краткая сводка для промптов */
export function inventoryBrief(inv: Inventory, submission: Submission): string {
  return [
    `Мини-апп: ${submission.app_name || submission.app_id} (${submission.app_id}) версия ${submission.version}`,
    `Страницы (${inv.pages}): ${inv.page_list.join(', ') || '—'}`,
    `Заявленные домены: ${submission.declared_domains.join(', ') || '—'}`,
    `Домены в коде: ${inv.domains.join(', ') || '—'}`,
    `Не из заявки: ${inv.undeclared_domains.join(', ') || '—'}`,
    `Вызовы my.*: ${inv.my_apis.join(', ') || '—'}`,
    `Мосты платформы: ${inv.bridges.join(', ') || '—'}`,
    inv.endpoints_from === 'client'
      ? `Серверного кода в пакете нет. Эндпоинты из запросов мини-аппа (${inv.server_endpoints}):`
      : `Эндпоинты сервера (${inv.server_endpoints}):`,
    ...inv.endpoints.map((e) => `  ${e.method} ${e.path}  → ${e.file}:${e.line}`)
  ].join('\n');
}
