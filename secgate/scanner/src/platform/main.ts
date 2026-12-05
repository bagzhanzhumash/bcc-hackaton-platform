// Запуск всей платформы одним процессом: БД → scope-прокси → API и интерфейс → стенд цели (дочерний процесс под присмотром).
import { config } from '../env';
import { paths, ports } from './config';
import { openDb } from './db';
import { startScopeProxy } from './scope-proxy';
import { startApi } from './api';
import { startTarget, stopTarget, waitTarget } from './lab';
import { seedSkills } from './skill-library';

async function main() {
  await openDb();
  const skills = await seedSkills();
  await startScopeProxy();
  await startApi();
  const ok = startTarget() && (await waitTarget(10_000));
  console.log('');
  console.log('  BCC SecGate — шлюз безопасности мини-приложений');
  console.log(`  Интерфейс оператора:  http://127.0.0.1:${ports.ui}`);
  console.log(`  Scope-прокси:         127.0.0.1:${ports.proxy}  (default-deny)`);
  console.log(`  Стенд цели «Зерно»:   127.0.0.1:${ports.target}  ${ok ? 'работает' : 'НЕ ОТВЕЧАЕТ'}`);
  console.log(`  БД:                   ${paths.pg}  (Postgres 17 + pgvector, PGlite)`);
  console.log(`  Доказательства:       ${paths.evidence}  (sha256)`);
  console.log(`  Скиллы:               встроенных ${skills} (scanner/skills/library)`);
  console.log(`  LLM:                  DeepSeek ${config.hasDeepseek() ? 'есть ключ' : 'нет ключа'} · Claude ${config.hasClaude() ? 'есть ключ' : 'нет ключа'}`);
  console.log('');
  const stop = () => {
    stopTarget();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  console.error('[secgate] не стартовал:', e);
  process.exit(1);
});
