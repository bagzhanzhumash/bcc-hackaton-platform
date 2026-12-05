// Интеграция с mPaaS: приём пакета мини-приложения (zip из BCCGalaxy или конвейера публикации),
// запуск проверки и колбэк с решением оператора обратно в конвейер.
//
//   POST /api/integrations/mpaas/submissions   Authorization: Bearer <MPAAS_WEBHOOK_TOKEN>
//        { app_id, version, app_name?, partner?, application_id?, declared_domains?, package_base64, callback_url? }
//        → 202 { submission_id, scan_id, status_url }
//   GET  /api/integrations/mpaas/submissions/:id  → статус, риск, решение
//   решение оператора → POST callback_url, подпись X-SecGate-Signature: sha256=HMAC(тело, токен)
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { unzipSync } from 'fflate';
import type { Submission } from '../types';
import { paths } from './config';
import { one, q } from './db';
import { audit } from './events';

const MAX_ZIP = 30 * 1024 * 1024;
const MAX_UNPACKED = 120 * 1024 * 1024;
const MAX_FILES = 6000;

export interface IntakeMeta {
  app_id: string;
  version: string;
  app_name?: string;
  partner?: string;
  application_id?: string;
  declared_domains?: string[];
  callback_url?: string;
  source: 'upload' | 'webhook';
}

export const packagesDir = () => join(paths.data, 'packages');

function safeId(s: string, field: string): string {
  const v = String(s || '').trim();
  if (!v || v.length > 120 || /[\r\n<>]/.test(v)) throw new Error(`поле ${field} обязательно и должно быть короткой строкой`);
  return v;
}

/** Распаковка с защитой: zip-slip, лимиты размера и числа файлов, без ссылок */
export function unpack(zip: Buffer, dest: string): { files: number; bytes: number } {
  if (zip.length > MAX_ZIP) throw new Error(`пакет больше ${MAX_ZIP / 1024 / 1024} МБ`);
  if (zip.length < 4 || zip.readUInt32LE(0) !== 0x04034b50) throw new Error('это не zip-архив');
  let total = 0;
  let count = 0;
  const entries = unzipSync(new Uint8Array(zip), {
    filter: (f) => {
      count++;
      total += f.originalSize;
      if (count > MAX_FILES) throw new Error(`в пакете больше ${MAX_FILES} файлов`);
      if (total > MAX_UNPACKED) throw new Error('пакет слишком большой после распаковки');
      return !/(^|\/)(node_modules|\.git)\//.test(f.name.replace(/\\/g, '/'));
    }
  });
  const root = normalize(dest + sep);
  let files = 0;
  for (const [name, data] of Object.entries(entries)) {
    // архивы из Windows (Compress-Archive) пишут разделитель «\», и папки там — записи с «\» в конце
    const clean = name.replace(/\\/g, '/');
    if (clean.endsWith('/')) continue;
    if (clean.startsWith('/') || /^[a-zA-Z]:/.test(clean) || clean.split('/').includes('..')) throw new Error(`опасный путь в архиве: ${clean}`);
    const full = normalize(join(dest, clean));
    if (!full.startsWith(root)) throw new Error(`путь выходит за папку пакета: ${clean}`);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, data);
    files++;
  }
  return { files, bytes: total };
}

/** Если в архиве одна папка верхнего уровня — заходим в неё */
function projectRoot(dir: string): string {
  let cur = dir;
  for (let i = 0; i < 3; i++) {
    const items = readdirSync(cur).filter((n) => !n.startsWith('__MACOSX') && !n.startsWith('.'));
    if (items.length === 1 && statSync(join(cur, items[0])).isDirectory() && !['client', 'server'].includes(items[0])) cur = join(cur, items[0]);
    else break;
  }
  return cur;
}

export async function intake(zip: Buffer, meta: IntakeMeta): Promise<{ submissionId: string; targetDir: string; submission: Submission; sha256: string; files: number }> {
  const app_id = safeId(meta.app_id, 'app_id');
  const version = safeId(meta.version, 'version');
  if (meta.callback_url && !/^https?:\/\/[^\s]+$/.test(meta.callback_url)) throw new Error('callback_url должен быть http(s)-адресом');
  const sha256 = createHash('sha256').update(zip).digest('hex');
  const id = 'MP-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + randomBytes(3).toString('hex');
  const dest = join(packagesDir(), id);
  mkdirSync(dest, { recursive: true });
  const { files } = unpack(zip, dest);
  if (!files) throw new Error('архив пустой');
  const targetDir = projectRoot(dest);
  const submission: Submission = {
    application_id: meta.application_id || id,
    partner: meta.partner || 'партнёр из mPaaS',
    app_id,
    app_name: meta.app_name || app_id,
    version,
    declared_domains: (meta.declared_domains || []).map((d) => String(d).trim()).filter(Boolean).slice(0, 50)
  };
  writeFileSync(join(dest, '..', id + '.submission.json'), JSON.stringify(submission, null, 2));
  await q(
    `INSERT INTO mpaas_submissions (id, source, app_id, app_name, version, partner, package_sha256, files, callback_url, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'received')`,
    [id, meta.source, app_id, submission.app_name, version, submission.partner, sha256, files, meta.callback_url || null]
  );
  await audit(null, meta.source === 'webhook' ? 'mpaas (вебхук)' : 'operator (веб)', 'mpaas.intake', `${app_id} ${version}`, { id, sha256, files });
  return { submissionId: id, targetDir, submission, sha256, files };
}

export async function linkScan(submissionId: string, scanId: string) {
  await q("UPDATE mpaas_submissions SET scan_id = $2, status = 'scanning' WHERE id = $1", [submissionId, scanId]);
}

export function checkToken(header: string | undefined): boolean {
  const want = process.env.MPAAS_WEBHOOK_TOKEN || '';
  const got = String(header || '').replace(/^Bearer\s+/i, '');
  if (!want || !got) return false;
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function submissionStatus(id: string) {
  const s = await one<Record<string, unknown>>('SELECT * FROM mpaas_submissions WHERE id = $1', [id]);
  if (!s) return null;
  const scan = s.scan_id ? await one<Record<string, unknown>>('SELECT status, risk_score, verdict_hint, decision, decision_note, stats, fix_check FROM scans WHERE id = $1', [s.scan_id]) : null;
  const findings = s.scan_id
    ? await q<Record<string, unknown>>("SELECT split_part(id, '/', 2) AS id, severity, title, status FROM findings WHERE scan_id = $1 ORDER BY id", [s.scan_id])
    : [];
  return {
    submission_id: s.id,
    app_id: s.app_id,
    version: s.version,
    package_sha256: s.package_sha256,
    scan_id: s.scan_id,
    status: scan ? scan.status : s.status,
    risk_score: scan?.risk_score ?? null,
    verdict_hint: scan?.verdict_hint ?? null,
    decision: scan?.decision ?? null,
    decision_note: scan?.decision_note ?? null,
    findings,
    // повторная заявка: что из прошлой версии исправлено, что нет
    fix_check: scan?.fix_check
      ? (() => {
          const fc = scan.fix_check as { prev_version: string; summary: unknown; items: { prev_id: string; title: string; status: string; now_id: string | null }[] };
          return { prev_version: fc.prev_version, summary: fc.summary, items: fc.items.map((i) => ({ prev_id: i.prev_id, title: i.title, status: i.status, now_id: i.now_id })) };
        })()
      : null,
    callback: { url: s.callback_url || process.env.MPAAS_CALLBACK_URL || null, status: s.callback_status || null }
  };
}

/** Решение оператора → в конвейер mPaaS. Подпись HMAC тем же токеном, что и у вебхука. */
export async function notifyDecision(scanId: string) {
  const s = await one<{ id: string; callback_url: string | null }>('SELECT id, callback_url FROM mpaas_submissions WHERE scan_id = $1', [scanId]);
  if (!s) return;
  const url = s.callback_url || process.env.MPAAS_CALLBACK_URL || '';
  const body = JSON.stringify(await submissionStatus(s.id));
  if (!url) {
    await q("UPDATE mpaas_submissions SET status = 'decided', callback_status = 'адрес колбэка не задан' WHERE id = $1", [s.id]);
    return;
  }
  const sig = 'sha256=' + createHmac('sha256', process.env.MPAAS_WEBHOOK_TOKEN || '').update(body).digest('hex');
  let status = '';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-secgate-signature': sig, 'x-secgate-event': 'decision' },
      body,
      signal: AbortSignal.timeout(15_000)
    });
    status = `${res.status}`;
  } catch (e) {
    status = 'ошибка: ' + (e instanceof Error ? e.message : String(e)).slice(0, 150);
  }
  await q("UPDATE mpaas_submissions SET status = 'decided', callback_status = $2, callback_at = now() WHERE id = $1", [s.id, status]);
  await audit(scanId, 'system', 'mpaas.callback', url, { status });
}

export async function listSubmissions() {
  return q('SELECT * FROM mpaas_submissions ORDER BY received_at DESC LIMIT 100');
}

export function packageExists(id: string) {
  return existsSync(join(packagesDir(), id));
}
