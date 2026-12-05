// Подхватывает scanner/.env без сторонних пакетов. Уже заданные переменные не перезаписывает.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCANNER_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const envFile = join(SCANNER_ROOT, '.env');
if (existsSync(envFile)) {
  for (const raw of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value && process.env[key] === undefined) process.env[key] = value;
  }
}

export const config = {
  deepseekKey: () => process.env.DEEPSEEK_API_KEY || '',
  // одна модель на все роли: главный агент, планировщик, скептик, исполнители, ревьюеры
  deepseekModel: () => process.env.DEEPSEEK_MODEL || 'deepseek-flash',
  deepseekBase: () => (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, ''),
  claudeModel: () => process.env.CLAUDE_MODEL || 'claude-opus-5-5',
  // Claude включается только явно (SECGATE_BRAIN=claude); по умолчанию все роли — DeepSeek
  hasClaude: () => process.env.SECGATE_BRAIN === 'claude' && Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
  hasDeepseek: () => Boolean(process.env.DEEPSEEK_API_KEY),
  huntersParallel: () => Math.max(1, Number(process.env.HUNTERS_PARALLEL || 3)),
  hunterMaxSteps: () => Math.max(4, Number(process.env.HUNTER_MAX_STEPS || 24)),
  port: () => Number(process.env.SCANNER_PORT || 8790)
};
