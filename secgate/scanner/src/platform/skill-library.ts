// Библиотека скиллов (формат agentskills: папка со SKILL.md и фронтматтером name/description).
// В промпт агента попадает только оглавление «имя — описание»; текст скилла агент подгружает сам (skill_load),
// и только когда он нужен. Так знания не съедают токены в каждом запросе.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { SCANNER_ROOT } from '../env';
import { one, q } from './db';

export const AGENT_ROLES = ['root', 'planner', 'skeptic', 'worker', 'reviewer'] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export interface Skill {
  name: string;
  title: string;
  description: string;
  body: string;
  tags: string[];
  classes: string[];
  agents: string[];
  enabled: boolean;
  source: string;
}

const LIB = join(SCANNER_ROOT, 'skills', 'library');
const NAME_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

const list = (v: string | undefined) =>
  String(v || '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);

/** SKILL.md → скилл. Фронтматтер — простые строки `ключ: значение`, списки через запятую. */
export function parseSkillMd(text: string, fallbackName = ''): Omit<Skill, 'enabled' | 'source'> {
  const m = text.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  const body = m ? m[2] : text;
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/);
      if (kv) meta[kv[1].toLowerCase()] = kv[2].trim();
    }
  }
  const name = (meta.name || fallbackName).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!NAME_RE.test(name)) throw new Error('у скилла нет корректного name (латиница, цифры, дефис)');
  const description = (meta.description || '').replace(/^['"]|['"]$/g, '');
  if (!description) throw new Error(`у скилла ${name} нет description — по нему агент решает, нужен ли скилл`);
  return {
    name,
    title: meta.title || name,
    description: description.slice(0, 500),
    body: body.trim().slice(0, 30_000),
    tags: list(meta.tags),
    classes: list(meta.classes).map((c) => c.toLowerCase()),
    agents: list(meta.agents).filter((a) => (AGENT_ROLES as readonly string[]).includes(a))
  };
}

/** Встроенные скиллы: библиотека + чеклисты, которые уже читают охотники по коду */
const CHECKLISTS: { file: string; name: string; title: string; description: string; agents: string[] }[] = [
  { file: 'business-logic.md', name: 'checklist-business-logic', title: 'Чеклист: бизнес-логика', description: 'Деньги, промокоды, бонусы, IDOR, пропуск шагов — то, что не найдёт grep.', agents: ['planner', 'reviewer', 'root'] },
  { file: 'miniapp-client.md', name: 'checklist-miniapp-client', title: 'Чеклист: клиент мини-аппа mPaaS', description: 'Секреты в пакете, my.* API, хранилище, оплата без подтверждения, домены вне заявки.', agents: ['planner', 'reviewer', 'root'] },
  { file: 'server.md', name: 'checklist-server', title: 'Чеклист: сервер партнёра', description: 'Аутентификация, инъекции, конфигурация и ошибки на стороне сервера.', agents: ['planner', 'reviewer', 'root'] }
];

export async function seedSkills() {
  const builtins: Omit<Skill, 'enabled' | 'source'>[] = [];
  if (existsSync(LIB)) {
    for (const dir of readdirSync(LIB)) {
      const f = join(LIB, dir, 'SKILL.md');
      if (existsSync(f)) builtins.push(parseSkillMd(readFileSync(f, 'utf8'), dir));
    }
  }
  for (const c of CHECKLISTS) {
    const f = join(SCANNER_ROOT, 'skills', c.file);
    if (existsSync(f)) builtins.push({ name: c.name, title: c.title, description: c.description, body: readFileSync(f, 'utf8'), tags: ['чеклист'], classes: [], agents: c.agents });
  }
  for (const s of builtins) {
    // текст встроенных обновляется из файлов; видимость и «включён» — выбор оператора, их не трогаем
    await q(
      `INSERT INTO skills (name, title, description, body, tags, classes, agents, source) VALUES ($1,$2,$3,$4,$5,$6,$7,'builtin')
       ON CONFLICT (name) DO UPDATE SET title = $2, description = $3, body = $4, tags = $5, classes = $6, updated_at = now()
       WHERE skills.source = 'builtin'`,
      [s.name, s.title, s.description, s.body, s.tags, s.classes, s.agents]
    );
  }
  return builtins.length;
}

export async function listSkills(): Promise<(Skill & { calls: number; last_call: string | null })[]> {
  return q(
    `SELECT s.name, s.title, s.description, s.tags, s.classes, s.agents, s.enabled, s.source, s.updated_at,
            count(c.id)::int AS calls, max(c.at) AS last_call
       FROM skills s LEFT JOIN skill_calls c ON c.skill = s.name
      GROUP BY s.name ORDER BY s.name`
  );
}

export async function getSkill(name: string) {
  const s = await one<Skill>('SELECT * FROM skills WHERE name = $1', [name]);
  if (!s) return null;
  const calls = await q('SELECT scan_id, session_id, role, at FROM skill_calls WHERE skill = $1 ORDER BY id DESC LIMIT 20', [name]);
  return { ...s, calls };
}

export async function upsertSkill(input: Record<string, unknown>, source: 'user' | 'upload' = 'user') {
  const name = String(input.name || '').trim();
  if (!NAME_RE.test(name)) throw new Error('имя скилла: латиница, цифры и дефис, 2–63 символа');
  const existing = await one<{ source: string }>('SELECT source FROM skills WHERE name = $1', [name]);
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : list(String(v || '')));
  const agents = arr(input.agents).filter((a) => (AGENT_ROLES as readonly string[]).includes(a));
  const description = String(input.description || '').trim();
  if (!description) throw new Error('нужно описание — по нему агент решает, загружать ли скилл');
  if (existing?.source === 'builtin') {
    // у встроенного меняются только видимость и «включён»: текст приходит из файлов
    await q('UPDATE skills SET agents = $2, enabled = $3, updated_at = now() WHERE name = $1', [name, agents, input.enabled !== false]);
    return name;
  }
  await q(
    `INSERT INTO skills (name, title, description, body, tags, classes, agents, enabled, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (name) DO UPDATE SET title = $2, description = $3, body = $4, tags = $5, classes = $6, agents = $7, enabled = $8, updated_at = now()`,
    [
      name,
      String(input.title || name).slice(0, 120),
      description.slice(0, 500),
      String(input.body || '').slice(0, 30_000),
      arr(input.tags),
      arr(input.classes).map((c) => c.toLowerCase()),
      agents,
      input.enabled !== false,
      existing?.source || source
    ]
  );
  return name;
}

export async function deleteSkill(name: string) {
  const s = await one<{ source: string }>('SELECT source FROM skills WHERE name = $1', [name]);
  if (!s) throw new Error('нет такого скилла');
  if (s.source === 'builtin') throw new Error('встроенный скилл нельзя удалить — его можно выключить');
  await q('DELETE FROM skills WHERE name = $1', [name]);
}

/** SKILL.md или zip со скиллами (папки со SKILL.md). Возвращает имена добавленных. */
export async function uploadSkills(filename: string, data: Buffer): Promise<string[]> {
  const out: string[] = [];
  if (/\.zip$/i.test(filename) || (data[0] === 0x50 && data[1] === 0x4b)) {
    if (data.length > 5 * 1024 * 1024) throw new Error('архив больше 5 МБ');
    const files = unzipSync(new Uint8Array(data), { filter: (f) => /(^|\/)SKILL\.md$/i.test(f.name) && f.originalSize < 200_000 });
    const names = Object.keys(files);
    if (!names.length) throw new Error('в архиве нет ни одного SKILL.md');
    if (names.length > 100) throw new Error('больше 100 скиллов в одном архиве');
    for (const n of names) {
      const dir = n.split('/').slice(-2, -1)[0] || '';
      const s = parseSkillMd(strFromU8(files[n]), dir);
      out.push(await upsertSkill({ ...s, agents: s.agents.length ? s.agents : ['worker', 'planner', 'root'] }, 'upload'));
    }
    return out;
  }
  if (data.length > 200_000) throw new Error('SKILL.md больше 200 КБ');
  const s = parseSkillMd(data.toString('utf8'), filename.replace(/\.md$/i, '').toLowerCase());
  out.push(await upsertSkill({ ...s, agents: s.agents.length ? s.agents : ['worker', 'planner', 'root'] }, 'upload'));
  return out;
}

// ---------- для агентов ----------
export async function visibleSkills(role: AgentRole): Promise<{ name: string; description: string; classes: string[] }[]> {
  return q('SELECT name, description, classes FROM skills WHERE enabled AND $1 = ANY(agents) ORDER BY name', [role]);
}

/** Оглавление для системного промпта: одна строка на скилл. Стабильно (сортировка по имени) — не ломает кеш префиксов. */
export async function skillIndex(role: AgentRole): Promise<string> {
  const v = await visibleSkills(role);
  if (!v.length) return '';
  return ['## Скиллы (подгружай текст через skill_load, только когда нужен)', ...v.map((s) => `- ${s.name} — ${s.description}`)].join('\n');
}

export async function skillsForClass(role: AgentRole, cls: string): Promise<string[]> {
  return (await visibleSkills(role)).filter((s) => s.classes.includes(cls)).map((s) => s.name);
}

export async function loadSkill(name: string, ctx: { scanId: string; sessionId: string; role: string }): Promise<string | null> {
  const s = await one<{ title: string; body: string; agents: string[]; enabled: boolean }>('SELECT title, body, agents, enabled FROM skills WHERE name = $1', [name]);
  if (!s || !s.enabled || !s.agents.includes(ctx.role)) return null;
  await q('INSERT INTO skill_calls (skill, scan_id, session_id, role) VALUES ($1,$2,$3,$4)', [name, ctx.scanId, ctx.sessionId, ctx.role]);
  return `# ${s.title}\n\n${s.body}`;
}

/** Для однопроходных агентов без инструментов (Планировщик): тексты видимых скиллов целиком, в пределах лимита */
export async function skillBodies(role: AgentRole, ctx: { scanId: string; sessionId: string }, limit = 8000): Promise<{ text: string; names: string[] }> {
  const rows = await q<{ name: string; title: string; body: string }>('SELECT name, title, body FROM skills WHERE enabled AND $1 = ANY(agents) ORDER BY name', [role]);
  let text = '';
  const names: string[] = [];
  for (const r of rows) {
    const block = `\n### ${r.title}\n${r.body}\n`;
    if (text.length + block.length > limit) continue;
    text += block;
    names.push(r.name);
    await q('INSERT INTO skill_calls (skill, scan_id, session_id, role) VALUES ($1,$2,$3,$4)', [r.name, ctx.scanId, ctx.sessionId, role]);
  }
  return { text, names };
}

export async function skillStats() {
  const total = await one<{ n: number; enabled: number }>('SELECT count(*)::int AS n, count(*) FILTER (WHERE enabled)::int AS enabled FROM skills');
  const calls = await one<{ n: number; used: number }>('SELECT count(*)::int AS n, count(DISTINCT skill)::int AS used FROM skill_calls');
  const ranking = await q('SELECT skill, count(*)::int AS calls FROM skill_calls GROUP BY skill ORDER BY calls DESC, skill LIMIT 10');
  const recent = await q('SELECT skill, role, scan_id, at FROM skill_calls ORDER BY id DESC LIMIT 10');
  const unused = await q<{ name: string }>('SELECT name FROM skills s WHERE NOT EXISTS (SELECT 1 FROM skill_calls c WHERE c.skill = s.name) ORDER BY name');
  return {
    total: total?.n || 0,
    enabled: total?.enabled || 0,
    calls: calls?.n || 0,
    used: calls?.used || 0,
    ranking,
    recent,
    unused: unused.map((u) => u.name)
  };
}
