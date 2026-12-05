// Цель живой проверки (DAST). Два вида:
//   sandbox — бэкенд из пакета партнёра поднят у нас (lab/, 127.0.0.1:8802), стенд можно ронять и перезапускать;
//   remote  — dev-сервер партнёра по адресу из заявки. Чужая инфраструктура: только с согласием партнёра,
//             только заявленные хосты, с ограничением частоты, без разрушающих проверок.
import { isIP } from 'node:net';
import { ports, TARGET_URL } from './config';
import type { LabFixtures } from './playbook';

export interface DastConfig {
  base_url: string;
  extra_hosts?: string[];
  accounts: {
    attacker_pool: string[];
    victim: { phone?: string; login?: string; user_id?: number | string; order_id?: number | string; bank_user_id?: string; note?: string };
  };
  promo_pool?: string[];
  auth_notes?: string;
  rate_limit_rps?: number;
  allow_destructive?: boolean;
  insecure_tls?: boolean;
  consent: { reference: string; contact?: string; valid_until?: string };
}

export interface TargetSpec {
  kind: 'sandbox' | 'remote';
  base_url: string;
  hosts: { host: string; port: number }[];
  fx: LabFixtures;
  auth_notes: string;
  /** запросов агентов в секунду к цели; null — без ограничения (свой стенд) */
  rps: number | null;
  destructive: boolean;
  insecure_tls: boolean;
  consent: DastConfig['consent'] | null;
}

const RESERVED_PORTS = () => new Set([ports.ui, ports.proxy, ports.target, ports.sms]);
const METADATA_HOSTS = new Set(['169.254.169.254', 'metadata.google.internal', 'metadata', '100.100.100.200', 'fd00:ec2::254']);

function hostPort(u: URL): { host: string; port: number } {
  return { host: u.hostname.replace(/^\[|\]$/g, '').toLowerCase(), port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)) };
}

export function isLoopback(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\./.test(h) || h === '0.0.0.0';
}

/** Адрес, который никогда не может быть целью: наши собственные сервисы и метаданные облаков */
export function forbiddenAddress(host: string, port: number): string | null {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (METADATA_HOSTS.has(h) || /^169\.254\./.test(h) || /^fe80:/i.test(h)) return 'адрес метаданных облака / link-local';
  if (isLoopback(h) && RESERVED_PORTS().has(port)) return `порт ${port} на этой машине — сама платформа или её стенд`;
  return null;
}

function str(v: unknown, field: string, max = 300): string {
  const s = String(v ?? '').trim();
  if (!s) throw new Error(`dast.${field}: обязательное поле`);
  if (s.length > max || /[\r\n]/.test(s)) throw new Error(`dast.${field}: слишком длинное или с переводом строки`);
  return s;
}

/** Разбор и проверка блока dast из заявки. Ошибки — понятным текстом, без частичного принятия. */
export function validateDast(raw: unknown): DastConfig {
  if (!raw || typeof raw !== 'object') throw new Error('dast: ожидается объект');
  const r = raw as Record<string, unknown>;
  const base = str(r.base_url, 'base_url', 500);
  let u: URL;
  try {
    u = new URL(base);
  } catch {
    throw new Error('dast.base_url: это не URL');
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error('dast.base_url: только http(s)');
  if (u.username || u.password) throw new Error('dast.base_url: логин и пароль в адресе запрещены — передайте тестовые учётки в accounts');
  const hp = hostPort(u);
  const bad = forbiddenAddress(hp.host, hp.port);
  if (bad) throw new Error(`dast.base_url: ${bad}`);

  const extra = (Array.isArray(r.extra_hosts) ? r.extra_hosts : []).slice(0, 10).map((h, i) => {
    const s = str(h, `extra_hosts[${i}]`, 200);
    const x = new URL(/^https?:\/\//.test(s) ? s : 'https://' + s);
    const p = hostPort(x);
    const b = forbiddenAddress(p.host, p.port);
    if (b) throw new Error(`dast.extra_hosts[${i}]: ${b}`);
    return x.origin;
  });

  const acc = (r.accounts || {}) as Record<string, unknown>;
  const pool = (Array.isArray(acc.attacker_pool) ? acc.attacker_pool : []).map((x, i) => str(x, `accounts.attacker_pool[${i}]`, 120)).slice(0, 50);
  if (!pool.length) throw new Error('dast.accounts.attacker_pool: нужна хотя бы одна тестовая учётка злоумышленника');
  const v = (acc.victim || {}) as Record<string, unknown>;
  const victimLogin = String(v.phone ?? v.login ?? '').trim();
  if (!victimLogin) throw new Error('dast.accounts.victim: нужна тестовая учётка жертвы (phone или login)');

  const c = (r.consent || {}) as Record<string, unknown>;
  const consent = { reference: str(c.reference, 'consent.reference', 200), contact: c.contact ? str(c.contact, 'consent.contact', 200) : undefined, valid_until: c.valid_until ? str(c.valid_until, 'consent.valid_until', 40) : undefined };
  if (consent.valid_until && !Number.isNaN(Date.parse(consent.valid_until)) && Date.parse(consent.valid_until) < Date.now())
    throw new Error(`dast.consent.valid_until: согласие партнёра истекло ${consent.valid_until}`);

  const rps = Number(r.rate_limit_rps ?? 5);
  return {
    base_url: u.origin + u.pathname.replace(/\/+$/, ''),
    extra_hosts: extra,
    accounts: {
      attacker_pool: pool,
      victim: {
        phone: victimLogin,
        user_id: v.user_id as number | string | undefined,
        order_id: v.order_id as number | string | undefined,
        bank_user_id: v.bank_user_id ? String(v.bank_user_id).slice(0, 120) : undefined,
        note: v.note ? String(v.note).slice(0, 300) : undefined
      }
    },
    promo_pool: (Array.isArray(r.promo_pool) ? r.promo_pool : []).map(String).slice(0, 200),
    auth_notes: r.auth_notes ? String(r.auth_notes).slice(0, 1500) : '',
    rate_limit_rps: Math.max(1, Math.min(20, Number.isFinite(rps) ? rps : 5)),
    allow_destructive: r.allow_destructive === true,
    insecure_tls: r.insecure_tls === true,
    consent
  };
}

export function sandboxTarget(fx: LabFixtures): TargetSpec {
  return {
    kind: 'sandbox',
    base_url: TARGET_URL,
    hosts: [{ host: '127.0.0.1', port: ports.target }],
    fx,
    auth_notes: 'Вход по OTP: POST /api/auth/otp/send, затем /api/auth/otp/verify.',
    rps: null,
    destructive: true,
    insecure_tls: false,
    consent: null
  };
}

export function remoteTarget(d: DastConfig): TargetSpec {
  const origins = [new URL(d.base_url).origin, ...(d.extra_hosts || [])];
  const hosts = origins.map((o) => hostPort(new URL(o)));
  return {
    kind: 'remote',
    base_url: d.base_url,
    hosts: hosts.filter((h, i) => hosts.findIndex((x) => x.host === h.host && x.port === h.port) === i),
    fx: {
      accounts: {
        attacker_pool: d.accounts.attacker_pool,
        victim: {
          phone: String(d.accounts.victim.phone),
          user_id: (d.accounts.victim.user_id ?? '') as number,
          order_id: (d.accounts.victim.order_id ?? '') as number,
          bank_user_id: d.accounts.victim.bank_user_id,
          note: d.accounts.victim.note
        }
      },
      promo_pool: d.promo_pool || []
    },
    auth_notes: d.auth_notes || '',
    rps: d.rate_limit_rps ?? 5,
    destructive: d.allow_destructive === true,
    insecure_tls: d.insecure_tls === true,
    consent: d.consent
  };
}

/** Для записи в scans.target: всё, кроме того, что не нужно показывать */
export function targetRecord(t: TargetSpec) {
  return { kind: t.kind, base_url: t.base_url, hosts: t.hosts, rps: t.rps, destructive: t.destructive, insecure_tls: t.insecure_tls, consent: t.consent, auth_notes: t.auth_notes, fx: t.fx };
}

export function targetFromRecord(r: unknown): TargetSpec | null {
  if (!r || typeof r !== 'object') return null;
  const x = r as TargetSpec;
  if (!x.base_url || !x.fx) return null;
  return { ...x, consent: x.consent || null };
}

export const hostLabel = (h: { host: string; port: number }) => (isIP(h.host) === 6 ? `[${h.host}]` : h.host) + ':' + h.port;
