// Claude — оркестратор: план работ и перепроверка находок. Структурированный JSON-ответ.
import Anthropic from '@anthropic-ai/sdk';
import { config } from '../env';
import type { Usage } from '../types';
import { LlmError } from './deepseek';

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!client) client = new Anthropic({ maxRetries: 3, timeout: 600_000 });
  return client;
}

/** ключ поменяли в настройках — следующий вызов создаст клиента заново */
export function resetClaudeClient() {
  client = null;
}

export async function claudeJson<T>(
  system: string,
  user: string,
  schema: Record<string, unknown>,
  usage: Usage,
  effort: 'low' | 'medium' | 'high' = 'high'
): Promise<T> {
  const response = await getClient().beta.messages.create({
    model: config.claudeModel(),
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort, format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: user }]
  });

  usage.llm_calls++;
  usage.claude_input += response.usage.input_tokens ?? 0;
  usage.claude_output += response.usage.output_tokens ?? 0;

  if (response.stop_reason === 'refusal') {
    throw new LlmError('Claude отказался обработать запрос' + (response.stop_details ? ` (${response.stop_details.category})` : ''));
  }
  if (response.stop_reason === 'max_tokens') throw new LlmError('Claude: ответ обрезан по max_tokens');

  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new LlmError('Claude вернул невалидный JSON');
  }
}
