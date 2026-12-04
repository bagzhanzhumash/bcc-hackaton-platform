// Собирает report.json и report.md из сценариев, прогонов Playwright и описаний багов.
//   node build-report.mjs
// Входные файлы рядом: scenarios.json, runs.json (какие файлы результатов в каком порядке и какие прогоны
// не считаются, потому что ошибка была в тесте или стенде), bugs.json (тексты багов), notes.json (замечания, непокрытое).
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs';

const dir = new URL('.', import.meta.url).pathname;
const root = new URL('../..', import.meta.url).pathname;
const read = (f) => JSON.parse(readFileSync(dir + f, 'utf8'));
const strip = (s) => String(s || '').replace(/\x1b\[[0-9;]*m/g, '');
const { scenarios, runId, target, profiles } = read('scenarios.json');
const plan = read('runs.json'); // { exploration: [files], tests: [files], invalid: { file: { id: reason } }, blockedPatterns: [..] }
const bugs = read('bugs.json');
const notes = read('notes.json');
const PROFILES = ['ios', 'android'];

// Все результаты одного файла: id → profile → [result]
function load(file) {
  const out = {};
  if (!existsSync(dir + file)) return out;
  const walk = (suite) => {
    for (const spec of suite.specs || []) {
      const id = spec.title.split(':')[0];
      for (const t of spec.tests || []) for (const r of t.results || []) {
        const shot = (r.attachments || []).find((a) => a.name === 'screen');
        ((out[id] ??= {})[t.projectName] ??= []).push({
          file: file.replace('.json', ''),
          status: r.status,
          seconds: Math.round(r.duration / 1000),
          error: r.error ? strip(r.error.message).split('\n').filter(Boolean).slice(0, 3).join(' | ').slice(0, 300) : undefined,
          dir: shot ? shot.path.replace(/\/(attachments|steps)\/[^/]+$/, '').replace(/^.*\/(runs\/)/, '$1') : undefined
        });
      }
    }
    (suite.suites || []).forEach(walk);
  };
  read(file).suites.forEach(walk);
  return out;
}

const isBlocked = (r) => r.status !== 'passed' && plan.blockedPatterns.some((p) => (r.error || '').includes(p));
const exploration = plan.exploration.map((f) => [f.replace('.json', ''), load(f)]);
const tests = plan.tests.map((f) => load(f));

// Улики одного прогона: скриншот шага, на котором сценарий остановился, видео и время на нём, журналы.
function evidence(run) {
  if (!run || !run.dir || !existsSync(root + run.dir)) return undefined;
  const d = root + run.dir;
  const steps = existsSync(`${d}/steps`) ? readdirSync(`${d}/steps`).sort() : [];
  const last = steps.includes('final.png') ? 'final.png' : steps.at(-1);
  const video = existsSync(`${d}/video`) ? readdirSync(`${d}/video`).find((f) => f.endsWith('.webm')) : undefined;
  let videoSecond;
  if (video && last) videoSecond = Math.max(0, Math.round((statSync(`${d}/steps/${last}`).mtimeMs - statSync(`${d}/video/${video}`).birthtimeMs) / 1000));
  const consoleErrors = existsSync(`${d}/console.json`) ? JSON.parse(readFileSync(`${d}/console.json`, 'utf8')).filter((c) => c.type !== 'warning').map((c) => c.text.replace(/\s+/g, ' ').replace(/ at (new |Object\.|http).*$/, '').slice(0, 220)) : [];
  return {
    screenshot: last ? `${run.dir}/steps/${last}` : undefined,
    steps: steps.filter((s) => s !== 'final.png').map((s) => `${run.dir}/steps/${s}`),
    video: video ? `${run.dir}/video/${video}` : undefined,
    videoSecond,
    hostLog: existsSync(`${d}/host-log.json`) ? `${run.dir}/host-log.json` : undefined,
    console: `${run.dir}/console.json`,
    consoleErrors: [...new Set(consoleErrors)].slice(0, 4)
  };
}

const rows = [];
for (const s of scenarios) {
  for (const profile of PROFILES) {
    if (s.profile !== 'both' && s.profile !== profile) continue;
    // Прогоны по порядку, без тех, где ошибка была в тесте или стенде.
    const runs = [];
    for (const [name, data] of exploration) for (const r of (data[s.id] || {})[profile] || []) {
      if (r.status === 'skipped') continue;
      const invalid = (plan.invalid[name] || {})[s.id];
      runs.push({ ...r, invalid: invalid || undefined });
    }
    const valid = runs.filter((r) => !r.invalid);
    const real = valid.filter((r) => !isBlocked(r));
    let verdict, reason;
    if (!valid.length) { verdict = 'blocked'; reason = 'сценарий не запускался в зачётном прогоне'; }
    else if (!real.length) { verdict = 'blocked'; reason = valid.at(-1).error; }
    else if (real.every((r) => r.status === 'passed')) verdict = 'pass';
    else if (real.at(-1).status === 'passed') { verdict = 'flaky'; reason = real.find((r) => r.status !== 'passed').error; }
    else if (real.filter((r) => r.status !== 'passed').length >= 2) { verdict = 'fail'; reason = real.at(-1).error; }
    else { verdict = 'fail-unconfirmed'; reason = real.at(-1).error; } // упал один раз, повторного прогона ещё не было
    const testRuns = tests.flatMap((t) => (t[s.id] || {})[profile] || []).filter((r) => r.status !== 'skipped');
    rows.push({
      id: s.id, title: s.title, priority: s.priority, profile, host: s.host, verdict, reason,
      runs: runs.map(({ file, status, seconds, error, dir, invalid }) => ({ run: file, status, seconds, error, evidence: dir, notCounted: invalid })),
      evidence: evidence(real.at(-1) || valid.at(-1)),
      firstRunEvidence: verdict === 'flaky' ? evidence(real.find((r) => r.status !== 'passed')) : undefined,
      test: verdict === 'pass' ? { file: `tests/e2e/${s.id}.spec.mjs`, runs: testRuns.map((r) => r.status), stable: testRuns.length >= 1 && testRuns.every((r) => r.status === 'passed') } : undefined
    });
  }
}

const by = (v) => rows.filter((r) => r.verdict === v);
const scenarioVerdict = (id) => {
  const v = rows.filter((r) => r.id === id).map((r) => r.verdict);
  return v.includes('fail') ? 'fail' : v.includes('fail-unconfirmed') ? 'fail-unconfirmed' : v.includes('flaky') ? 'flaky' : v.includes('blocked') ? 'blocked' : 'pass';
};
const ids = scenarios.map((s) => s.id);
const counts = {
  scenarios: ids.length,
  scenarioRuns: rows.length,
  passed: ids.filter((i) => scenarioVerdict(i) === 'pass').length,
  failed: ids.filter((i) => scenarioVerdict(i) === 'fail').length,
  failedUnconfirmed: ids.filter((i) => scenarioVerdict(i) === 'fail-unconfirmed').length,
  flaky: ids.filter((i) => scenarioVerdict(i) === 'flaky').length,
  blocked: ids.filter((i) => scenarioVerdict(i) === 'blocked').length,
  testsWritten: ids.filter((i) => scenarioVerdict(i) === 'pass').length,
  testsStable: ids.filter((i) => scenarioVerdict(i) === 'pass' && rows.filter((r) => r.id === i).every((r) => r.test && r.test.stable)).length
};

for (const b of bugs) {
  b.profiles = [...new Set(rows.filter((r) => b.scenarios.includes(r.id) && r.verdict === 'fail').map((r) => r.profile))];
  b.evidence = rows.filter((r) => b.scenarios.includes(r.id) && (r.verdict === 'fail' || r.verdict === 'flaky')).map((r) => ({ scenario: r.id, profile: r.profile, ...r.evidence, runs: r.runs.filter((x) => !x.notCounted).map((x) => `${x.run}: ${x.status}`) }));
}
const unexplained = rows.filter((r) => ['fail', 'fail-unconfirmed', 'flaky'].includes(r.verdict) && !bugs.some((b) => b.scenarios.includes(r.id)));

const report = { runId, target, profiles, generatedAt: new Date().toISOString(), verdict: notes.verdict, counts, bugs, results: rows, observations: notes.observations, notCovered: notes.notCovered, environment: notes.environment, gemma: existsSync(dir + 'gemma/results-ios.json') ? read('gemma/results-ios.json') : undefined };
writeFileSync(dir + 'report.json', JSON.stringify(report, null, 1));

// ---------- Markdown ----------
const sev = { critical: 'критический', high: 'высокий', medium: 'средний', low: 'низкий' };
const prof = (p) => (p.length === 2 ? 'iOS и Android' : p[0] === 'ios' ? 'iOS' : p[0] === 'android' ? 'Android' : '—');
const md = [];
md.push(`# Preflight: отчёт о проверке мини-приложения`, '');
md.push(`Прогон ${runId}. Цель: ${target}. Профили: iOS — ${profiles.ios}; Android — ${profiles.android}. Проверка шла в симуляторе BCCGalaxy с фальшивым хостом супераппа, не на телефоне.`, '');
md.push(`## Вердикт`, '', notes.verdict, '');
md.push(`| Показатель | Число |`, `|---|---|`, `| Сценариев в списке | ${counts.scenarios} |`, `| Запусков сценариев (сценарий × профиль) | ${counts.scenarioRuns} |`, `| Прошли | ${counts.passed} |`, `| Упали | ${counts.failed} |`, `| Нестабильные | ${counts.flaky} |`, `| Заблокированы | ${counts.blocked} |`, `| Тестов написано | ${counts.testsWritten} |`, `| Из них прошли оба запуска на каждом профиле: исследовательский и контрольный | ${counts.testsStable} |`, '');
if (counts.failedUnconfirmed) md.push(`Ещё ${counts.failedUnconfirmed} сценариев упали один раз и ждут повторного запуска.`, '');
md.push(`## Баги`, '');
bugs.forEach((b, i) => {
  md.push(`### ${i + 1}. ${b.title}`, '');
  md.push(`- Серьёзность: ${sev[b.severity]}. Профиль: ${prof(b.profiles)}. Сценарии: ${b.scenarios.join(', ')}.`);
  md.push(`- Ответы фальшивого хоста: ${b.host}`, '', `Шаги:`, '');
  b.steps.forEach((s, n) => md.push(`${n + 1}. ${s}`));
  md.push('', `Ожидалось: ${b.expected}`, '', `На деле: ${b.actual}`, '', `Улики:`, '');
  for (const e of b.evidence) md.push(`- ${e.scenario}, ${e.profile === 'ios' ? 'iOS' : 'Android'} (${e.runs.join('; ')}): скриншот \`${e.screenshot}\`; видео \`${e.video}\`, около ${e.videoSecond}-й секунды; журнал хоста \`${e.hostLog}\`; консоль \`${e.console}\`${e.consoleErrors.length ? ` — ${e.consoleErrors.map((c) => `«${c}»`).join('; ')}` : ' — ошибок нет'}.`);
  md.push('', `Тест-воспроизведение: ${b.scenarios.map((id) => `\`tests/known-bugs/${id}.spec.mjs\``).join(', ')}.`);
  md.push('', `Вероятная причина (предположение): ${b.cause}`, '');
  if (b.note) md.push(b.note, '');
});
md.push(`## Прошедшие сценарии и их тесты`, '', notes.testsIntro, '', `| Сценарий | Что проверяет | Приоритет | Профили | Тест | Контрольный запуск |`, `|---|---|---|---|---|---|`);
for (const s of scenarios) {
  if (scenarioVerdict(s.id) !== 'pass') continue;
  const r = rows.filter((x) => x.id === s.id);
  md.push(`| ${s.id} | ${s.title} | ${sev[s.priority]} | ${prof(r.map((x) => x.profile))} | \`tests/e2e/${s.id}.spec.mjs\` | ${r.every((x) => x.test.stable) ? 'прошёл' : r.some((x) => x.test.runs.length) ? `не прошёл: ${r.map((x) => `${x.profile} ${x.test.runs.join('/') || 'нет'}`).join(', ')}` : 'ещё не запускался'} |`);
}
md.push('');
md.push(`## Нестабильные и заблокированные`, '');
const fb = rows.filter((r) => r.verdict === 'flaky' || r.verdict === 'blocked');
if (!fb.length) md.push('Таких сценариев нет.', '');
for (const r of fb) md.push(`- ${r.id}, ${r.profile}: ${r.verdict === 'flaky' ? 'нестабильный' : 'заблокирован'} — ${r.reason}. Прогоны: ${r.runs.map((x) => `${x.run} ${x.status}`).join('; ')}.`);
md.push('');
if (unexplained.length) md.push(`## Упавшие сценарии без описания бага`, '', ...unexplained.map((r) => `- ${r.id}, ${r.profile}: ${r.reason}`), '');
md.push(`## Замечания вне сценариев`, '', ...notes.observations.map((o) => `- ${o}`), '');
if (report.gemma) {
  md.push(`## Прогон агентом pi с моделью ${report.gemma.model}`, '', notes.gemmaIntro, '', `| Сценарий | Итог модели | Итог Playwright | Что написала модель | Действий | Улики |`, `|---|---|---|---|---|---|`);
  for (const g of report.gemma.results) md.push(`| ${g.id} | ${g.verdict} | ${scenarioVerdict(g.id)} | ${String(g.reason || '').replace(/\|/g, '/').slice(0, 220)} | ${g.toolCalls} | \`${g.evidence}\` |`);
  md.push('');
}
md.push(`## Что не покрыто`, '', ...notes.notCovered.map((o) => `- ${o}`), '');
md.push(`## Стенд`, '', ...notes.environment.map((o) => `- ${o}`), '');
writeFileSync(dir + 'report.md', md.join('\n'));
console.log(JSON.stringify(counts), '| без описания бага:', unexplained.map((r) => `${r.id}/${r.profile}`).join(', ') || 'нет');
