// DeepSeek — рабочая сила. OpenAI-совместимый Chat Completions.
// В режиме размышлений с tools reasoning_content предыдущих ответов обязан вернуться в историю,
// иначе API отвечает 400 — поэтому сообщение ассистента кладём в историю целиком.
import { config } from '../env';
import type { Usage } from '../types';

export interface DsToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface DsMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: DsToolCall[];
  tool_call_id?: string;
  reasoning_content?: string | null;
}

export interface DsTool {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export class LlmError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function deepseekChat(
  messages: DsMessage[],
  usage: Usage,
  opts: { tools?: DsTool[]; json?: boolean; maxTokens?: number } = {}
): Promise<DsMessage> {
  if (!config.hasDeepseek()) throw new LlmError('нет DEEPSEEK_API_KEY');

  const body: Record<string, unknown> = {
    model: config.deepseekModel(),
    messages,
    max_tokens: opts.maxTokens ?? 8000
  };
  if (opts.tools && opts.tools.length) {
    body.tools = opts.tools;
    body.tool_choice = 'auto';
  }
  if (opts.json) body.response_format = { type: 'json_object' };

  let lastErr = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(config.deepseekBase() + '/chat/completions', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + config.deepseekKey(),
          'content-type': 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(240_000)
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = `DeepSeek ${res.status}`;
        await sleep(1500 * attempt);
        continue;
      }
      if (!res.ok) {
        const text = await res.text();
        throw new LlmError(`DeepSeek ${res.status}: ${text.slice(0, 300)}`);
      }
      const data = (await res.json()) as {
        choices: { message: DsMessage }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number };
      };
      usage.llm_calls++;
      usage.deepseek_input += data.usage?.prompt_tokens ?? 0;
      usage.deepseek_output += data.usage?.completion_tokens ?? 0;
      usage.deepseek_cache = (usage.deepseek_cache || 0) + (data.usage?.prompt_cache_hit_tokens ?? 0);
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new LlmError('DeepSeek: пустой ответ');
      return msg;
    } catch (e) {
      if (e instanceof LlmError) throw e;
      lastErr = e instanceof Error ? e.message : String(e);
      await sleep(1500 * attempt);
    }
  }
  throw new LlmError(`DeepSeek недоступен: ${lastErr}`);
}

/** JSON-ответ от DeepSeek (режим json_object) */
export async function deepseekJson<T>(system: string, user: string, schema: object, usage: Usage): Promise<T> {
  const msg = await deepseekChat(
    [
      {
        role: 'system',
        content: system + '\n\nОтвечай только валидным JSON по этой JSON-схеме, без пояснений:\n' + JSON.stringify(schema)
      },
      { role: 'user', content: user }
    ],
    usage,
    { json: true, maxTokens: 16000 }
  );
  const raw = String(msg.content || '').trim();
  const candidates = [raw, raw.replace(/^```(?:json)?\s*|\s*```$/g, ''), raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)];
  for (const c of candidates) {
    try {
      if (c) return JSON.parse(c) as T;
    } catch {
      /* следующий вариант */
    }
  }
  throw new LlmError(raw ? `DeepSeek вернул невалидный JSON (${raw.length} символов${raw.length > 15000 ? ', похоже, обрезан' : ''})` : 'DeepSeek вернул пустой ответ');
}
