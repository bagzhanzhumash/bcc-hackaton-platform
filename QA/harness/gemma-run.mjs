// Прогон сценариев агентом pi: модель из .env (gemma через AI-шлюз банка) сама ведёт симулятор
// инструментами расширения harness/pi-sim.ts. Один сценарий — один запуск pi и одна IDE.
//
//   node harness/gemma-run.mjs <runId> [--priority critical,high] [--only pay-01,bill-01] [--profile ios|android]
//
// Результат: runs/<runId>/gemma/<id>-<profile>/ (verdict.json, actions.jsonl, steps/, video/, host-log.json,
// console.json, transcript.jsonl) и сводка runs/<runId>/gemma/results.json.
// Вердикт модели — мнение агента, а не доказательство: баг попадает в отчёт только после проверки Playwright.
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { join } from 'node:path';

process.loadEnvFile(new URL('../.env', import.meta.url).pathname);
const [runId, ...rest] = process.argv.slice(2);
const arg = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
if (!runId) { console.error('нужен runId'); process.exit(1); }
for (const k of ['LLM_URL', 'LLM_MODEL', 'LLM_VIRTUAL_KEY']) if (!process.env[k]) { console.error(`в .env нет ${k}`); process.exit(1); }

const root = new URL('..', import.meta.url).pathname;
const { scenarios } = JSON.parse(readFileSync(join(root, 'runs', runId, 'scenarios.json'), 'utf8'));
const priorities = (arg('priority') || 'critical').split(',');
const only = arg('only')?.split(',');
const profile = arg('profile') || 'ios';
const picked = scenarios.filter((s) => (only ? only.includes(s.id) : priorities.includes(s.priority)) && (s.profile === 'both' || s.profile === profile));

const SYSTEM = `Ты тестировщик мини-приложения банка. Ты проходишь один сценарий в симуляторе телефона так, как это сделал бы клиент.
У тебя есть только инструменты sim_*. Правила:
1. Если в сценарии указаны ответы супераппа (host), сначала задай их через sim_host.
2. Выполняй шаги по порядку. Шаг «open» — открой нужный экран: через sim_open или нажатиями с главной. Шаг «host» — вызови sim_host с новым значением.
3. После каждого действия читай экран, который вернул инструмент. Не выдумывай то, чего на экране нет.
4. Ожидаемый результат про «Хост: …» проверяй через sim_host_log.
5. В конце один раз вызови sim_verdict. pass — только если каждый ожидаемый результат ты увидел сам. Если результата нет — fail и точные слова с экрана. Если не смог выполнить шаг из-за инструмента — blocked.
6. Не больше 30 вызовов инструментов.`;

const prompt = (s) => `Сценарий ${s.id}: ${s.title}
Профиль: ${profile}
Ответы супераппа (host): ${JSON.stringify(s.host)}
Предусловия: ${s.preconditions}
Шаги:
${s.steps.map((x, i) => `${i + 1}. ${x.action}${x.target ? ` — ${x.target}` : ''}${x.value !== undefined ? ` — значение: «${x.value}»` : ''}`).join('\n')}
Ожидаемый результат:
${s.expected.map((x) => `- ${x}`).join('\n')}`;

const results = [];
for (const s of picked) {
  const out = join(root, 'runs', runId, 'gemma', `${s.id}-${profile}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const started = Date.now();
  const code = await new Promise((resolve) => {
    const child = spawn('pi', [
      '-p', '--mode', 'json', '--no-session', '--offline', '--approve',
      '--no-builtin-tools', '--no-extensions', '--no-skills', '--no-prompt-templates', '--no-context-files',
      '-e', join(root, 'harness', 'pi-sim.ts'),
      '--model', `bcc-gateway/${process.env.LLM_MODEL}`,
      '--system-prompt', SYSTEM,
      prompt(s)
    ], { cwd: root, env: { ...process.env, PF_PROFILE: profile, PF_OUT: out }, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = createWriteStream(join(out, 'transcript.jsonl'));
    child.stdout.pipe(log);
    child.stderr.pipe(createWriteStream(join(out, 'stderr.log')));
    // Сценарий с таймаутом оплаты ждёт 120 с, поэтому предел — 10 минут.
    const timer = setTimeout(() => { child.kill('SIGTERM'); setTimeout(() => child.kill('SIGKILL'), 20_000); }, 10 * 60_000);
    child.on('close', (c) => { clearTimeout(timer); resolve(c); });
  });
  // Если pi убит по таймауту, IDE могла остаться — закрываем, иначе следующий запуск не стартует.
  try { execSync('pkill -f "BCCGalaxy.app/Contents/MacOS/BCCGalaxy"', { stdio: 'ignore' }); } catch (e) {}
  const verdictFile = join(out, 'verdict.json');
  const verdict = existsSync(verdictFile) ? JSON.parse(readFileSync(verdictFile, 'utf8')) : { verdict: 'blocked', reason: `агент не записал итог (код выхода pi ${code})` };
  const actions = existsSync(join(out, 'actions.jsonl')) ? readFileSync(join(out, 'actions.jsonl'), 'utf8').trim().split('\n').length : 0;
  results.push({ id: s.id, title: s.title, profile, ...verdict, toolCalls: actions, seconds: Math.round((Date.now() - started) / 1000), evidence: out.replace(root, '') });
  console.log(`${s.id} [${profile}] → ${verdict.verdict}: ${verdict.reason} (${actions} действий, ${results.at(-1).seconds} с)`);
  writeFileSync(join(root, 'runs', runId, 'gemma', `results-${profile}.json`), JSON.stringify({ model: process.env.LLM_MODEL, profile, results }, null, 1));
}
