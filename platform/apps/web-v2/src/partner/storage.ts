/** Безопасная работа с localStorage: в приватном окне или при запрете хранилища просто ничего не сохраняем. */

export function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* хранилище недоступно — нечего удалять */
  }
}

export const DRAFT_KEY = 'pf2.partner.wizard-draft.v1';
export const fixChecklistKey = (submissionId: string, runNumber: number) => `pf2.partner.fix-checklist.${submissionId}.${runNumber}`;
