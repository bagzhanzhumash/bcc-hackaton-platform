// Решения проверяющего в демо: хранятся на телефоне (device.save/load), чтобы очередь видела новый статус.
import { device } from '@shared/api/device';
import type { Status } from './types';

const KEY = 'preflight:decisions';

function read(): Record<string, Status> {
  try {
    return device.load<Record<string, Status>>(KEY) || {};
  } catch (e) {
    return {};
  }
}

export function getStatus(id: string, fallback: Status): Status {
  return read()[id] || fallback;
}

export function setStatus(id: string, status: Status): void {
  const all = read();
  all[id] = status;
  try {
    device.save(KEY, all);
  } catch (e) {
    // Хранилище недоступно — решение живёт только до закрытия экрана.
  }
}

export function resetDecisions(): void {
  try {
    device.save(KEY, {});
  } catch (e) {
    // нечего сбрасывать
  }
}
