/**
 * Подтверждение владения доменом H5 (мок).
 * /token выдаёт код PF-XXXX-XXXX и инструкции; /verify — мок: успешно для *.demo.bcc.kz, *.test и localhost.
 * Реальная проверка: скачать https://<домен>/.well-known/preflight.txt или прочитать TXT-запись _bcc-preflight.<домен>.
 */
import { randomInt } from 'node:crypto';
import type { OwnershipTokenResponse, OwnershipVerifyResponse } from '@preflight/shared';
import { iso } from '../lib/util.js';
import { HttpError } from '../lib/http.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих 0/O, 1/I
const TOKEN_RE = /^PF-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const issued = new Map<string, string>();

/** Домен из «coffee.demo.bcc.kz», «https://coffee.demo.bcc.kz/path» и т.п. */
export function normalizeDomain(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) throw new HttpError(400, 'Укажите домен или адрес тест-стенда');
  const raw = input.trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!url.hostname) throw new Error();
    return url.hostname.toLowerCase();
  } catch {
    throw new HttpError(400, `Некорректный домен: ${raw}`);
  }
}

function newToken(): string {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `PF-${part()}-${part()}`;
}

export function issueToken(domainInput: unknown): OwnershipTokenResponse {
  const domain = normalizeDomain(domainInput);
  const token = newToken();
  issued.set(domain, token);
  const fileUrl = `https://${domain}/.well-known/preflight.txt`;
  const dnsRecord = `_bcc-preflight.${domain}. TXT "${token}"`;
  return {
    token,
    fileUrl,
    dnsRecord,
    instructions: [
      `Способ 1 — файл: разместите файл по адресу ${fileUrl} с единственной строкой ${token}.`,
      `Способ 2 — DNS: добавьте TXT-запись ${dnsRecord}. Обновление DNS может занять до часа.`,
      'Нажмите «Проверить». Код действует для этого домена до подачи заявки.',
    ],
  };
}

export const isDemoDomain = (domain: string) =>
  domain === 'localhost' || domain === '127.0.0.1' || domain.endsWith('.localhost') || domain.endsWith('.test') || domain === 'demo.bcc.kz' || domain.endsWith('.demo.bcc.kz');

export function verifyOwnership(domainInput: unknown, token: unknown, methodInput?: unknown): OwnershipVerifyResponse {
  const domain = normalizeDomain(domainInput);
  const method = methodInput === 'dns' ? 'dns' : 'file';
  const checkedAt = iso(Date.now());
  const fail = (reason: string): OwnershipVerifyResponse => ({ verified: false, method, checkedAt, reason });

  if (typeof token !== 'string' || !TOKEN_RE.test(token.trim())) return fail('Код подтверждения должен иметь вид PF-XXXX-XXXX. Получите код заново.');
  const expected = issued.get(domain);
  if (expected && expected !== token.trim()) return fail('Код не совпадает с последним выданным для этого домена. Разместите актуальный код.');
  if (!isDemoDomain(domain)) {
    return fail(
      method === 'file'
        ? `Не удалось найти код на домене: файл https://${domain}/.well-known/preflight.txt недоступен или не содержит ${token.trim()}. Проверьте, что файл открывается без авторизации, и повторите.`
        : `TXT-запись _bcc-preflight.${domain} не найдена или не содержит ${token.trim()}. Если запись только что добавлена, повторите проверку позже.`,
    );
  }
  return { verified: true, method, checkedAt };
}
