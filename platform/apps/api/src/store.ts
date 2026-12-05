/**
 * Хранилище в памяти + сохранение в apps/api/data/db.json (в .gitignore).
 * Пароли тестовых клиентов хранятся только как scrypt-хэш (в API наружу — hasPassword: true).
 */
import { randomBytes, scryptSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CheckRun, Submission } from '@preflight/shared';

/**
 * Версия демо-сида. Увеличивайте при любом изменении seed.ts: база со старой версией
 * при старте пересоздаётся, чтобы на демо-машине не остались устаревшие данные.
 */
export const SEED_VERSION = 4;

export interface DbShape {
  schema: 1;
  /** Версия сида, из которого создана база (см. SEED_VERSION). */
  seedVersion?: number;
  /** Последний выданный номер заявки (SUB-<seq>). */
  seq: number;
  submissions: Submission[];
  runs: CheckRun[];
  /** Хэши паролей тестовых клиентов: { 'SUB-1008': { A: 'scrypt$…', B: 'scrypt$…' } }. */
  secrets: Record<string, Partial<Record<'A' | 'B', string>>>;
}

const DATA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const DB_FILE = process.env.PREFLIGHT_DB_FILE ? resolve(process.env.PREFLIGHT_DB_FILE) : resolve(DATA_DIR, 'db.json');

let db: DbShape = { schema: 1, seedVersion: SEED_VERSION, seq: 1000, submissions: [], runs: [], secrets: {} };
let saveTimer: NodeJS.Timeout | undefined;

export const store = {
  get dbFile() {
    return DB_FILE;
  },

  /** Загрузить из файла. false — файла нет или он повреждён. */
  load(): boolean {
    if (!existsSync(DB_FILE)) return false;
    try {
      const parsed = JSON.parse(readFileSync(DB_FILE, 'utf8')) as DbShape;
      if (parsed?.schema !== 1 || !Array.isArray(parsed.submissions) || !parsed.submissions.length) return false;
      if (parsed.seedVersion !== SEED_VERSION) {
        console.warn(`[store] сид обновился (${parsed.seedVersion ?? 1} → ${SEED_VERSION}) — пересоздаю демо-данные`);
        return false;
      }
      db = parsed;
      return true;
    } catch (e) {
      console.warn(`[store] не удалось прочитать ${DB_FILE}: ${(e as Error).message}`);
      return false;
    }
  },

  replace(next: DbShape) {
    db = next;
    this.save();
  },

  save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => this.flush(), 300);
  },

  flush() {
    clearTimeout(saveTimer);
    try {
      mkdirSync(dirname(DB_FILE), { recursive: true });
      const tmp = `${DB_FILE}.tmp`;
      writeFileSync(tmp, JSON.stringify(db, null, 2));
      renameSync(tmp, DB_FILE);
    } catch (e) {
      console.error(`[store] не удалось сохранить ${DB_FILE}: ${(e as Error).message}`);
    }
  },

  listSubmissions(): Submission[] {
    return db.submissions;
  },

  getSubmission(id: string): Submission | undefined {
    return db.submissions.find((s) => s.id === id);
  },

  addSubmission(s: Submission) {
    db.submissions.push(s);
    this.save();
  },

  nextSubmissionId(): string {
    db.seq += 1;
    return `SUB-${db.seq}`;
  },

  getRun(id: string): CheckRun | undefined {
    return db.runs.find((r) => r.id === id);
  },

  runsFor(submissionId: string): CheckRun[] {
    return db.runs.filter((r) => r.submissionId === submissionId).sort((a, b) => b.number - a.number);
  },

  latestRun(submissionId: string): CheckRun | undefined {
    return this.runsFor(submissionId)[0];
  },

  runningRuns(): CheckRun[] {
    return db.runs.filter((r) => r.state === 'running');
  },

  addRun(r: CheckRun) {
    db.runs.push(r);
    this.save();
  },

  setTestClientSecret(submissionId: string, label: 'A' | 'B', password: string) {
    (db.secrets[submissionId] ??= {})[label] = hashPassword(password);
    this.save();
  },

  /** Для будущей передачи в реальный сервис QA: проверить пароль, не раскрывая его. */
  checkTestClientSecret(submissionId: string, label: 'A' | 'B', password: string): boolean {
    const stored = db.secrets[submissionId]?.[label];
    if (!stored) return false;
    const [, salt, hash] = stored.split('$');
    return scryptSync(password, salt, 32).toString('hex') === hash;
  },
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, salt, 32).toString('hex')}`;
}
