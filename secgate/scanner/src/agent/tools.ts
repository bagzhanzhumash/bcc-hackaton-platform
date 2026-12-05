// Инструменты рабочего агента. Только чтение файлов пакета — ни shell, ни сети, ни ключей.
// Это сознательное ограничение: проверяем чужой недоверенный код (урок истории ARTEX).
import type { DsTool } from '../llm/deepseek';
import { numbered, type Workspace } from '../workspace';
import { CATEGORIES, SEVERITIES, type Category, type Finding, type Severity } from '../types';
import { checkEvidence, cleanEvidence } from '../evidence';

export const TOOLS: DsTool[] = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'Список файлов пакета с числом строк. prefix — фильтр по началу пути, например "server/src".',
      parameters: {
        type: 'object',
        properties: { prefix: { type: 'string', description: 'Начало пути, необязательно' } },
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Прочитать файл с номерами строк. Не более 250 строк за вызов.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Путь как в list_files, например client/pages/cart/index.ts' },
          start_line: { type: 'integer', description: 'С какой строки, по умолчанию 1' },
          end_line: { type: 'integer', description: 'По какую строку включительно' }
        },
        required: ['path'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'grep',
      description: 'Поиск по всем файлам пакета регулярным выражением (без учёта регистра). Возвращает file:line: текст.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Регулярное выражение JavaScript' },
          prefix: { type: 'string', description: 'Искать только в путях с этим началом' }
        },
        required: ['pattern'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'report_finding',
      description:
        'Сообщить одну уязвимость. evidence — дословная строка (или 2–3 строки подряд) из файла без номеров строк: её сверят с файлом механически.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Короткое название, по-русски' },
          severity: { type: 'string', enum: SEVERITIES },
          category: { type: 'string', enum: CATEGORIES },
          file: { type: 'string' },
          line: { type: 'integer' },
          evidence: { type: 'string' },
          impact: { type: 'string', description: 'Что сделает атакующий и чем грозит клиенту банка' },
          fix: { type: 'string', description: 'Конкретное исправление' },
          related: {
            type: 'array',
            description: 'Связанные места: file и line',
            items: {
              type: 'object',
              properties: { file: { type: 'string' }, line: { type: 'integer' } },
              required: ['file', 'line'],
              additionalProperties: false
            }
          },
          confidence: { type: 'number', description: 'Уверенность 0..1' }
        },
        required: ['title', 'severity', 'category', 'file', 'line', 'evidence', 'impact', 'fix'],
        additionalProperties: false
      }
    }
  }
];

const MAX_OUT = 12_000;
const clip = (s: string) => (s.length > MAX_OUT ? s.slice(0, MAX_OUT) + '\n… (обрезано)' : s);

export interface ToolContext {
  ws: Workspace;
  taskId: string;
  accepted: Finding[];
  rejected: { title: string; reason: string }[];
  seq: { n: number };
}

export function runTool(name: string, rawArgs: string, ctx: ToolContext): { output: string; arg: string } {
  let args: Record<string, unknown>;
  try {
    args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    return { output: 'Ошибка: аргументы не являются JSON', arg: '' };
  }
  const { ws } = ctx;

  if (name === 'list_files') {
    const prefix = ws.normalize(String(args.prefix || ''));
    const list = ws.files().filter((f) => f.startsWith(prefix));
    return { output: clip(list.map((f) => `${f} (${ws.lines(f).length} строк)`).join('\n') || 'нет файлов'), arg: prefix || '/' };
  }

  if (name === 'read_file') {
    const path = ws.normalize(String(args.path || ''));
    if (!ws.has(path)) return { output: `Нет такого файла: ${path}. Используй list_files.`, arg: path };
    const all = ws.lines(path);
    const from = Math.max(1, Number(args.start_line) || 1);
    const to = Math.min(all.length, Number(args.end_line) || from + 249, from + 249);
    const tail = to < all.length ? `\n… дальше строки ${to + 1}–${all.length}` : '';
    return { output: clip(`${path}\n` + numbered(all, from, to) + tail), arg: `${path}:${from}-${to}` };
  }

  if (name === 'grep') {
    const pattern = String(args.pattern || '');
    const prefix = ws.normalize(String(args.prefix || ''));
    let re: RegExp;
    try {
      re = new RegExp(pattern, 'i');
    } catch {
      re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    const hits: string[] = [];
    for (const f of ws.files()) {
      if (!f.startsWith(prefix)) continue;
      ws.lines(f).forEach((l, i) => {
        if (hits.length < 80 && re.test(l)) hits.push(`${f}:${i + 1}: ${l.trim().slice(0, 200)}`);
      });
    }
    return { output: clip(hits.join('\n') || 'совпадений нет'), arg: pattern };
  }

  if (name === 'report_finding') {
    const file = ws.normalize(String(args.file || ''));
    const line = Number(args.line) || 1;
    const title = String(args.title || '').trim();
    const evidence = cleanEvidence(String(args.evidence || ''));
    const check = checkEvidence(ws, file, line, evidence);
    if (!check.ok) {
      ctx.rejected.push({ title, reason: check.reason || 'цитата не найдена' });
      return {
        output: `ОТКЛОНЕНО: ${check.reason}. Скопируй evidence дословно из read_file (без номеров строк) и сообщи заново.`,
        arg: title
      };
    }
    const severity = (SEVERITIES as string[]).includes(String(args.severity)) ? (args.severity as Severity) : 'medium';
    const category = (CATEGORIES as string[]).includes(String(args.category)) ? (args.category as Category) : 'business_logic';
    const related = Array.isArray(args.related)
      ? (args.related as { file?: unknown; line?: unknown }[])
          .map((r) => ({ file: ws.normalize(String(r.file || '')), line: Number(r.line) || 1 }))
          .filter((r) => ws.has(r.file))
      : [];
    const id = `${ctx.taskId}-${++ctx.seq.n}`;
    ctx.accepted.push({
      id,
      rule_id: 'LLM-' + category.toUpperCase().replace('_', '-'),
      title,
      severity,
      category,
      side: ws.side(file),
      file,
      line: check.line,
      evidence: evidence.slice(0, 400),
      impact: String(args.impact || ''),
      fix: String(args.fix || ''),
      related,
      confidence: Math.min(1, Math.max(0, Number(args.confidence) || 0.7)),
      confirmed_by: ['deepseek'],
      needs_attention: false,
      source: 'agent',
      verdict: 'unverified',
      task_id: ctx.taskId
    });
    return { output: `Принято: ${id} (${file}:${check.line})`, arg: title };
  }

  return { output: `Нет такого инструмента: ${name}`, arg: '' };
}
