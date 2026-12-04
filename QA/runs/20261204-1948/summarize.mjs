// Сводка прогонов Playwright по сценариям и профилям.
//   node summarize.mjs explore-ios.json explore-android.json [rerun-*.json …]
// Печатает таблицу и пишет status.json: для каждого сценария и профиля — исходы всех прогонов по порядку.
import { readFileSync, writeFileSync } from 'fs';

const dir = new URL('.', import.meta.url).pathname;
const strip = (s) => String(s || '').replace(/\x1b\[[0-9;]*m/g, '');
const status = {}; // id → profile → [{ run, status, seconds, error, dir }]

for (const file of process.argv.slice(2)) {
  let json;
  try { json = JSON.parse(readFileSync(dir + file, 'utf8')); } catch (e) { console.error(`не читается ${file}: ${e.message}`); continue; }
  const walk = (suite) => {
    for (const spec of suite.specs || []) {
      const id = spec.title.split(':')[0];
      for (const t of spec.tests || []) {
        for (const r of t.results || []) {
          const shot = (r.attachments || []).find((a) => a.name === 'screen');
          ((status[id] ??= {})[t.projectName] ??= []).push({
            run: file.replace('.json', ''),
            status: r.status,
            seconds: Math.round(r.duration / 1000),
            error: r.error ? strip(r.error.message).split('\n').filter(Boolean).slice(0, 4).join(' | ').slice(0, 400) : undefined,
            line: r.errorLocation ? r.errorLocation.line : undefined,
            dir: shot ? shot.path.replace(/\/(attachments|steps)\/[^/]+$/, '').replace(/^.*\/runs\//, 'runs/') : undefined
          });
        }
      }
    }
    (suite.suites || []).forEach(walk);
  };
  json.suites.forEach(walk);
}

writeFileSync(dir + 'status.json', JSON.stringify(status, null, 1));
const count = {};
for (const [id, profiles] of Object.entries(status)) {
  for (const [profile, runs] of Object.entries(profiles)) {
    const last = runs.at(-1);
    count[last.status] = (count[last.status] || 0) + 1;
    if (last.status !== 'passed' && last.status !== 'skipped') console.log(`${id} [${profile}] ${runs.map((r) => r.status).join(' → ')} :${last.line || ''} ${last.error || ''}\n`);
  }
}
console.log('итого по последнему прогону:', JSON.stringify(count));
