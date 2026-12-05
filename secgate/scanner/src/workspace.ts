// Рабочее пространство проверки: исходники партнёра, смонтированные как client/… и server/….
// Инструменты агентов видят только файлы из этого списка — выйти за пределы каталога нельзя.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import type { Side } from './types';

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.axml', '.sjs', '.less', '.css', '.acss',
  '.html', '.md', '.yml', '.yaml', '.env', '.txt', '.sql', '.py', '.go', '.java', '.kt', '.php', '.rb'
]);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.idea', '.vscode']);
const MAX_FILE_BYTES = 400 * 1024;

export interface Mount {
  prefix: 'client' | 'server';
  dir: string;
}

export class Workspace {
  readonly mounts: Mount[];
  private readonly map = new Map<string, string>();
  private readonly cache = new Map<string, string>();

  constructor(mounts: Mount[]) {
    this.mounts = mounts;
    for (const m of mounts) {
      if (!existsSync(m.dir)) throw new Error(`каталог не найден: ${m.dir}`);
      this.walk(m, m.dir);
    }
  }

  private walk(m: Mount, dir: string) {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name)) this.walk(m, full);
        continue;
      }
      const dot = name.lastIndexOf('.');
      const ext = dot >= 0 ? name.slice(dot).toLowerCase() : '';
      if (!TEXT_EXT.has(ext) || st.size > MAX_FILE_BYTES) continue;
      const vpath = m.prefix + '/' + relative(m.dir, full).split(sep).join('/');
      this.map.set(vpath, full);
    }
  }

  files(): string[] {
    return [...this.map.keys()].sort();
  }

  has(vpath: string): boolean {
    return this.map.has(vpath);
  }

  /** Нормализует путь от агента: слэши, ведущие ./ и / */
  normalize(path: string): string {
    return String(path || '').replace(/\\/g, '/').replace(/^\.?\//, '').trim();
  }

  read(vpath: string): string {
    const cached = this.cache.get(vpath);
    if (cached !== undefined) return cached;
    const full = this.map.get(vpath);
    if (!full) throw new Error(`нет такого файла: ${vpath}`);
    const text = readFileSync(full, 'utf8').replace(/^﻿/, '');
    this.cache.set(vpath, text);
    return text;
  }

  lines(vpath: string): string[] {
    return this.read(vpath).split(/\r?\n/);
  }

  side(vpath: string): Side {
    return vpath.startsWith('server/') ? 'server' : 'client';
  }

  bytes(prefix?: 'client' | 'server'): number {
    let n = 0;
    for (const [vpath, full] of this.map) {
      if (!prefix || vpath.startsWith(prefix + '/')) n += statSync(full).size;
    }
    return n;
  }

  hash(): string {
    const h = createHash('sha256');
    for (const f of this.files()) {
      h.update(f);
      h.update('\0');
      h.update(this.read(f));
      h.update('\0');
    }
    return 'sha256:' + h.digest('hex');
  }

  /** Окно кода с номерами строк — для агентов и проверяющего */
  window(vpath: string, line: number, radius: number): string {
    const all = this.lines(vpath);
    const from = Math.max(1, line - radius);
    const to = Math.min(all.length, line + radius);
    return numbered(all, from, to);
  }
}

export function numbered(all: string[], from: number, to: number): string {
  const width = String(to).length;
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(String(i).padStart(width, ' ') + '| ' + (all[i - 1] ?? ''));
  return out.join('\n');
}

/** --target: каталог с client/ и server/ или просто каталог мини-аппа */
export function mountsFromTarget(target: string): Mount[] {
  const client = join(target, 'client');
  const server = join(target, 'server');
  const mounts: Mount[] = [];
  if (existsSync(client)) mounts.push({ prefix: 'client', dir: client });
  if (existsSync(server)) mounts.push({ prefix: 'server', dir: server });
  if (mounts.length === 0) mounts.push({ prefix: 'client', dir: target });
  return mounts;
}
