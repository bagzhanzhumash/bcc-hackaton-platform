// Этап 3. План: оркестратор делит проверку на задачи «поток × чеклист».
import { orchestrate } from '../llm/orchestrator';
import { CHECKLISTS, skill, type Checklist } from '../skills';
import type { Finding, Usage } from '../types';
import type { Workspace } from '../workspace';

export interface PlanTask {
  id: string;
  title: string;
  checklist: Checklist;
  files: string[];
  focus: string;
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tasks'],
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'checklist', 'files', 'focus'],
        properties: {
          title: { type: 'string' },
          checklist: { type: 'string', enum: [...CHECKLISTS] },
          files: { type: 'array', items: { type: 'string' } },
          focus: { type: 'string' }
        }
      }
    }
  }
};

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|sjs|axml|json)$/;

export async function makePlan(
  ws: Workspace,
  brief: string,
  ruleFindings: Finding[],
  usage: Usage
): Promise<{ tasks: PlanTask[]; fallback: boolean; error?: string }> {
  const files = ws.files().filter((f) => CODE.test(f));
  const user = [
    '## Паспорт',
    brief,
    '',
    '## Файлы',
    ...files.map((f) => `- ${f} (${ws.lines(f).length} строк)`),
    '',
    '## Находки правил',
    ...ruleFindings.map((r) => `- ${r.rule_id} ${r.file}:${r.line} — ${r.title}`)
  ].join('\n');

  try {
    const res = await orchestrate<{ tasks: Omit<PlanTask, 'id'>[] }>(skill('planner'), user, SCHEMA, usage, 'high');
    const tasks = (res.tasks || [])
      .map((t) => ({
        ...t,
        checklist: (CHECKLISTS as readonly string[]).includes(t.checklist) ? t.checklist : 'business-logic',
        files: (t.files || []).map((f) => ws.normalize(f)).filter((f) => ws.has(f))
      }))
      .filter((t) => t.files.length > 0)
      .slice(0, 8)
      .map((t, i) => ({ ...t, id: `T${i + 1}` })) as PlanTask[];
    if (tasks.length === 0) throw new Error('пустой план');
    return { tasks: coverRest(tasks, files), fallback: false };
  } catch (e) {
    return { tasks: defaultPlan(files), fallback: true, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Если план не покрыл какой-то код — отдельная задача на остаток */
function coverRest(tasks: PlanTask[], files: string[]): PlanTask[] {
  const covered = new Set(tasks.flatMap((t) => t.files));
  const rest = files.filter((f) => !covered.has(f) && /\.(ts|js|mjs|cjs|sjs)$/.test(f));
  if (rest.length === 0) return tasks;
  return [
    ...tasks,
    {
      id: `T${tasks.length + 1}`,
      title: 'Остальной код',
      checklist: rest.every((f) => f.startsWith('server/')) ? 'server' : 'miniapp-client',
      files: rest.slice(0, 10),
      focus: 'Файлы, не попавшие в другие задачи: проверить по чеклисту целиком.'
    }
  ];
}

function defaultPlan(files: string[]): PlanTask[] {
  const client = files.filter((f) => f.startsWith('client/') && /\.(ts|js)$/.test(f));
  const server = files.filter((f) => f.startsWith('server/') && /\.(ts|js|mjs|cjs)$/.test(f));
  const tasks: PlanTask[] = [];
  if (client.length) {
    tasks.push({ id: 'T1', title: 'Клиент: правила площадки', checklist: 'miniapp-client', files: client, focus: 'Все правила площадки.' });
  }
  if (server.length) {
    tasks.push({ id: `T${tasks.length + 1}`, title: 'Сервер: доступ и инъекции', checklist: 'server', files: server, focus: 'Авторизация, инъекции, конфигурация.' });
  }
  tasks.push({
    id: `T${tasks.length + 1}`,
    title: 'Бизнес-логика: деньги и доступ',
    checklist: 'business-logic',
    files: [...client, ...server].slice(0, 12),
    focus: 'Оплата, заказы, бонусы, промокоды, вход.'
  });
  return tasks;
}
