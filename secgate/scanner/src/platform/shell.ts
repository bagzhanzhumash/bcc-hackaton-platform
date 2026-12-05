// Инструмент shell для агентов — песочница-интерпретатор, а не настоящая оболочка ОС.
// Нет процессов, нет сети, нет файловой системы за пределами пакета (только чтение).
// Набор команд — то, что реально нужно пентестеру: читать код, декодировать, собрать JWT, закодировать URL.
import { createHash, createHmac } from 'node:crypto';
import { numbered, type Workspace } from '../workspace';

const MAX_OUT = 8000;
const clip = (s: string) => (s.length > MAX_OUT ? s.slice(0, MAX_OUT) + '\n… (обрезано)' : s);

export const SHELL_HELP = `Команды песочницы (без сети и без доступа к ОС):
  ls [префикс]                       файлы пакета
  cat <файл> [с] [по]                файл с номерами строк
  grep <регэксп> [префикс]           поиск по пакету
  jwt-decode <токен>                 разобрать JWT
  jwt-sign '<json-payload>' <секрет> подписать JWT (HS256)
  b64 <текст> | b64d <текст>         base64 туда/обратно
  urlenc <текст>                     URL-кодирование
  sha256 <текст>                     хеш
  echo <текст>`;

function tokenize(cmd: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  let has = false;
  for (const ch of cmd.trim()) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur || has) out.push(cur);
      cur = '';
      has = false;
      continue;
    }
    cur += ch;
  }
  if (cur || has) out.push(cur);
  return out;
}

const b64url = (b: Buffer) => b.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export function jwtSign(payload: Record<string, unknown>, secret: string): string {
  const header = b64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(Buffer.from(JSON.stringify({ iat: now, exp: now + 3600, ...payload })));
  const sig = b64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function runShell(cmdline: string, ws: Workspace): string {
  if (/[|;&`$<>]/.test(cmdline.replace(/'[^']*'|"[^"]*"/g, ''))) {
    return 'Отклонено: конвейеры, перенаправления и подстановки в песочнице не поддерживаются. Одна команда за вызов.';
  }
  const [cmd, ...a] = tokenize(cmdline);
  try {
    switch (cmd) {
      case undefined:
      case 'help':
        return SHELL_HELP;
      case 'ls': {
        const p = ws.normalize(a[0] || '');
        return clip(ws.files().filter((f) => f.startsWith(p)).join('\n') || 'нет файлов');
      }
      case 'cat': {
        const f = ws.normalize(a[0] || '');
        if (!ws.has(f)) return `нет такого файла: ${f}`;
        const all = ws.lines(f);
        const from = Math.max(1, Number(a[1]) || 1);
        const to = Math.min(all.length, Number(a[2]) || from + 199);
        return clip(numbered(all, from, to));
      }
      case 'grep': {
        let re: RegExp;
        try {
          re = new RegExp(a[0] || '', 'i');
        } catch {
          return 'плохое регулярное выражение';
        }
        const p = ws.normalize(a[1] || '');
        const hits: string[] = [];
        for (const f of ws.files()) {
          if (!f.startsWith(p)) continue;
          ws.lines(f).forEach((l, i) => {
            if (hits.length < 60 && re.test(l)) hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 200)}`);
          });
        }
        return clip(hits.join('\n') || 'совпадений нет');
      }
      case 'jwt-decode': {
        const parts = String(a[0] || '').split('.');
        if (parts.length < 2) return 'это не JWT';
        const dec = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        return `header: ${dec(parts[0])}\npayload: ${dec(parts[1])}`;
      }
      case 'jwt-sign': {
        const payload = JSON.parse(a[0] || '{}') as Record<string, unknown>;
        if (!a[1]) return 'нужен секрет: jwt-sign \'{"uid":1}\' <секрет>';
        return jwtSign(payload, a[1]);
      }
      case 'b64':
        return Buffer.from(a.join(' '), 'utf8').toString('base64');
      case 'b64d':
        return Buffer.from(a.join(' '), 'base64').toString('utf8');
      case 'urlenc':
        return encodeURIComponent(a.join(' '));
      case 'sha256':
        return createHash('sha256').update(a.join(' ')).digest('hex');
      case 'echo':
        return a.join(' ');
      default:
        return `нет такой команды: ${cmd}\n\n${SHELL_HELP}`;
    }
  } catch (e) {
    return 'ошибка: ' + (e instanceof Error ? e.message : String(e));
  }
}
