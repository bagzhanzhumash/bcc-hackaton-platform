// Этап 4. Охотник: агентный цикл DeepSeek по одной задаче из плана.
import { config } from '../env';
import { deepseekChat, type DsMessage } from '../llm/deepseek';
import { skill } from '../skills';
import type { Finding, HunterTrace, Usage } from '../types';
import type { Workspace } from '../workspace';
import { runTool, TOOLS, type ToolContext } from './tools';
import type { PlanTask } from './planner';

export interface HunterResult {
  findings: Finding[];
  trace: HunterTrace;
}

export async function runHunter(
  task: PlanTask,
  ws: Workspace,
  brief: string,
  known: Finding[],
  usage: Usage,
  onStep?: (note: string) => void
): Promise<HunterResult> {
  const ctx: ToolContext = { ws, taskId: task.id, accepted: [], rejected: [], seq: { n: 0 } };
  const trace: HunterTrace = {
    task_id: task.id,
    title: task.title,
    checklist: task.checklist,
    files: task.files,
    steps: 0,
    tool_calls: [],
    reported: 0,
    evidence_rejected: 0
  };

  const knownHere = known.filter((k) => task.files.includes(k.file));
  const system = skill('hunter') + '\n\n---\n\n' + skill(task.checklist);
  const user = [
    `## Задача ${task.id}: ${task.title}`,
    `Чеклист: ${task.checklist}`,
    `Что проверить: ${task.focus}`,
    '',
    'Файлы задачи (начни с них, но ходи и в связанные):',
    ...task.files.map((f) => '- ' + f),
    '',
    '## Паспорт мини-аппа',
    brief,
    '',
    '## Уже найдено правилами в этих файлах (не повторяй без нового понимания)',
    knownHere.length ? knownHere.map((k) => `- ${k.rule_id} ${k.file}:${k.line} — ${k.title}`).join('\n') : '— ничего'
  ].join('\n');

  const messages: DsMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];

  const maxSteps = config.hunterMaxSteps();
  try {
    for (let step = 1; step <= maxSteps; step++) {
      trace.steps = step;
      const reply = await deepseekChat(messages, usage, { tools: TOOLS, maxTokens: 8000 });
      messages.push(reply);
      const calls = reply.tool_calls || [];
      if (calls.length === 0) break;

      for (const call of calls) {
        const { output, arg } = runTool(call.function.name, call.function.arguments, ctx);
        trace.tool_calls.push({ tool: call.function.name, arg: arg.slice(0, 120) });
        onStep?.(`${call.function.name} ${arg.slice(0, 60)}`);
        messages.push({ role: 'tool', tool_call_id: call.id, content: output });
      }

      if (step === maxSteps - 1) {
        messages.push({
          role: 'user',
          content: 'Остался один шаг. Сообщи через report_finding всё, что подтверждено, и ответь ГОТОВО.'
        });
      }
    }
  } catch (e) {
    trace.error = e instanceof Error ? e.message : String(e);
  }

  trace.reported = ctx.accepted.length;
  trace.evidence_rejected = ctx.rejected.length;
  return { findings: ctx.accepted, trace };
}
