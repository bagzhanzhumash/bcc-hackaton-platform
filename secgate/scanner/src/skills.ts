// Чеклисты агентов лежат в scanner/skills/*.md — их же читают скиллы Claude Code.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCANNER_ROOT } from './env';

export const CHECKLISTS = ['business-logic', 'miniapp-client', 'server'] as const;
export type Checklist = (typeof CHECKLISTS)[number];

const cache = new Map<string, string>();

export function skill(name: string): string {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  const text = readFileSync(join(SCANNER_ROOT, 'skills', name + '.md'), 'utf8');
  cache.set(name, text);
  return text;
}
