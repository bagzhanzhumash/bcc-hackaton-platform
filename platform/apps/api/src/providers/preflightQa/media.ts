/**
 * GET /api/qa-media/:run/:file — медиа-доказательства QA-сервиса из QA_DIR/runs/:run/artifact/site/media/.
 *
 * Защита от path traversal: id прогона и имя файла — только «плоские» имена (без слэшей и «..»),
 * расширения из белого списка (png/jpg/jpeg/webm), итоговый путь обязан лежать внутри каталога media.
 * Всё прочее — 404. Поддерживается Range (перемотка видео), кэш на сутки.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { isSafeRunId, mediaDir } from './source.js';

const CONTENT_TYPE: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webm: 'video/webm',
};
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*\.(png|jpe?g|webm)$/i;

const notFound = () =>
  new Response(JSON.stringify({ error: 'Файл доказательства не найден' }), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export function serveQaMedia(run: string, file: string, range?: string): Response {
  if (!isSafeRunId(run) || file !== basename(file) || file.includes('..') || !FILE_RE.test(file)) return notFound();
  const dir = resolve(mediaDir(run));
  const path = resolve(join(dir, file));
  if (!path.startsWith(dir + sep)) return notFound();
  if (!existsSync(path) || !statSync(path).isFile()) return notFound();

  const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
  const buf = readFileSync(path);
  const headers: Record<string, string> = {
    'Content-Type': CONTENT_TYPE[ext] ?? 'application/octet-stream',
    'Cache-Control': 'public, max-age=86400',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  };

  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m && (m[1] || m[2])) {
    const size = buf.length;
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
    }
    start = Math.max(0, start);
    const chunk = buf.subarray(start, end + 1);
    return new Response(chunk, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(chunk.length) },
    });
  }
  return new Response(buf, { status: 200, headers: { ...headers, 'Content-Length': String(buf.length) } });
}
