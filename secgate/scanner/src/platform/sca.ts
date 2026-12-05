// SCA: уязвимые зависимости пакета партнёра.
// Берём только манифесты (package.json и lock-файл): код партнёра не исполняется, скрипты пакетов не запускаются
// (--ignore-scripts, --package-lock-only — без скачивания самих пакетов).
// База уязвимостей — штатный npm audit через npm-клиент (тот же путь, что у npm install).
// В публичный реестр уходят только имена и версии зависимостей; локальные и приватные (file:, git:, link:) — нет.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Workspace } from '../workspace';
import type { Finding, Severity } from '../types';
import { paths } from './config';
import { one, q } from './db';

const NPM_CLI = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const LOCAL_SPEC = /^(file:|link:|git(\+\w+)?:|github:|workspace:|https?:|\.{0,2}\/)/;
const SEV: Record<string, Severity | null> = { critical: 'critical', high: 'high', moderate: 'medium', low: 'low', info: null };
const ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
const CACHE_MS = 24 * 3600_000;

interface Advisory {
  id: string;
  title: string;
  url: string;
  severity: Severity;
  range: string;
  cwe: string[];
  via?: string;
}
interface VulnDep {
  name: string;
  version: string;
  severity: Severity;
  advisories: Advisory[];
  fix: string;
}
interface ManifestResult {
  file: string;
  deps: number;
  skipped: { name: string; why: string }[];
  vulns: VulnDep[];
  error?: string;
}
export interface ScaSummary {
  manifests: ManifestResult[];
  findings: Finding[];
  checked: number;
  error?: string;
}

function run(args: string[], cwd: string, ms = 60_000): Promise<{ code: number; out: string; err: string }> {
  // npm без наших переменных (ключи LLM и т. п.): только то, что нужно самому npm
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_SYSTEM_CA', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'ComSpec'])
    if (process.env[k]) env[k] = process.env[k];
  env.npm_config_cache = join(paths.data, 'sca', '.npm-cache');
  env.npm_config_update_notifier = 'false';
  env.npm_config_fund = 'false';
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [NPM_CLI, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
    p.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')));
    const t = setTimeout(() => p.kill(), ms);
    p.on('close', (code) => {
      clearTimeout(t);
      resolve({ code: code ?? -1, out, err });
    });
    p.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: -1, out, err: String(e) });
    });
  });
}

/** Чистый манифест: только зависимости, без scripts и прочего, без локальных и приватных пакетов */
function sanitize(raw: Record<string, unknown>, hasLock: boolean) {
  const skipped: { name: string; why: string }[] = [];
  const pick = (o: unknown) => {
    const out: Record<string, string> = {};
    for (const [n, v] of Object.entries((o || {}) as Record<string, unknown>)) {
      const spec = String(v);
      if (LOCAL_SPEC.test(spec)) skipped.push({ name: n, why: `локальный или приватный пакет (${spec.slice(0, 60)})` });
      else out[n] = spec;
    }
    return out;
  };
  const m: Record<string, unknown> = { name: 'secgate-sca-target', version: '0.0.0', private: true, dependencies: pick(raw.dependencies) };
  if (raw.optionalDependencies) m.optionalDependencies = pick(raw.optionalDependencies);
  if (hasLock && raw.devDependencies) m.devDependencies = raw.devDependencies;
  if (raw.overrides) m.overrides = raw.overrides;
  return { manifest: m, skipped };
}

function adv(v: Record<string, unknown>, via?: string): Advisory | null {
  const s = SEV[String(v.severity)] || null;
  if (!s) return null;
  const url = String(v.url || '');
  return {
    id: (url.match(/GHSA-[\w-]+/) || [])[0] || String(v.source || ''),
    title: String(v.title || '').replace(/\s+/g, ' ').trim(),
    url,
    severity: s,
    range: String(v.range || ''),
    cwe: Array.isArray(v.cwe) ? (v.cwe as string[]) : [],
    via
  };
}

/** npm audit v2 → уязвимые прямые зависимости с советами (свои и пришедшие транзитивно) */
function parseAudit(audit: Record<string, unknown>, lock: Record<string, unknown> | null, direct: Set<string>): VulnDep[] {
  const vulns = (audit.vulnerabilities || {}) as Record<string, Record<string, unknown>>;
  const pkgs = ((lock && lock.packages) || {}) as Record<string, { version?: string }>;
  const collect = (name: string, seen: Set<string>, from?: string): Advisory[] => {
    if (seen.has(name)) return [];
    seen.add(name);
    const v = vulns[name];
    if (!v) return [];
    const out: Advisory[] = [];
    for (const x of (v.via || []) as unknown[]) {
      if (typeof x === 'string') out.push(...collect(x, seen, x));
      else {
        const a = adv(x as Record<string, unknown>, from);
        if (a) out.push(a);
      }
    }
    return out;
  };
  const res: VulnDep[] = [];
  for (const [name, v] of Object.entries(vulns)) {
    if (!v.isDirect || !direct.has(name)) continue;
    const advisories = collect(name, new Set()).filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i);
    if (!advisories.length) continue;
    advisories.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
    const fa = v.fixAvailable as boolean | { name: string; version: string; isSemVerMajor: boolean };
    const fix =
      fa && typeof fa === 'object'
        ? `Обновить ${fa.name} до ${fa.version}${fa.isSemVerMajor ? ' (мажорная версия — проверьте совместимость)' : ''}.`
        : fa === true
          ? 'Обновить в пределах объявленного диапазона (npm audit fix) и закрепить версию в lock-файле.'
          : 'Исправленной версии нет — заменить пакет или убрать его использование.';
    res.push({ name, version: pkgs[`node_modules/${name}`]?.version || '', severity: advisories[0].severity, advisories, fix });
  }
  return res.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
}

async function auditManifest(ws: Workspace, file: string): Promise<ManifestResult> {
  const dir = dirname(file) === '.' ? '' : dirname(file) + '/';
  const lockFile = [dir + 'package-lock.json', dir + 'npm-shrinkwrap.json'].find((f) => ws.has(f));
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(ws.read(file));
  } catch {
    return { file, deps: 0, skipped: [], vulns: [], error: 'package.json не читается как JSON' };
  }
  const { manifest, skipped } = sanitize(raw, Boolean(lockFile));
  const deps = manifest.dependencies as Record<string, string>;
  const direct = new Set([...Object.keys(deps), ...Object.keys((manifest.optionalDependencies as object) || {})]);
  if (!direct.size) return { file, deps: 0, skipped, vulns: [] };
  const lockText = lockFile ? ws.read(lockFile) : '';
  const key = createHash('sha256').update('sca1\n' + JSON.stringify(manifest) + '\n' + lockText).digest('hex');
  const cached = await one<{ result: ManifestResult; at: string }>('SELECT result, at FROM sca_cache WHERE key = $1', [key]);
  if (cached && Date.now() - new Date(cached.at).getTime() < CACHE_MS) return { ...cached.result, file };

  const work = join(paths.data, 'sca', key.slice(0, 16));
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  try {
    if (lockText) writeFileSync(join(work, 'package-lock.json'), lockText);
    // пакеты, которых нет в публичном реестре, убираем и пробуем снова
    for (let attempt = 0; attempt < 5; attempt++) {
      writeFileSync(join(work, 'package.json'), JSON.stringify(manifest, null, 2));
      if (lockText && attempt === 0) break;
      const r = await run(['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], work);
      if (r.code === 0) break;
      const miss = r.err.match(/404 Not Found - GET \S+\/(@?[^/\s]+(?:%2[fF][^/\s]+)?)\b/) || r.err.match(/No matching version found for (@?[^@\s]+)@/);
      const name = miss ? decodeURIComponent(miss[1]) : '';
      if (!name || !(name in deps)) {
        const why = (r.err.match(/npm (?:ERR!|error) (.+)/) || [])[1] || r.err.slice(0, 200);
        return { file, deps: direct.size, skipped, vulns: [], error: 'не удалось разрешить зависимости: ' + why.trim().slice(0, 200) };
      }
      skipped.push({ name, why: 'нет в публичном реестре npm (приватный пакет?)' });
      delete deps[name];
      direct.delete(name);
    }
    const a = await run(['audit', '--json', '--omit=dev'], work);
    let audit: Record<string, unknown>;
    try {
      audit = JSON.parse(a.out);
    } catch {
      return { file, deps: direct.size, skipped, vulns: [], error: 'npm audit не ответил: ' + (a.err || a.out).replace(/\s+/g, ' ').slice(0, 200) };
    }
    if (audit.error) {
      const e = audit.error as { summary?: string; code?: string };
      return { file, deps: direct.size, skipped, vulns: [], error: `npm audit: ${e.code || ''} ${e.summary || ''}`.trim().slice(0, 200) };
    }
    const lock = existsSync(join(work, 'package-lock.json')) ? JSON.parse(readFileSync(join(work, 'package-lock.json'), 'utf8')) : null;
    const result: ManifestResult = { file, deps: direct.size, skipped, vulns: parseAudit(audit, lock, direct) };
    await q('INSERT INTO sca_cache (key, result, at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET result = $2, at = now()', [key, JSON.stringify(result)]);
    return result;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function runSca(ws: Workspace): Promise<ScaSummary> {
  const manifests = ws.files().filter((f) => /(^|\/)package\.json$/.test(f) && !/(^|\/)node_modules\//.test(f));
  if (!manifests.length) return { manifests: [], findings: [], checked: 0 };
  if (!existsSync(NPM_CLI)) return { manifests: [], findings: [], checked: 0, error: 'npm не найден рядом с node — SCA пропущен' };
  const results: ManifestResult[] = [];
  for (const f of manifests.slice(0, 8)) results.push(await auditManifest(ws, f));
  const findings: Finding[] = [];
  let n = 0;
  for (const m of results) {
    const lines = ws.lines(m.file);
    for (const v of m.vulns) {
      const li = lines.findIndex((l) => l.includes(`"${v.name}"`));
      const top = v.advisories[0];
      const more = v.advisories.length > 1 ? ` и ещё ${v.advisories.length - 1}` : '';
      findings.push({
        id: `SCA-${String(++n).padStart(3, '0')}`,
        rule_id: `SCA:${v.name}`,
        title: `Уязвимая зависимость ${v.name}${v.version ? ' ' + v.version : ''}: ${top.title}${more}`,
        severity: v.severity,
        category: 'supply_chain',
        side: ws.side(m.file),
        file: m.file,
        line: li >= 0 ? li + 1 : 1,
        evidence: li >= 0 ? lines[li].trim() : `"${v.name}"`,
        impact: v.advisories
          .slice(0, 6)
          .map((a) => `${a.id} (${a.severity}${a.via && a.via !== v.name ? `, через ${a.via}` : ''}): ${a.title}`)
          .join('; '),
        fix: v.fix,
        related: [],
        confidence: 0.9,
        confirmed_by: ['npm audit'],
        needs_attention: false,
        source: 'sca',
        verdict: 'unverified'
      });
    }
  }
  const errs = results.filter((r) => r.error);
  return {
    manifests: results,
    findings,
    checked: results.reduce((s, r) => s + r.deps, 0),
    error: errs.length === results.length && errs.length ? errs.map((e) => `${e.file}: ${e.error}`).join('; ') : undefined
  };
}
