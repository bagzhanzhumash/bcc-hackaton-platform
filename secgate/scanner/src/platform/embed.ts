// Эмбеддинги для памяти (pgvector, 384 измерения) — локально, без сети и моделей:
// хеширование слов и триграмм символов (feature hashing) + L2-нормировка.
// Похожие по словам заметки оказываются рядом; этого хватает для «вспомнить похожий случай».
import { createHash } from 'node:crypto';

export const DIM = 384;

function bucket(s: string): [number, number] {
  const h = createHash('md5').update(s).digest();
  return [h.readUInt32LE(0) % DIM, h[4] & 1 ? 1 : -1];
}

export function embed(text: string): number[] {
  const v = new Array<number>(DIM).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];
  for (const w of words) {
    const [i, s] = bucket('w:' + w);
    v[i] += 2 * s;
    const padded = `#${w}#`;
    for (let k = 0; k + 3 <= padded.length; k++) {
      const [j, t] = bucket('c:' + padded.slice(k, k + 3));
      v[j] += t;
    }
  }
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => Math.round((x / norm) * 1e5) / 1e5);
}

export const toPgVector = (v: number[]) => '[' + v.join(',') + ']';
