// HTML-отчёт: один самодостаточный файл. Для оператора и для скриншотов в презентацию.
import type { Finding, ScanResult, Severity } from '../types';
import type { Workspace } from '../workspace';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const SEV_RU: Record<Severity, string> = {
  critical: 'Критично',
  high: 'Высокий',
  medium: 'Средний',
  low: 'Низкий',
  info: 'Инфо'
};

const CAT_RU: Record<string, string> = {
  business_logic: 'Бизнес-логика',
  auth: 'Доступ',
  injection: 'Инъекции',
  secrets: 'Секреты',
  privacy: 'Персональные данные',
  platform: 'Правила площадки',
  config: 'Конфигурация'
};

const WHO_RU: Record<string, string> = {
  rules: 'Правила',
  deepseek: 'DeepSeek',
  claude: 'Claude',
  'deepseek-review': 'DeepSeek-проверка'
};

const VERDICT_RU: Record<string, string> = {
  confirmed: 'подтверждено',
  rejected: 'отклонено проверяющим',
  uncertain: 'под вопросом',
  unverified: 'без LLM-проверки'
};

function sec(ms: number) {
  return ms < 1000 ? `${ms} мс` : `${(ms / 1000).toFixed(1)} с`;
}

function codeBlock(ws: Workspace, f: Finding): string {
  if (!ws.has(f.file)) return '';
  const all = ws.lines(f.file);
  const from = Math.max(1, f.line - 3);
  const to = Math.min(all.length, f.line + 3);
  const rows: string[] = [];
  for (let i = from; i <= to; i++) {
    rows.push(
      `<div class="ln${i === f.line ? ' hit' : ''}"><span class="no">${i}</span><span class="tx">${esc(all[i - 1] ?? '') || ' '}</span></div>`
    );
  }
  return `<div class="code"><div class="code-h">${esc(f.file)}</div>${rows.join('')}</div>`;
}

function gauge(score: number): string {
  const r = 52;
  const c = 2 * Math.PI * r;
  const off = c * (1 - score / 100);
  const color = score >= 60 ? 'var(--crit)' : score >= 25 ? 'var(--med)' : 'var(--ok)';
  return `<svg viewBox="0 0 120 120" class="gauge" role="img" aria-label="Риск ${score} из 100">
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--line)" stroke-width="12"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 60 60)"/>
    <text x="60" y="58" text-anchor="middle" class="g-num">${score}</text>
    <text x="60" y="78" text-anchor="middle" class="g-cap">из 100</text>
  </svg>`;
}

export function renderHtml(r: ScanResult, ws: Workspace): string {
  const live = r.findings.filter((f) => f.verdict !== 'rejected');
  const bySev = (s: Severity) => live.filter((f) => f.severity === s).length;
  const orchestratorLabel = r.engine.orchestrator === 'claude' ? 'Claude' : r.engine.orchestrator === 'deepseek' ? 'DeepSeek (Claude недоступен)' : '—';

  const findingCards = r.findings
    .map((f) => {
      const badges = f.confirmed_by.map((w) => `<span class="who who-${esc(w)}">${esc(WHO_RU[w] || w)}</span>`).join('');
      const attention = f.needs_attention ? `<span class="flag">Требует внимания</span>` : '';
      const related = f.related.length
        ? `<div class="rel">Связано: ${f.related.map((x) => `<code>${esc(x.file)}:${x.line}</code>`).join(' ')}</div>`
        : '';
      const note = f.verifier_note ? `<div class="note"><b>Проверяющий:</b> ${esc(f.verifier_note)}</div>` : '';
      return `<article class="f sev-${f.severity}${f.verdict === 'rejected' ? ' dim' : ''}">
        <header>
          <span class="chip chip-${f.severity}">${SEV_RU[f.severity]}</span>
          <span class="fid">${esc(f.id)}</span>
          <h3>${esc(f.title)}</h3>
        </header>
        <div class="meta">
          <code>${esc(f.file)}:${f.line}</code>
          <span>${esc(CAT_RU[f.category] || f.category)}</span>
          <span>${f.side === 'server' ? 'Сервер' : 'Мини-апп'}</span>
          <span class="rid">${esc(f.rule_id)}</span>
          <span class="verdict v-${f.verdict}">${esc(VERDICT_RU[f.verdict] || f.verdict)}</span>
        </div>
        <div class="badges">${badges}${attention}</div>
        ${codeBlock(ws, f)}
        <p class="impact"><b>Последствие.</b> ${esc(f.impact)}</p>
        <p class="fix"><b>Исправление.</b> ${esc(f.fix)}</p>
        ${related}${note}
      </article>`;
    })
    .join('\n');

  const stages = r.pipeline
    .map(
      (s, i) => `<li><span class="st-n">${i + 1}</span><div><b>${esc(s.title)}</b><span>${esc(s.note)}</span></div><em>${sec(s.ms)}</em></li>`
    )
    .join('');

  const metric = r.metric
    ? `<section class="card">
        <h2>Метрика на тестовом стенде</h2>
        <p class="lead">Заложено <b>${r.metric.planted}</b> уязвимостей, найдено <b>${r.metric.found}</b> (${r.metric.recall}%). Находок сверх заложенного: ${r.metric.extra} — их оценивает оператор.</p>
        <table class="tbl">
          <thead><tr><th>ID</th><th>Заложенная уязвимость</th><th>Уровень</th><th>Кто нашёл</th><th></th></tr></thead>
          <tbody>${r.metric.rows
            .map(
              (m) => `<tr class="${m.found ? '' : 'miss'}"><td>${esc(m.id)}</td><td>${esc(m.title)}</td>
              <td><span class="chip chip-${m.severity}">${SEV_RU[m.severity]}</span></td>
              <td>${m.by.map((w) => `<span class="who who-${esc(w)}">${esc(WHO_RU[w] || w)}</span>`).join('') || '—'}</td>
              <td class="mk">${m.found ? '✓' : '✗'}</td></tr>`
            )
            .join('')}</tbody>
        </table>
      </section>`
    : '';

  const hunters = r.hunters.length
    ? `<section class="card">
        <h2>Работа агентов</h2>
        <div class="hunters">${r.hunters
          .map(
            (h) => `<div class="h">
            <div class="h-top"><b>${esc(h.task_id)} · ${esc(h.title)}</b><span class="tag">${esc(h.checklist)}</span></div>
            <div class="h-stats">${h.steps} шагов · ${h.tool_calls.length} вызовов инструментов · находок: ${h.reported}${h.evidence_rejected ? ` · отклонено сверкой цитат: ${h.evidence_rejected}` : ''}</div>
            <div class="calls">${h.tool_calls
              .slice(0, 14)
              .map((c) => `<span class="call"><i>${esc(c.tool)}</i> ${esc(c.arg)}</span>`)
              .join('')}${h.tool_calls.length > 14 ? `<span class="call">… ещё ${h.tool_calls.length - 14}</span>` : ''}</div>
            ${h.error ? `<div class="err">Ошибка: ${esc(h.error)}</div>` : ''}
          </div>`
          )
          .join('')}</div>
      </section>`
    : '';

  const inv = r.inventory;
  const s = r.stats;
  const funnel =
    r.engine.mode === 'full'
      ? `<div class="funnel">
          <div><b>${s.rule_hits}</b><span>срабатываний правил</span></div>
          <div><b>${s.agent_candidates}</b><span>находок агентов</span></div>
          <div><b>${s.evidence_rejected}</b><span>отброшено сверкой цитат</span></div>
          <div><b>${s.merged}</b><span>склеено дублей</span></div>
          <div><b>${s.verifier_confirmed}</b><span>подтверждено проверяющим</span></div>
          <div><b>${s.verifier_rejected}</b><span>отклонено проверяющим</span></div>
        </div>`
      : `<div class="funnel"><div><b>${s.rule_hits}</b><span>срабатываний правил</span></div><div><b>—</b><span>агенты выключены</span></div></div>`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Отчёт проверки · ${esc(r.submission.app_name || r.app_id)} ${esc(r.version)}</title>
<style>
:root{--bg:#f3f5f8;--card:#fff;--ink:#121826;--muted:#5b6475;--line:#e3e7ee;--accent:#0b7a5a;--accent-2:#e7f5f0;
--crit:#c62828;--high:#e8590c;--med:#d4a106;--low:#2f6fde;--info:#8a94a6;--ok:#14915f;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
@media (prefers-color-scheme:dark){:root{--bg:#0e1218;--card:#161c25;--ink:#e8edf5;--muted:#9aa4b5;--line:#273041;--accent-2:#12302a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 -apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:28px 20px 60px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.brand{font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--accent)}
h1{margin:4px 0 6px;font-size:28px;line-height:1.2}
.sub{color:var(--muted);font-size:14px}.sub code{font-family:var(--mono);font-size:12px}
.grid{display:grid;grid-template-columns:260px 1fr;gap:16px;margin-bottom:16px}
@media (max-width:820px){.grid{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px}
.card h2{margin:0 0 12px;font-size:18px}
.risk{display:flex;flex-direction:column;align-items:center;gap:10px}
.gauge{width:150px;height:150px}.g-num{font-size:34px;font-weight:700;fill:var(--ink)}.g-cap{font-size:11px;fill:var(--muted)}
.hint{padding:6px 14px;border-radius:999px;font-weight:600;font-size:14px}
.hint.rework{background:#fde8e8;color:var(--crit)}.hint.approve{background:var(--accent-2);color:var(--ok)}
.sevs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
.sev{border-radius:12px;padding:12px;border:1px solid var(--line)}.sev b{display:block;font-size:26px;line-height:1.1}.sev span{font-size:13px;color:var(--muted)}
.sev.c b{color:var(--crit)}.sev.h b{color:var(--high)}.sev.m b{color:var(--med)}.sev.l b{color:var(--low)}
.engine{display:flex;gap:18px;flex-wrap:wrap;font-size:13px;color:var(--muted)}.engine b{color:var(--ink);font-weight:600}
.funnel{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:14px}
@media (max-width:820px){.funnel{grid-template-columns:repeat(3,1fr)}}
.funnel div{background:var(--bg);border-radius:10px;padding:10px}.funnel b{display:block;font-size:20px}.funnel span{font-size:12px;color:var(--muted)}
.stages{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.stages li{display:grid;grid-template-columns:28px 1fr auto;gap:12px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:10px}
.stages .st-n{width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;display:grid;place-items:center;font-size:13px;font-weight:700}
.stages div{display:flex;flex-direction:column}.stages div span{font-size:13px;color:var(--muted)}.stages em{font-style:normal;color:var(--muted);font-size:13px}
.f{background:var(--card);border:1px solid var(--line);border-left:5px solid var(--info);border-radius:14px;padding:16px 18px;margin-bottom:12px}
.f.sev-critical{border-left-color:var(--crit)}.f.sev-high{border-left-color:var(--high)}.f.sev-medium{border-left-color:var(--med)}.f.sev-low{border-left-color:var(--low)}
.f.dim{opacity:.55}
.f header{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.f h3{margin:0;font-size:17px}
.fid{font-family:var(--mono);font-size:12px;color:var(--muted)}
.chip{font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;color:#fff;white-space:nowrap}
.chip-critical{background:var(--crit)}.chip-high{background:var(--high)}.chip-medium{background:var(--med)}.chip-low{background:var(--low)}.chip-info{background:var(--info)}
.meta{display:flex;gap:12px;flex-wrap:wrap;font-size:13px;color:var(--muted);margin:8px 0}.meta code{font-family:var(--mono);color:var(--ink)}
.rid{font-family:var(--mono);font-size:12px}.verdict{font-weight:600}.v-confirmed{color:var(--ok)}.v-rejected{color:var(--crit)}.v-uncertain{color:var(--med)}
.badges{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
.who{font-size:12px;padding:2px 8px;border-radius:6px;background:var(--bg);border:1px solid var(--line);margin-right:4px}
.who-claude{background:#f6efe7;border-color:#e2c9ac;color:#7a4a17}.who-deepseek{background:#e9effd;border-color:#bccdf5;color:#2448a8}.who-rules{background:var(--accent-2);border-color:#a9d9c7;color:var(--accent)}
.flag{font-size:12px;padding:2px 8px;border-radius:6px;background:#fff4d6;color:#8a6100;border:1px solid #f1d58a}
.code{font-family:var(--mono);font-size:12.5px;background:#0f1520;color:#d7deea;border-radius:10px;overflow:auto;margin:6px 0 10px}
.code-h{padding:6px 12px;color:#8a96aa;border-bottom:1px solid #222c3b;font-size:12px}
.ln{display:flex;white-space:pre}.ln .no{width:44px;flex:none;text-align:right;padding-right:12px;color:#5d6a80;user-select:none}.ln .tx{padding-right:12px}
.ln.hit{background:rgba(232,89,12,.22)}.ln.hit .no{color:#ffb38a}
.impact,.fix{margin:6px 0;font-size:14px}.rel,.note{font-size:13px;color:var(--muted);margin-top:6px}.rel code{font-family:var(--mono);font-size:12px}
.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl th,.tbl td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}
.tbl th{font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.tbl tr.miss td{color:var(--crit)}.mk{font-weight:700;font-size:16px}
.lead{margin:0 0 12px}
.hunters{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}@media (max-width:820px){.hunters{grid-template-columns:1fr}}
.h{border:1px solid var(--line);border-radius:12px;padding:12px}.h-top{display:flex;justify-content:space-between;gap:8px}
.tag{font-size:12px;font-family:var(--mono);color:var(--accent)}.h-stats{font-size:13px;color:var(--muted);margin:4px 0 8px}
.calls{display:flex;flex-wrap:wrap;gap:4px}.call{font-family:var(--mono);font-size:11px;background:var(--bg);border-radius:6px;padding:2px 6px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.call i{font-style:normal;color:var(--accent);font-weight:600}.err{color:var(--crit);font-size:13px;margin-top:6px}
.inv{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;font-size:14px}@media (max-width:820px){.inv{grid-template-columns:1fr}}
.inv h4{margin:0 0 6px;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.pill{display:inline-block;font-family:var(--mono);font-size:12px;padding:2px 8px;border-radius:6px;background:var(--bg);margin:0 4px 4px 0}
.pill.bad{background:#fde8e8;color:var(--crit)}
.foot{color:var(--muted);font-size:12px;margin-top:24px}
</style>
</head>
<body><div class="wrap">
  <div class="top">
    <div>
      <div class="brand">Шлюз безопасности мини-аппов · BCC</div>
      <h1>${esc(r.submission.app_name || r.app_id)} <span style="color:var(--muted);font-weight:500">${esc(r.version)}</span></h1>
      <div class="sub">${esc(r.submission.partner || '')}${r.submission.application_id ? ' · заявка ' + esc(r.submission.application_id) : ''} · <code>${esc(r.app_id)}</code></div>
      <div class="sub">Проверка <code>${esc(r.scan_id)}</code> · ${esc(new Date(r.finished_at).toLocaleString('ru-RU'))} · пакет <code>${esc(r.version_hash.slice(0, 19))}…</code></div>
    </div>
  </div>

  <div class="grid">
    <section class="card risk">
      ${gauge(r.risk_score)}
      <div class="hint ${r.verdict_hint}">${r.verdict_hint === 'rework' ? 'Рекомендация: на доработку' : 'Рекомендация: одобрить'}</div>
      <div class="sub" style="text-align:center">Решение принимает оператор</div>
    </section>
    <section class="card">
      <div class="sevs">
        <div class="sev c"><b>${bySev('critical')}</b><span>Критично</span></div>
        <div class="sev h"><b>${bySev('high')}</b><span>Высокий</span></div>
        <div class="sev m"><b>${bySev('medium')}</b><span>Средний</span></div>
        <div class="sev l"><b>${bySev('low')}</b><span>Низкий</span></div>
      </div>
      <div class="engine">
        <span>Оркестратор: <b>${esc(orchestratorLabel)}</b></span>
        <span>Рабочие агенты: <b>${esc(r.engine.workers)}</b></span>
        <span>Правила: <b>${esc(r.engine.rules_version)}</b></span>
        <span>Вызовов LLM: <b>${r.usage.llm_calls}</b></span>
        <span>Токены: <b>${(r.usage.deepseek_input + r.usage.deepseek_output + r.usage.claude_input + r.usage.claude_output).toLocaleString('ru-RU')}</b></span>
      </div>
      ${funnel}
    </section>
  </div>

  ${metric}

  <section class="card">
    <h2>Ход проверки</h2>
    <ol class="stages">${stages}</ol>
  </section>

  <h2 style="margin:24px 0 12px">Находки · ${live.length}</h2>
  ${findingCards || '<div class="card">Находок нет.</div>'}

  ${hunters}

  <section class="card">
    <h2>Паспорт мини-аппа</h2>
    <div class="inv">
      <div><h4>Страницы · ${inv.pages}</h4>${inv.page_list.map((p) => `<span class="pill">${esc(p)}</span>`).join('')}</div>
      <div><h4>Домены</h4>${inv.domains.map((d) => `<span class="pill${inv.undeclared_domains.includes(d) ? ' bad' : ''}">${esc(d)}</span>`).join('') || '—'}</div>
      <div><h4>Вызовы my.*</h4>${inv.my_apis.map((d) => `<span class="pill">my.${esc(d)}</span>`).join('') || '—'}</div>
      <div><h4>Мосты платформы</h4>${inv.bridges.map((d) => `<span class="pill">${esc(d)}</span>`).join('') || '—'}</div>
    </div>
    <h4 style="margin:16px 0 6px;font-size:13px;color:var(--muted);text-transform:uppercase">Эндпоинты сервера · ${inv.server_endpoints}</h4>
    <table class="tbl"><tbody>${inv.endpoints
      .map((e) => `<tr><td><b>${esc(e.method)}</b></td><td><code>${esc(e.path)}</code></td><td><code>${esc(e.file)}:${e.line}</code></td></tr>`)
      .join('')}</tbody></table>
    <p class="sub" style="margin-top:10px">${inv.files} файлов · ${inv.lines.toLocaleString('ru-RU')} строк · мини-апп ${inv.size_kb} КБ</p>
  </section>

  <div class="foot">Находки без дословной цитаты из кода отбрасываются движком до оператора. Код партнёра обрабатывается как недоверенные данные: у агентов только чтение файлов, без shell, сети и ключей.</div>
</div></body></html>`;
}
