// Оркестратор: Claude, если есть ключ; иначе DeepSeek (помечается в отчёте).
import { config } from '../env';
import type { Usage } from '../types';
import { claudeJson } from './claude';
import { deepseekJson } from './deepseek';

export function orchestratorName(): string {
  if (config.hasClaude()) return 'claude';
  if (config.hasDeepseek()) return 'deepseek';
  return 'none';
}

export async function orchestrate<T>(
  system: string,
  user: string,
  schema: Record<string, unknown>,
  usage: Usage,
  effort: 'low' | 'medium' | 'high' = 'high'
): Promise<T> {
  if (config.hasClaude()) return claudeJson<T>(system, user, schema, usage, effort);
  return deepseekJson<T>(system, user, schema, usage);
}
