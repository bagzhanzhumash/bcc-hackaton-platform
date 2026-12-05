// Стенд цели как дочерний процесс под присмотром: упал — поднимаем заново (БД стенда при этом сбрасывается).
import http from 'node:http';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { paths, ports } from './config';

let child: ChildProcess | null = null;
let stopping = false;
let restarts = 0;
const listeners: ((code: number | null) => void)[] = [];

export function onTargetExit(fn: (code: number | null) => void) {
  listeners.push(fn);
}

export function targetRestarts() {
  return restarts;
}

export function pingTarget(): Promise<boolean> {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: ports.target, path: '/', agent: false, timeout: 1500 }, (res) => {
      res.resume();
      resolve(true);
    });
    r.on('error', () => resolve(false));
    r.on('timeout', () => {
      r.destroy();
      resolve(false);
    });
  });
}

export async function waitTarget(ms = 15_000): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await pingTarget()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

export function startTarget(): boolean {
  const script = join(paths.lab, 'run-target.cjs');
  if (!existsSync(join(paths.lab, 'node_modules'))) {
    console.log('[secgate] стенд цели не запущен: выполните npm install в каталоге lab/');
    return false;
  }
  // цель — недоверенный код: без ключей LLM, без корпоративного прокси, без наших переменных
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) if (process.env[k]) env[k] = process.env[k];
  Object.assign(env, { TARGET_PORT: String(ports.target), SMS_PORT: String(ports.sms), SCOPE_PROXY_PORT: String(ports.proxy), NODE_ENV: 'production' });
  child = spawn(process.execPath, [script], { cwd: paths.lab, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const pipe = (s: NodeJS.ReadableStream) =>
    s.on('data', (d: Buffer) => {
      for (const line of d.toString('utf8').split(/\r?\n/)) if (line.trim()) console.log('[цель] ' + line);
    });
  pipe(child.stdout!);
  pipe(child.stderr!);
  child.on('exit', (code) => {
    child = null;
    for (const fn of listeners) fn(code);
    if (stopping) return;
    restarts++;
    console.log(`[secgate] стенд цели упал (код ${code}) — поднимаю заново`);
    setTimeout(() => startTarget(), 500);
  });
  return true;
}

export function stopTarget() {
  stopping = true;
  child?.kill();
}
