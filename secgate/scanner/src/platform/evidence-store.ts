// Хранилище доказательств: сырой трафик и вывод инструментов, адресация по sha256 (content-addressed).
// Одинаковые байты лежат один раз; ссылка на доказательство = его хеш, подделать задним числом нельзя.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { paths } from './config';
import { q } from './db';

const MAX = 1024 * 1024;

function file(sha: string): string {
  return join(paths.evidence, sha.slice(0, 2), sha);
}

export async function putEvidence(data: Buffer | string, kind: string): Promise<string> {
  let buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  if (buf.length > MAX) buf = Buffer.concat([buf.subarray(0, MAX), Buffer.from('\n… [обрезано хранилищем]')]);
  const sha = createHash('sha256').update(buf).digest('hex');
  const f = file(sha);
  if (!existsSync(f)) {
    mkdirSync(join(paths.evidence, sha.slice(0, 2)), { recursive: true });
    writeFileSync(f, buf);
    await q('INSERT INTO evidence_blobs (sha256, size, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [sha, buf.length, kind]);
  }
  return sha;
}

export function getEvidence(sha: string): Buffer | null {
  if (!/^[a-f0-9]{64}$/.test(sha)) return null;
  const f = file(sha);
  if (!existsSync(f)) return null;
  const buf = readFileSync(f);
  // целостность: хеш должен совпасть с именем
  if (createHash('sha256').update(buf).digest('hex') !== sha) return null;
  return buf;
}
