// Настройки из интерфейса: ключи моделей и интеграция с mPaaS. Хранятся в scanner/.env (в git не попадает).
// Наружу ключи не отдаются никогда — только «задан / не задан» и маска из последних символов.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config, SCANNER_ROOT } from '../env';
import { getClient, resetClaudeClient } from '../llm/claude';

const ENV_FILE = join(SCANNER_ROOT, '.env');

/** Что можно менять из интерфейса */
export const EDITABLE = [
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_MODEL',
  'ANTHROPIC_API_KEY',
  'CLAUDE_MODEL',
  'MPAAS_CONSOLE_URL',
  'MPAAS_WORKSPACE',
  'MPAAS_CALLBACK_URL',
  'MPAAS_WEBHOOK_TOKEN'
] as const;
type Key = (typeof EDITABLE)[number];

const SECRET = new Set<Key>(['DEEPSEEK_API_KEY', 'ANTHROPIC_API_KEY', 'MPAAS_WEBHOOK_TOKEN']);

export function mask(v: string): string {
  if (!v) return '';
  return v.length <= 8 ? '••••' : `${v.slice(0, 3)}••••${v.slice(-4)}`;
}

function writeEnv(changes: Partial<Record<Key, string>>) {
  const lines = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8').split(/\r?\n/) : [];
  const done = new Set<string>();
  const out = lines.map((line) => {
    const m = line.match(/^\s*#?\s*([A-Z_]+)\s*=/);
    if (!m || !(m[1] in changes)) return line;
    // комментарий «# KEY=…» заменяем только если такой строки без # нет
    if (line.trim().startsWith('#') && lines.some((l) => new RegExp(`^\\s*${m[1]}\\s*=`).test(l))) return line;
    done.add(m[1]);
    return `${m[1]}=${changes[m[1] as Key]}`;
  });
  for (const [k, v] of Object.entries(changes)) if (!done.has(k)) out.push(`${k}=${v}`);
  writeFileSync(ENV_FILE, out.join('\n').replace(/\n*$/, '\n'), { encoding: 'utf8', mode: 0o600 });
}

export function updateSettings(input: Record<string, unknown>): Key[] {
  const changes: Partial<Record<Key, string>> = {};
  for (const k of EDITABLE) {
    if (!(k in input)) continue;
    const v = String(input[k] ?? '').trim();
    if (/[\r\n]/.test(v) || v.length > 500) throw new Error(`недопустимое значение ${k}`);
    if (k === 'MPAAS_CALLBACK_URL' && v && !/^https?:\/\//.test(v)) throw new Error('адрес колбэка должен начинаться с http(s)://');
    changes[k] = v;
  }
  writeEnv(changes);
  for (const [k, v] of Object.entries(changes)) {
    if (v) process.env[k] = v;
    else delete process.env[k];
  }
  if ('ANTHROPIC_API_KEY' in changes) resetClaudeClient();
  return Object.keys(changes) as Key[];
}

export function ensureWebhookToken(): string {
  let t = process.env.MPAAS_WEBHOOK_TOKEN || '';
  if (!t) {
    t = 'sgw_' + randomBytes(24).toString('hex');
    updateSettings({ MPAAS_WEBHOOK_TOKEN: t });
  }
  return t;
}

export function rotateWebhookToken(): string {
  const t = 'sgw_' + randomBytes(24).toString('hex');
  updateSettings({ MPAAS_WEBHOOK_TOKEN: t });
  return t;
}

export function publicSettings() {
  const v = (k: Key) => process.env[k] || '';
  return {
    deepseek: { set: config.hasDeepseek(), masked: mask(v('DEEPSEEK_API_KEY')), model: config.deepseekModel(), base: config.deepseekBase() },
    claude: { set: Boolean(v('ANTHROPIC_API_KEY')), masked: mask(v('ANTHROPIC_API_KEY')), model: config.claudeModel() },
    mpaas: {
      console_url: v('MPAAS_CONSOLE_URL'),
      workspace: v('MPAAS_WORKSPACE'),
      callback_url: v('MPAAS_CALLBACK_URL'),
      token_set: Boolean(v('MPAAS_WEBHOOK_TOKEN')),
      token_masked: mask(v('MPAAS_WEBHOOK_TOKEN'))
    },
    secrets: [...SECRET]
  };
}

export async function testProvider(p: string): Promise<{ ok: boolean; text: string }> {
  try {
    if (p === 'deepseek') {
      if (!config.hasDeepseek()) return { ok: false, text: 'No key set' };
      const res = await fetch(config.deepseekBase() + '/models', {
        headers: { authorization: 'Bearer ' + config.deepseekKey() },
        signal: AbortSignal.timeout(20_000)
      });
      if (res.status === 401) return { ok: false, text: 'DeepSeek rejected the key (401)' };
      if (!res.ok) return { ok: false, text: `DeepSeek answered ${res.status}` };
      const ids = ((await res.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) || [];
      const has = ids.includes(config.deepseekModel());
      return {
        ok: has,
        text: has
          ? `Connected. ${config.deepseekModel()} is available (key models: ${ids.join(', ')})`
          : `Key accepted, but ${config.deepseekModel()} is not available. Available: ${ids.join(', ')}`
      };
    }
    if (p === 'claude') {
      if (!process.env.ANTHROPIC_API_KEY) return { ok: false, text: 'No key set' };
      const m = await getClient().models.retrieve(config.claudeModel());
      return { ok: true, text: `Connected: ${m.display_name || m.id}` };
    }
    return { ok: false, text: 'unknown provider' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, text: /401|authentication|invalid x-api-key/i.test(msg) ? 'Key rejected' : 'Cannot reach the provider: ' + msg.slice(0, 200) };
  }
}
