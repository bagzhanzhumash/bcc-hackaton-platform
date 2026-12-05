'use strict';
// BCC SecGate operator UI. No build step, no dependencies. Everything that comes from the server is escaped (esc):
// target responses, partner code and model output may contain anything.

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) =>
  String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = $('#app');

const S = {
  overview: null,
  scans: [],
  scanApp: {},
  scope: localStorage.getItem('sg-scope') || '',
  scanId: null,
  chatMode: false,
  tab: 'sessions',
  feed: [],
  feedAfter: 0,
  feedFilter: 'main',
  detail: null,
  traffic: [],
  trafficFilter: 'all',
  audit: [],
  findFilter: 'all',
  open: new Set(),
  timer: null,
  draftNote: null,
  lastStatus: null,
  pendingSess: null,
  notif: null,
  sess: { list: [], meta: null, sel: null, msgs: [], after: 0, open: new Set(), waiting: false, renderedKey: '' },
  tasks: { q: '', st: 'all' },
  gfind: { q: '', sev: 'all', ev: 'all', rows: [] },
  gtraffic: { q: '', f: 'all', rows: [], totals: {} },
  tools: { q: '', name: '', rows: [], stats: [] },
  llm: { q: '', role: 'all', rows: [] },
  browser: { q: '', rows: [], sel: null, view: 'response' },
  ws: { scan: null, files: [], path: null, q: '', findings: [] },
  skills: { sel: null, q: '', list: [], creating: false },
  settings: null
};

const ROLES = {
  planner: { n: 'Planner', c: '#427ee1', i: 'P' },
  skeptic: { n: 'Skeptic', c: '#7a5cc4', i: 'S' },
  orchestrator: { n: 'Orchestrator', c: '#47484c', i: 'O' },
  worker: { n: 'Worker', c: '#00986b', i: 'W' },
  verifier: { n: 'Verifier', c: '#0f7552', i: 'V' },
  'scope-proxy': { n: 'Boundary', c: '#d0582a', i: 'B' },
  rules: { n: 'Platform rules', c: '#7f8085', i: '≡' },
  system: { n: 'System', c: '#9d9ea3', i: '•' },
  operator: { n: 'Operator', c: '#a27827', i: 'Op' }
};
const STATUS = { running: 'Running', awaiting_decision: 'Needs decision', approved: 'Approved', rework: 'Rework', failed: 'Failed', queued: 'Queued' };
const SESS_STATUS = { running: 'running', done: 'done', gave_up: 'not confirmed', failed: 'failed', skipped: 'skipped' };
const STAGE = {
  planning: 'planner is writing hypotheses',
  skeptic: 'skeptic is filtering hypotheses',
  execution: 'workers are attacking the sandbox, verifier replays',
  report: 'building the report',
  decision: 'waiting for the operator'
};
const SEV = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
const SEV_COLOR = { critical: 'var(--crit)', high: 'var(--high)', medium: 'var(--med)', low: 'var(--low)', info: 'var(--faint)' };
const CAT = {
  business_logic: 'business logic',
  auth: 'auth & access',
  injection: 'injection',
  secrets: 'secrets',
  privacy: 'personal data',
  platform: 'platform',
  config: 'configuration',
  supply_chain: 'dependencies'
};
const AGENT_ROLES = [
  ['root', 'Root agent'],
  ['planner', 'Planner'],
  ['skeptic', 'Skeptic'],
  ['worker', 'Worker'],
  ['reviewer', 'Code reviewer']
];
const ROLE_INFO = {
  root: 'Owns the task. Sees only subagent summaries and shared facts, never their transcripts. Answers the operator and can launch a second wave.',
  planner: 'Turns platform rules, code and memory into hypotheses: endpoint × attack class.',
  skeptic: 'Kills weak hypotheses before any tokens are spent on them.',
  worker: 'One hypothesis each. Attacks the sandboxed backend through the scope proxy and submits a replayable PoC.',
  reviewer: 'Reads the package code when the backend is not in the sandbox; every quote is checked against the file.'
};
const TOOL_INFO = {
  http_request: 'HTTP request to the target through the scope proxy. Anything outside the scope is blocked and logged.',
  shell: 'Sandboxed shell with no OS and no network: encoding, hashing, text helpers.',
  skill_load: 'Loads a skill body by name. Only the index sits in the prompt — bodies load on demand.',
  facts_search: 'Searches facts that other agents of this task already found, before re-doing recon.',
  fact_save: 'Shares one verified fact with the other agents of this task.',
  ctx_get: 'Returns the full text of a compacted tool result from the agent’s own history.',
  mem_search: 'Vector search over the memory of past scans.',
  board_note: 'Adds a short note to the agent’s hypothesis on the board.',
  submit_poc: 'Submits a proof of concept. It is replayed immediately and must pass its own checks.',
  give_up: 'Closes the hypothesis as not confirmed, with a reason.',
  read_file: 'Reads a file from the partner package.',
  list_files: 'Lists files in the partner package.',
  grep: 'Searches the partner package by regex.',
  report_finding: 'Reports a code finding with an exact quote; the quote is verified against the file.'
};
const ACTOR = { 'цель': 'target', 'агент': 'agent' };

// ---------- icons (outline, lucide-like) ----------
const P = {
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5l3 3 5.8-5.8a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.3 2.3 4.7-4.9"/>',
  x: '<circle cx="12" cy="12" r="8.5"/><path d="m9.2 9.2 5.6 5.6m0-5.6-5.6 5.6"/>',
  minus: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h7"/>',
  pause: '<circle cx="12" cy="12" r="8.5"/><path d="M10 9v6M14 9v6"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',
  plan: '<path d="M9 4.5a3 3 0 0 0-3 3v.3A3 3 0 0 0 4.5 13a3 3 0 0 0 2 4.7A3 3 0 0 0 12 18V6a2.5 2.5 0 0 0-3-1.5zM15 4.5a3 3 0 0 1 3 3v.3a3 3 0 0 1 1.5 5.2 3 3 0 0 1-2 4.7A3 3 0 0 1 12 18"/>',
  cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2.2h7.2a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  file: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 15.5V4.5m-4.5 4.5L12 4.5 16.5 9M4.5 15.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2"/>',
  compress: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  play: '<path d="M7.5 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
  print: '<path d="M7 9V3.5h10V9M7 17.5H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9.5h14a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-2"/><rect x="7" y="14" width="10" height="6.5" rx="1"/>',
  send: '<path d="M4.5 12 20 4.5l-5 15.5-3.2-6.3z"/>',
  ask: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6M12 17h.01"/>',
  sparkle: '<path d="M11 3.5 12.6 8a2 2 0 0 0 1.3 1.3L18.5 11l-4.6 1.7a2 2 0 0 0-1.3 1.3L11 18.5 9.4 14a2 2 0 0 0-1.3-1.3L3.5 11l4.6-1.7A2 2 0 0 0 9.4 8z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  bug: '<path d="M8 8.5a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0z"/><path d="M12 10.5v8M4 12.5h4M16 12.5h4M5 7l3 2M19 7l-3 2M5 18l3-2M19 18l-3-2"/>',
  shield: '<path d="M12 3.5 5.5 6v5.2c0 4.2 2.8 7.6 6.5 9.3 3.7-1.7 6.5-5.1 6.5-9.3V6z"/>',
  zap: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17h.01"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
  scale: '<path d="M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>'
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;

// ---------- helpers ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'error ' + res.status);
  return data;
}

function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

const LOC = 'en-GB';
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
const hm = (iso) => (iso ? new Date(iso).toLocaleString(LOC, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const date = (iso) => (iso ? new Date(iso).toLocaleString(LOC, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '—');
const dur = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};
const pl = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const fmtTok = (n) => {
  n = Number(n || 0);
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k';
  return String(n);
};
const num = (n) => Number(n || 0).toLocaleString(LOC);
const riskColor = (r) => (r >= 70 ? 'var(--crit)' : r >= 40 ? 'var(--high)' : r >= 15 ? 'var(--med)' : 'var(--ok)');
const actor = (a) => ACTOR[a] || a;

function riskBar(r) {
  if (r == null) return '<span class="muted">—</span>';
  return `<div class="risk"><div class="risk-bar"><i style="width:${Math.max(3, r)}%;background:${riskColor(r)}"></i></div><b>${r}</b></div>`;
}
const badge = (status) => `<span class="pill-st ${esc(status)}">${esc(STATUS[status] || status)}</span>`;
const sevChip = (s) => `<span class="sev ${esc(s)}">${esc(SEV[s] || s)}</span>`;
// живое доказательство: атака повторена верификатором или стенд упал на глазах у сторожа
const live = (f) => f.status === 'reproduced' || f.status === 'observed';
const evChip = (f) =>
  f.status === 'reproduced'
    ? '<span class="pf fail">EXPLOITED</span>'
    : f.status === 'observed'
      ? '<span class="pf fail">TARGET DOWN</span>'
      : f.source === 'sca'
        ? '<span class="pf code">SCA</span>'
        : '<span class="pf code">CODE</span>';

/** Small safe markdown: escape everything first, then bold, code, lists and paragraphs */
function md(text) {
  const blocks = String(text || '').split(/```/);
  return blocks
    .map((b, i) => {
      if (i % 2) return `<pre><code>${esc(b.replace(/^\w*\n/, ''))}</code></pre>`;
      const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
      return b
        .trim()
        .split(/\n{2,}/)
        .map((para) => {
          const lines = para.split('\n');
          if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
            const ordered = /^\s*\d/.test(lines[0]);
            return `<${ordered ? 'ol' : 'ul'}>${lines.map((l) => `<li>${inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`;
          }
          return `<p>${lines.map(inline).join('<br>')}</p>`;
        })
        .join('');
    })
    .join('');
}

function prettyJson(raw) {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return String(raw || '');
  }
}

/** Raw HTTP from the evidence store → headers + pretty body */
function splitHttp(raw) {
  const t = String(raw || '');
  const i = t.search(/\r?\n\r?\n/);
  if (i < 0) return { head: '', body: prettyJson(t) };
  return { head: t.slice(0, i), body: prettyJson(t.slice(i).replace(/^\s+/, '')) };
}
function prettyHttp(raw) {
  const p = splitHttp(raw);
  return p.head ? p.head + '\n\n' + p.body : p.body;
}

function stopTimer() {
  if (S.timer) clearTimeout(S.timer);
  S.timer = null;
}

function donut(parts, centerNum, centerLbl) {
  const total = parts.reduce((a, p) => a + p.v, 0);
  let off = 0;
  const segs = total
    ? parts
        .filter((p) => p.v > 0)
        .map((p) => {
          const pct = (p.v / total) * 100;
          const s = `<circle cx="21" cy="21" r="15.915" fill="none" stroke="${p.c}" stroke-width="3.6" stroke-dasharray="${pct.toFixed(2)} ${(100 - pct).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
          off += pct;
          return s;
        })
        .join('')
    : '';
  return `<div class="donut"><div class="center"><svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--soft)" stroke-width="3.6"/>${segs}</svg>
    <span><span><b>${esc(centerNum)}</b>${esc(centerLbl)}</span></span></div>
    <div class="legend">${parts.map((p) => `<div><i style="background:${p.c}"></i><span>${esc(p.n)}</span><span>${p.v}</span></div>`).join('')}</div></div>`;
}

// ---------- drawer & modal ----------
function openDrawer(title, html) {
  $('#drawer-title').textContent = title;
  $('#drawer-body').innerHTML = html;
  $('#drawer').hidden = false;
}
function closeDrawer() {
  $('#drawer').hidden = true;
}
async function showEvidence(sha, title) {
  const res = await fetch('/api/evidence/' + sha);
  const text = res.ok ? await res.text() : 'Not found or the hash did not match';
  $('#modal-title').textContent = `${title || 'Evidence'} · sha256 ${sha.slice(0, 16)}…`;
  $('#modal-body').innerHTML = `<p class="muted" style="margin-top:0">${res.ok ? '✓ Content hash matches its address — the record has not changed since the scan.' : ''} <span class="mono">${esc(sha)}</span></p><pre>${esc(prettyHttp(text))}</pre>`;
  $('#modal').hidden = false;
}

// ---------- shell ----------
function setNav(name) {
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
}
function crumbs(...parts) {
  $('#crumbs').innerHTML = parts
    .map((p, i) => (i < parts.length - 1 ? `<a href="${esc(p[1])}">${esc(p[0])}</a><span class="sep">/</span>` : `<b>${esc(Array.isArray(p) ? p[0] : p)}</b>`))
    .join('');
}
function page(nav, title, full) {
  setNav(nav);
  crumbs(title);
  app.classList.toggle('full', Boolean(full));
}
const inScope = (r) => !S.scope || r.app_id === S.scope || S.scanApp[r.scan_id] === S.scope || S.scanApp[r.id] === S.scope;

// file path in tables: file name on top, folder under it; never broken mid-word
function pathCell(file, line) {
  const f = String(file || '');
  const i = f.lastIndexOf('/');
  return `<td class="path" title="${esc(f)}:${esc(line)}"><span>${esc(f.slice(i + 1))}<em>:${esc(line)}</em></span><small>${esc(i > 0 ? f.slice(0, i) : '')}</small></td>`;
}
async function loadOverview() {
  const [o, scans, notif] = await Promise.all([api('/api/overview'), api('/api/scans'), api('/api/notifications').catch(() => ({ rows: [], waiting: [] }))]);
  S.overview = o;
  S.scans = scans;
  S.scanApp = {};
  for (const s of scans) S.scanApp[s.id] = s.app_id;

  // scope switcher: every app that was ever scanned
  const apps = new Map();
  for (const s of scans) if (!apps.has(s.app_id)) apps.set(s.app_id, s);
  const sel = $('#scope-sel');
  sel.innerHTML = `<option value="">All apps</option>${[...apps.values()].map((s) => `<option value="${esc(s.app_id)}">${esc(s.app_name)} · ${esc(s.partner || s.app_id)}</option>`).join('')}`;
  if (S.scope && !apps.has(S.scope)) S.scope = '';
  sel.value = S.scope;
  const cur = apps.get(S.scope);
  $('#scope-name').textContent = cur ? cur.app_name : 'All apps';
  $('#scope-sub').textContent = cur ? cur.partner || cur.app_id : 'Every target in view';

  const e = o.engine;
  $('#engine').innerHTML =
    `<a class="chip ${e.deepseek ? 'on' : 'off'}" href="#/llm-settings" title="Model for every agent role"><i></i><span>${e.deepseek ? esc(e.deepseek_model) : 'No model key'}</span></a>` +
    `<span class="chip on" title="Every agent request goes through the scope proxy"><i></i><span>Scope proxy · default-deny</span></span>`;
  const r = o.running;
  const rc = $('#run-card');
  rc.href = r ? '#/scan/' + r : '#/';
  rc.innerHTML = r ? `<span class="spin"></span>Running <span class="mono">${esc(r)}</span>` : `<span class="dot ok"></span>Agents idle`;

  const active = scans.filter((s) => s.status === 'running' || s.status === 'awaiting_decision').length;
  const nb = $('#nb-tasks');
  nb.hidden = !active;
  nb.textContent = active;
  // first visit: history counts as read, only what waits for a decision is new
  if (localStorage.getItem('sg-notif-seen') === null) localStorage.setItem('sg-notif-seen', String(Math.max(0, ...notif.rows.map((n) => n.id))));
  const seen = Number(localStorage.getItem('sg-notif-seen') || 0);
  const unread = notif.rows.filter((n) => n.id > seen).length + notif.waiting.length;
  $('#nb-notif').hidden = !unread;
  $('#nb-notif').textContent = unread > 99 ? '99+' : unread;
  $('#bell-dot').hidden = !unread;
  S.notif = notif;
}

// ---------- dashboard ----------
async function viewHome() {
  page('home', 'Dashboard');
  await loadOverview();
  const [findings, llm] = await Promise.all([api('/api/findings'), api('/api/llm')]);
  const o = S.overview;
  const scans = S.scans.filter(inScope);
  const fs = findings.filter(inScope);
  const b = o.default_budget;
  const tb = o.testbeds;
  const llmOn = o.engine.deepseek;
  const exploited = fs.filter(live).length;
  const sevCount = {};
  for (const f of fs) sevCount[f.severity] = (sevCount[f.severity] || 0) + 1;
  const maxSev = Math.max(1, ...Object.values(sevCount));
  const st = {};
  for (const s of scans) st[s.status] = (st[s.status] || 0) + 1;
  const T = llm.totals || {};
  const cacheHit = Number(T.tok_in) ? Math.round((Number(T.tok_cache) / Number(T.tok_in)) * 100) : 0;
  const blocked = scans.reduce((a, s) => a + Number((s.spent || {}).blocked_requests || 0), 0);
  const reused = scans.reduce((a, s) => a + Number((s.spent || {}).reused || 0), 0);
  const top = fs.filter((f) => f.severity === 'critical' || f.severity === 'high').slice(0, 8);

  app.innerHTML = `
  <div class="kpis">
    <div class="kpi"><span class="lbl">${ico('target')}Tasks</span><b>${scans.length}</b><small class="muted">${st.running || 0} running · ${st.awaiting_decision || 0} need a decision</small></div>
    <div class="kpi bad"><span class="lbl">${ico('bug')}Exploited findings</span><b>${exploited}</b><small class="muted">${fs.length - exploited} more found in code</small></div>
    <div class="kpi"><span class="lbl">${ico('shield')}Blocked at boundary</span><b>${S.scope ? blocked : o.totals.blocked || 0}</b><small class="muted">requests outside the scope</small></div>
    <div class="kpi good"><span class="lbl">${ico('zap')}Token cache hit</span><b>${cacheHit}%</b><small class="muted">${fmtTok(T.tok_cache)} of ${fmtTok(T.tok_in)} input · ${pl(reused, 're-check')} skipped</small></div>
  </div>
  <div class="dash">
    <div class="card"><div class="card-h"><h2>Findings by severity</h2><span class="spacer"></span><a class="more" href="#/findings">All →</a></div>
      <div class="hbars">${['critical', 'high', 'medium', 'low', 'info']
        .map((k) => `<div class="hbar"><span>${SEV[k]}</span><div class="track"><i style="width:${((sevCount[k] || 0) / maxSev) * 100}%;background:${SEV_COLOR[k]}"></i></div><span>${sevCount[k] || 0}</span></div>`)
        .join('')}</div></div>
    <div class="card"><div class="card-h"><h2>Findings by evidence</h2></div>
      ${donut(
        [
          { n: 'Exploited & replayed', v: exploited, c: 'var(--crit)' },
          { n: 'Found in code', v: fs.length - exploited, c: 'var(--med)' }
        ],
        fs.length,
        'findings'
      )}</div>
    <div class="card"><div class="card-h"><h2>Task status</h2><span class="spacer"></span><a class="more" href="#/tasks">All →</a></div>
      ${donut(
        [
          { n: 'Running', v: st.running || 0, c: 'var(--run)' },
          { n: 'Needs decision', v: st.awaiting_decision || 0, c: 'var(--med)' },
          { n: 'Approved', v: st.approved || 0, c: 'var(--ok)' },
          { n: 'Rework', v: st.rework || 0, c: 'var(--high)' },
          { n: 'Failed', v: st.failed || 0, c: 'var(--faint)' }
        ],
        scans.length,
        'tasks'
      )}</div>
  </div>
  <div class="dash">
    <div class="card wide" style="padding:0;overflow:hidden"><div class="card-h" style="padding:16px 18px 0"><h2>Latest critical & high findings</h2><span class="spacer"></span><a class="more" href="#/findings">Open findings →</a></div>
      <table style="margin-top:8px"><thead><tr><th>Evidence</th><th>Finding</th><th>Severity</th><th>Where</th><th>App</th></tr></thead><tbody>${
        top.length
          ? top
              .map(
                (f) => `<tr class="click" data-finding="${esc(f.scan_id)}|${esc(f.id)}"><td>${evChip(f)}</td><td><b style="font-weight:500">${esc(f.title)}</b></td><td>${sevChip(f.severity)}</td>
            ${pathCell(f.file, f.line)}<td class="nowrap">${esc(f.app_name)} ${esc(f.version)}</td></tr>`
              )
              .join('')
          : '<tr><td colspan="5" class="empty">No critical or high findings.</td></tr>'
      }</tbody></table></div>
    <div class="card"><h2>New scan</h2>
      ${
        tb.length
          ? tb
              .map(
                (x, i) => `<label class="option"><input type="radio" name="testbed" value="${esc(x.name)}" ${i === 0 ? 'checked' : ''}>
              <span><b>${esc(x.app_name)} ${esc(x.version)}</b><br><small>${esc(x.partner)}${x.has_lab ? ' · backend in sandbox' : ' · code review only'}</small></span></label>`
              )
              .join('')
          : '<p class="muted">No submissions yet. Upload a package in <a href="#/sync">Asset Sync</a> or connect the mPaaS pipeline.</p>'
      }
      <label class="toggle ${llmOn ? '' : 'disabled'}"><input type="checkbox" id="use-llm" ${llmOn ? 'checked' : 'disabled'}>
        <span><b>AI agents</b><br><small>${llmOn ? 'Every role runs on ' + esc(o.engine.deepseek_model) + '.' : 'No model key — platform rules only. <a href="#/llm-settings">Add a key</a>'}</small></span></label>
      <label class="toggle"><input type="checkbox" id="reuse" checked>
        <span><b>Skip already-verified checks</b><br><small>Same code + same attack class seen before → no tokens or requests spent on it again.</small></span></label>
      <div class="grid-2" style="gap:0 16px">
        <div class="field"><label>Parallel workers <span id="v-w">${b.max_workers}</span></label><input type="range" id="b-w" min="1" max="6" value="${b.max_workers}"></div>
        <div class="field"><label>Steps per worker <span id="v-s">${b.worker_steps}</span></label><input type="range" id="b-s" min="4" max="30" value="${b.worker_steps}"></div>
        <div class="field"><label>Request budget <span id="v-h">${b.http_requests}</span></label><input type="range" id="b-h" min="50" max="1000" step="50" value="${b.http_requests}"></div>
        <div class="field"><label>Time limit, min <span id="v-m">${b.minutes}</span></label><input type="range" id="b-m" min="2" max="60" value="${b.minutes}"></div>
      </div>
      <div class="row"><button class="btn big" data-action="start" ${o.running || !tb.length ? 'disabled' : ''}>Start scan</button>
      ${o.running ? `<a href="#/scan/${esc(o.running)}">${esc(o.running)} is running →</a>` : ''}</div>
    </div>
  </div>
  <div class="section-title">Latest tasks · <a href="#/tasks">all</a></div>
  ${tasksTable(scans.slice(0, 6), false)}`;

  for (const [k, v] of [['w', 'v-w'], ['s', 'v-s'], ['h', 'v-h'], ['m', 'v-m']]) {
    const el = $('#b-' + k);
    if (el) el.addEventListener('input', (e) => ($('#' + v).textContent = e.target.value));
  }
  if (o.running) S.timer = setTimeout(route, 5000);
}

async function startScan() {
  const tbEl = document.querySelector('input[name=testbed]:checked');
  try {
    const r = await api('/api/scans', {
      method: 'POST',
      body: {
        testbed: tbEl ? tbEl.value : 'zerno-coffee',
        use_llm: $('#use-llm').checked,
        reuse: $('#reuse').checked,
        budget: { max_workers: +$('#b-w').value, worker_steps: +$('#b-s').value, http_requests: +$('#b-h').value, minutes: +$('#b-m').value }
      }
    });
    location.hash = '#/scan/' + r.id;
  } catch (e) {
    toast(e.message);
  }
}

// ---------- tasks ----------
function taskRow(s) {
  const total = s.hyp_total || 0;
  const done = s.hyp_done || 0;
  const pct = total ? Math.round((done / total) * 100) : s.status === 'running' ? 0 : 100;
  const st = s.stats || {};
  return `<tr class="click" data-href="#/scan/${esc(s.id)}">
    <td class="mono muted" style="font-size:12px">${esc(s.id.replace(/^S-/, ''))}</td>
    <td><b style="font-weight:500;white-space:nowrap">${esc(s.app_name)} ${esc(s.version)}</b><small class="sub" title="${esc(s.partner)}">${esc(s.partner)}</small></td>
    <td><small>${s.mode === 'llm' ? 'AI agents' : 'rules only'}</small></td>
    <td>${badge(s.status)}</td>
    <td><div class="progress-cell"><div class="bar"><i style="width:${pct}%"></i></div><span>${done}/${total}</span></div></td>
    <td class="num">${st.reproduced != null ? st.reproduced : s.hyp_confirmed || 0}<small class="muted"> / ${st.static != null ? st.static : '—'}</small></td>
    <td style="min-width:110px">${riskBar(s.risk_score)}</td>
    <td class="num"><small>${s.sessions || 0}</small></td>
    <td><small>${esc(hm(s.created_at))}</small></td>
    <td><div class="actions"><a class="act" href="#/scan/${esc(s.id)}" title="Open">${ico('eye')}</a>
      <a class="act" href="#/chat/${esc(s.id)}" title="Chat with the root agent">${ico('send')}</a>
      ${s.status === 'running' ? `<button class="act danger" data-action="stop-scan" data-id="${esc(s.id)}" title="Stop">${ico('stop')}</button>` : ''}</div></td></tr>`;
}

function tasksTable(rows, tools) {
  return `<div class="table-wrap">${
    tools
      ? `<div class="filters"><input class="search-in" id="task-q" placeholder="Search app, partner, ID" value="${esc(S.tasks.q)}">
      <select id="task-st"><option value="all">All statuses</option>${Object.entries(STATUS)
        .filter(([k]) => k !== 'queued')
        .map(([k, v]) => `<option value="${k}" ${S.tasks.st === k ? 'selected' : ''}>${v}</option>`)
        .join('')}</select><span class="count" id="task-count"></span>
      <a class="btn sm" href="#/">${ico('plus')}New scan</a></div>`
      : ''
  }<table><thead><tr><th>ID</th><th>App</th><th>Mode</th><th>Status</th><th>Hypotheses</th><th>Exploited / code</th><th>Risk</th><th>Sessions</th><th>Created</th><th style="text-align:right">Actions</th></tr></thead>
  <tbody id="task-body">${rows.length ? rows.map(taskRow).join('') : '<tr><td colspan="10" class="empty">No tasks yet.</td></tr>'}</tbody></table></div>`;
}

function filteredTasks() {
  const q = S.tasks.q.toLowerCase();
  return S.scans.filter(inScope).filter(
    (s) => (S.tasks.st === 'all' || s.status === S.tasks.st) && (!q || `${s.id} ${s.app_name} ${s.partner} ${s.version} ${s.app_id}`.toLowerCase().includes(q))
  );
}

async function viewTasks(refresh) {
  if (!refresh) page('tasks', 'Tasks');
  await loadOverview();
  if (!refresh || !$('#task-body')) {
    app.innerHTML = `<div class="page-head"><div><h1>Tasks</h1><p>Each task is a scan of one mini-app version: hypothesis board, agent sessions, findings and the operator decision.</p></div></div>
    ${tasksTable(filteredTasks(), true)}`;
    $('#task-q').addEventListener('input', (e) => {
      S.tasks.q = e.target.value;
      renderTaskBody();
    });
    $('#task-st').addEventListener('change', (e) => {
      S.tasks.st = e.target.value;
      renderTaskBody();
    });
  }
  renderTaskBody();
  if (S.scans.some((s) => s.status === 'running')) S.timer = setTimeout(() => viewTasks(true).catch(() => {}), 3000);
}

function renderTaskBody() {
  const rows = filteredTasks();
  $('#task-body').innerHTML = rows.length ? rows.map(taskRow).join('') : '<tr><td colspan="10" class="empty">Nothing found.</td></tr>';
  $('#task-count').textContent = `${rows.length} of ${S.scans.filter(inScope).length}`;
}

// ---------- task page ----------
const TABS = [
  ['sessions', 'Sessions'],
  ['overview', 'Overview'],
  ['board', 'Hypothesis board'],
  ['findings', 'Findings'],
  ['fixes', 'Fixes'],
  ['repro', 'Reproduce'],
  ['boundary', 'Boundary & traffic'],
  ['budget', 'Budget'],
  ['audit', 'Audit']
];

function resetScanState(id, tab) {
  S.scanId = id;
  S.feed = [];
  S.feedAfter = 0;
  S.open = new Set();
  S.traffic = [];
  S.audit = [];
  S.draftNote = null;
  S.lastStatus = null;
  S.sess = { list: [], meta: null, sel: null, msgs: [], after: 0, open: new Set(), waiting: false, renderedKey: '' };
  S.tab = tab || 'sessions';
}

async function viewScan(id, tab) {
  setNav('tasks');
  app.classList.add('full');
  if (S.scanId !== id || S.chatMode) {
    S.chatMode = false;
    resetScanState(id, tab);
    app.innerHTML = '<div class="loading">Loading task…</div>';
  } else if (tab) S.tab = tab;
  crumbs(['Tasks', '#/tasks'], id);
  await loadOverview().catch(() => {});
  await refreshScan(true);
}

async function loadTabData() {
  const id = S.scanId;
  if (S.tab === 'boundary') S.traffic = await api(`/api/scans/${id}/traffic${S.trafficFilter === 'all' ? '' : '?filter=' + S.trafficFilter}`);
  if (S.tab === 'audit') S.audit = await api(`/api/scans/${id}/audit`);
  if (S.tab === 'repro' && (!S.repro || S.repro.scan.id !== id || S.detail.scan.status === 'running')) S.repro = await api(`/api/scans/${id}/repro`);
  if (S.tab === 'sessions') await loadSessions();
}

async function refreshScan(first) {
  const id = S.scanId;
  try {
    const [d, ev] = await Promise.all([api('/api/scans/' + id), api(`/api/scans/${id}/timeline?after=${S.feedAfter}`)]);
    if (S.scanId !== id || S.chatMode) return;
    S.detail = d;
    if (ev.length) {
      S.feed.push(...ev);
      S.feedAfter = ev[ev.length - 1].id;
    }
    await loadTabData();
    if (S.scanId !== id || S.chatMode) return;
  } catch (e) {
    app.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
    return;
  }
  const running = S.detail.scan.status === 'running';
  const statusChanged = S.lastStatus !== S.detail.scan.status;
  S.lastStatus = S.detail.scan.status;
  if (first || !$('#scan-head')) renderScanShell();
  else renderScanHead();
  if (first || !$('#tabbody').dataset.tab || $('#tabbody').dataset.tab !== S.tab) renderTabBody();
  else if (S.tab === 'sessions') updateSessions();
  else if (running || statusChanged) {
    const typing = document.activeElement && document.activeElement.id === 'note';
    if (!typing) renderTabBody(true);
  }
  S.timer = setTimeout(() => refreshScan(false), running ? 1500 : 6000);
}

function renderScanShell() {
  app.innerHTML = `<div id="scan-head"></div><div id="tabbody"></div>`;
  renderScanHead();
}

// what the agents attacked: our sandbox, the partner dev server, or nothing (code only)
function targetTag(s) {
  const t = s.target;
  if (!t && !s.target_url) return '<span class="tag" title="No live target: SAST and code review only">SAST only</span>';
  if (t && t.kind === 'remote')
    return `<span class="tag dast" title="Partner dev server · ${esc(t.rps)} req/s · consent: ${esc((t.consent && t.consent.reference) || '—')}">DAST · ${esc(String(t.base_url).replace(/^https?:\/\//, ''))}</span>`;
  return '<span class="tag" title="Partner backend from the package, run in our sandbox">DAST · sandbox</span>';
}

function renderScanHead() {
  const d = S.detail;
  const s = d.scan;
  const counts = {
    sessions: S.sess.list.length || null,
    board: d.hypotheses.length,
    findings: d.findings.length,
    fixes: s.fix_check ? s.fix_check.summary.open : null,
    boundary: d.traffic.total,
    audit: d.audit_count
  };
  const st = STAGE[s.stage] && s.status === 'running' ? 'now: ' + STAGE[s.stage] : s.status === 'failed' ? 'stopped: ' + (s.error || '') : '';
  $('#scan-head').innerHTML = `
    <div class="task-head"><a class="back" href="#/tasks" title="Back to tasks">${ico('back')}</a>
      <h1>${esc(s.app_name)} ${esc(s.version)}</h1><span class="num-chip">${esc(s.id)}</span>${badge(s.status)}
      <span class="tag">${s.mode === 'llm' ? 'AI agents' : 'rules only'}</span>${targetTag(s)}
      <span class="spacer"></span>
      <a class="btn ghost sm" href="#/workspace/${esc(s.id)}">${ico('folder')}Package files</a>
      ${
        s.status === 'running'
          ? `<button class="btn ghost sm" data-action="stop">${ico('stop')}Stop</button>`
          : `<button class="btn ghost sm" data-action="partner-report" title="Report for the partner, in Russian: what to fix, how to reproduce, what changed since the last version">${ico('download')}Partner report</button><button class="btn ghost sm" data-action="print">${ico('print')}Report / PDF</button>`
      }
    </div>
    <div class="task-sub">${esc(s.partner)} · application ${esc(s.application_id || '—')} · ${esc(s.app_id)}${st ? ' · ' + esc(st) : ''}${s.risk_score != null ? ` · risk ${s.risk_score}/100` : ''}</div>
    <div class="tabs-row"><div class="seg">${TABS.map(
      ([k, n]) => `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${n}${counts[k] != null ? `<span class="cnt">${counts[k]}</span>` : ''}</button>`
    ).join('')}</div></div>
    ${
      s.status === 'awaiting_decision' && S.tab !== 'overview'
        ? `<div class="banner">${ico('ask')}<span><b>This scan needs your decision.</b> Risk ${s.risk_score}/100, ${
            s.verdict_hint === 'rework' ? 'recommendation: send back for rework' : 'recommendation: OK to approve'
          }.</span><span class="spacer"></span><button class="btn sm" data-tab="overview">Decide</button></div>`
        : ''
    }`;
}

function renderTabBody(keepScroll) {
  const y = window.scrollY;
  const tb = $('#tabbody');
  tb.dataset.tab = S.tab;
  if (S.tab === 'sessions') {
    tb.innerHTML = sessionsLayout();
    S.sess.renderedKey = '';
    updateSessions(true);
    return;
  }
  tb.innerHTML = renderTab();
  const ta = $('#note');
  if (ta && S.draftNote != null) ta.value = S.draftNote;
  if (keepScroll) window.scrollTo(0, y);
}

function renderTab() {
  switch (S.tab) {
    case 'overview':
      return renderOverview();
    case 'board':
      return renderBoard();
    case 'findings':
      return renderFindings();
    case 'fixes':
      return renderFixes();
    case 'repro':
      return renderRepro();
    case 'boundary':
      return renderBoundary();
    case 'budget':
      return renderBudget();
    case 'audit':
      return renderAudit();
  }
  return '';
}

// ---------- reproduction report: steps the operator can run to validate a finding ----------
const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const shVar = (k) => '$' + k.replace(/\W/g, '_');

function reproSubst(s, R) {
  return String(s).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (k === 'canary' && R.canary ? R.canary : '${' + k.replace(/\W/g, '_') + '}'));
}
// PoC URLs may be relative to the target ("/api/…"): the runner prefixes them, the operator's shell needs it explicitly
const reproUrl = (u, R) => {
  const s = reproSubst(u || '', R);
  return /^\//.test(s) ? '${target}' + s : s;
};

/** one PoC step → a shell command; values extracted from the answer become shell variables */
function curlOf(step, R) {
  if (step.kind === 'shell' || step.shell) return `# sandbox shell step\n${step.shell || ''}`;
  if (step.kind === 'miniapp' || step.miniapp) {
    // эмулятор мини-аппа: в bash не повторить — описываем сценарий, его же можно пройти руками в симуляторе
    const sc = step.miniapp || {};
    const acts = (sc.actions || []).map((a, i) =>
      `#  ${i + 1}. ${a.launch ? 'launch the mini-app (App.onLaunch)' : a.open ? `open ${a.open}${a.query && Object.keys(a.query).length ? '?' + new URLSearchParams(a.query) : ''}` : a.tap ? `tap ${a.tap}` : a.input ? `type into ${a.input.handler}: ${JSON.stringify(a.input.value)}` : a.back ? 'go back' : JSON.stringify(a)}`
    );
    const stubs = (sc.stubs || []).map((s) => `#  server answer for ${s.url_prefix}* replaced with: ${JSON.stringify(s.body).slice(0, 160)}`);
    return ['# mini-app emulator step — repeat in BCCGalaxy simulator or on the phone', ...acts, ...(stubs.length ? ['# with replaced answers:', ...stubs] : []), `#  payment sheet outcome: ${sc.pay || 'success'}`].join('\n');
  }
  const method = String(step.method || 'GET').toUpperCase();
  const parts = [`curl -sS -i -X ${method} "${reproUrl(step.url, R).replace(/"/g, '\\"')}"`];
  for (const [k, v] of Object.entries(step.headers || {})) parts.push(`-H "${k}: ${reproSubst(v, R).replace(/"/g, '\\"')}"`);
  if (step.body != null) {
    const b = typeof step.body === 'string' ? step.body : JSON.stringify(step.body);
    if (!Object.keys(step.headers || {}).some((h) => h.toLowerCase() === 'content-type')) parts.push('-H "content-type: application/json"');
    parts.push(`--data "${reproSubst(b, R).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
  }
  let cmd = parts.join(' \\\n  ');
  const ex = step.extract || [];
  if (ex.length) {
    cmd = `resp=$(${cmd})\nprintf '%s\\n' "$resp"`;
    for (const e of ex) {
      const grp = /\((?!\?)/.test(e.regex);
      cmd += `\n${e.var.replace(/\W/g, '_')}=$(printf '%s' "$resp" | perl -0ne ${shq(`print $${grp ? '1' : '&'} if /${e.regex.replace(/\//g, '\\/')}/`)})`;
    }
  }
  if (step.parallel > 1) cmd = `for i in $(seq 1 ${step.parallel}); do\n  ${cmd.replace(/\n/g, '\n  ')} &\ndone; wait`;
  return cmd;
}

function expectOf(c) {
  const out = [];
  if (c.status != null) out.push(`status ${c.status}`);
  if (c.count_status) out.push(`${c.count_status.min != null ? 'at least ' + c.count_status.min : ''}${c.count_status.max != null ? ' at most ' + c.count_status.max : ''} answers with status ${c.count_status.status}`);
  if (c.contains) out.push(`${c.in === 'headers' ? 'headers' : 'body'} contains “${c.contains}”`);
  if (c.not_contains) out.push(`${c.in === 'headers' ? 'headers' : 'body'} does not contain “${c.not_contains}”`);
  if (c.regex) out.push(`matches /${c.regex}/`);
  return out.join(', ');
}

function reproPreamble(R, poc) {
  const raw = JSON.stringify(poc || {});
  const lines = [`target=${R.target}`];
  if (/fixture\.attacker/.test(raw)) lines.push(`fixture_attacker=${R.accounts ? R.accounts.attacker_pool[0] : '<attacker phone>'}   # sandbox test account of the attacker`);
  if (/fixture\.promo/.test(raw)) lines.push('fixture_promo=<unused one-time promo code from the sandbox fixtures>');
  if (/\{\{\s*nonce/.test(raw)) lines.push('nonce=$(date +%s)');
  return lines.join('\n');
}

// ---------- «fixed → re-checked»: comparison with the previous version of the same mini-app ----------
const FIX = { fixed: ['pass', 'FIXED'], open: ['fail', 'NOT FIXED'], not_rechecked: ['code', 'NOT RE-CHECKED'] };
const KIND = { live: 'exploited', crash: 'target crash', dependency: 'dependency', code: 'code' };

function renderFixes() {
  const s = S.detail.scan;
  const fc = s.fix_check;
  if (!fc)
    return `<div class="card empty">${
      s.status === 'running' ? 'The comparison appears when the scan finishes.' : 'First submission of this mini-app — nothing to compare yet.'
    }<br><small class="muted">When the partner sends a new version, the platform first replays every exploit from this scan against it, then marks each old finding as fixed, not fixed or not re-checked, and lists what is new.</small></div>`;
  const sm = fc.summary;
  const tile = (n, label, color) => `<div class="stat-card"><b style="color:${color}">${n}</b><span>${label}</span></div>`;
  const byId = new Map(S.detail.findings.map((f) => [f.id, f]));
  return `<div class="card"><div class="row"><h2 style="margin:0;font-size:15px">Compared with version ${esc(fc.prev_version)}</h2>
      <a class="muted" href="#/scan/${esc(fc.prev_scan)}/findings">${esc(fc.prev_scan)}</a>${fc.prev_decision ? `<span class="tag">${fc.prev_decision === 'approve' ? 'was approved' : 'was sent back'}</span>` : ''}
      <span class="spacer"></span><button class="btn ghost sm" data-action="partner-report">${ico('download')}Partner report</button></div>
      <p class="muted" style="margin:6px 0 12px">Exploits from the previous scan were replayed against this version before the agents started. A finding counts as fixed only if its exploit no longer works and nobody found it again.</p>
      <div class="stat-cards" style="margin-top:4px">${tile(sm.fixed, 'fixed', 'var(--ok)')}${tile(sm.open, 'not fixed', 'var(--crit)')}${tile(sm.not_rechecked, 'not re-checked', 'var(--muted)')}${tile(sm.new, 'new in this version', 'var(--high)')}</div></div>
    <div class="group-title">Findings of version ${esc(fc.prev_version)}</div>
    <div class="table-wrap"><table><thead><tr><th>Was</th><th>Finding</th><th>Severity</th><th>Kind</th><th>Status</th><th>How we know</th><th>Now</th></tr></thead><tbody>${fc.items
      .map((i) => {
        const [cls, label] = FIX[i.status] || ['code', i.status];
        return `<tr><td class="mono nowrap"><a href="#/scan/${esc(fc.prev_scan)}/findings">${esc(i.prev_id)}</a></td><td>${esc(i.title)}</td><td>${sevChip(i.severity)}</td><td class="nowrap"><small>${esc(KIND[i.kind] || i.kind)}</small></td>
          <td class="nowrap"><span class="pf ${cls}">${label}</span></td><td><small>${esc(i.how)}${
            i.replay && !i.replay.passed && i.replay.failed[0] ? `<br><span class="muted">${esc(i.replay.failed[0])}</span>` : ''
          }</small></td><td class="mono nowrap">${i.now_id ? `<a href="#/scan/${esc(s.id)}/findings">${esc(i.now_id)}</a>` : '—'}</td></tr>`;
      })
      .join('')}</tbody></table></div>
    ${
      fc.new.length
        ? `<div class="group-title">New in version ${esc(s.version)} (${fc.new.length})</div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Finding</th><th>Severity</th><th>Evidence</th></tr></thead><tbody>${fc.new
            .map((n) => {
              const f = byId.get(n.id);
              return `<tr><td class="mono">${esc(n.id)}</td><td>${esc(n.title)}</td><td>${sevChip(n.severity)}</td><td>${f ? evChip(f) : ''}</td></tr>`;
            })
            .join('')}</tbody></table></div>`
        : ''
    }`;
}

/** Отчёт партнёру — по-русски, без внутренней кухни (агенты, трафик, хеши): что исправить, как воспроизвести, что изменилось */
function partnerReport(d, R) {
  const s = d.scan;
  const SEV_RU = { critical: 'Критично', high: 'Высокий', medium: 'Средний', low: 'Низкий', info: 'Инфо' };
  const DEC_RU = { approve: 'допущено в маркетплейс BCC', rework: 'возвращено на доработку' };
  const FIX_RU = { fixed: 'исправлено', open: 'НЕ исправлено', not_rechecked: 'не перепроверено' };
  const EV_RU = (f) => (f.status === 'reproduced' ? 'доказано атакой' : f.status === 'observed' ? 'сервер упал во время проверки' : f.source === 'sca' ? 'уязвимая зависимость' : 'найдено в коде');
  const fs = [...d.findings].sort((a, b) => ['critical', 'high', 'medium', 'low', 'info'].indexOf(a.severity) - ['critical', 'high', 'medium', 'low', 'info'].indexOf(b.severity));
  const byRepro = new Map((R ? R.findings : []).map((f) => [f.id, f]));
  const out = [
    `# Проверка безопасности: ${s.app_name} ${s.version}`,
    '',
    `Партнёр: ${s.partner || '—'} · мини-апп ${s.app_id} · проверка ${s.id} от ${new Date(s.finished_at || s.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`,
    `Итог: **${s.decision ? DEC_RU[s.decision] || s.decision : 'на рассмотрении у BCC'}**${s.decision_note ? ` — ${s.decision_note}` : ''}. Оценка риска ${s.risk_score != null ? s.risk_score : '—'}/100.`,
    R && R.target ? `Проверяли: ${R.target_kind === 'remote' ? 'ваш dev-сервер' : 'стенд BCC'} ${R.target}, анализ кода пакета, зависимости.` : 'Проверяли: анализ кода пакета и зависимостей.',
    '',
    '## Сводка',
    '',
    `- доказано атакой: ${fs.filter((f) => f.status === 'reproduced').length}`,
    `- падения сервера: ${fs.filter((f) => f.status === 'observed').length}`,
    `- найдено в коде: ${fs.filter((f) => f.status === 'static' && f.source !== 'sca').length}`,
    `- уязвимые зависимости: ${fs.filter((f) => f.source === 'sca').length}`,
    ''
  ];
  if (s.fix_check) {
    const fc = s.fix_check;
    out.push(`## Что изменилось с версии ${fc.prev_version}`, '', `Исправлено ${fc.summary.fixed}, не исправлено ${fc.summary.open}${fc.summary.not_rechecked ? `, не перепроверено ${fc.summary.not_rechecked}` : ''}, новых замечаний ${fc.summary.new}.`, '');
    out.push('| Было | Замечание | Статус | Сейчас |', '|---|---|---|---|');
    for (const i of fc.items) out.push(`| ${i.prev_id} | ${i.title.replace(/\|/g, '/')} | ${FIX_RU[i.status] || i.status} | ${i.now_id || '—'} |`);
    out.push('');
  }
  out.push('## Что нужно исправить', '');
  if (R && R.target_kind === 'remote' && R.accounts) out.push(`Команды воспроизведения рассчитаны на ваш dev-сервер и тестовые учётки из заявки (${R.accounts.attacker_pool.slice(0, 2).join(', ')}…). Запускайте в bash.`, '');
  for (const f of fs) {
    out.push(`### ${f.id} · ${SEV_RU[f.severity] || f.severity} · ${f.title}`, '', `_${EV_RU(f)}_`, '');
    if (f.plain) out.push(`**Что не так.** ${f.plain}`, '');
    if (f.impact && f.impact !== f.plain) out.push(`**${f.source === 'sca' ? 'Уязвимости' : 'Чем грозит'}.** ${f.impact}`, '');
    if (f.fix) out.push(`**Как исправить.** ${f.fix}`, '');
    if (f.file) out.push(`**Где.** \`${f.file}${f.line ? ':' + f.line : ''}\`${f.code_evidence && f.status !== 'observed' ? ` — \`${String(f.code_evidence).slice(0, 160).replace(/`/g, "'")}\`` : ''}`, '');
    const rf = byRepro.get(f.id);
    if (R && rf && rf.poc && rf.poc.steps && rf.poc.steps.length) {
      out.push('**Как воспроизвести.**', '', '```bash', reproPreamble(R, rf.poc), '```', '');
      rf.poc.steps.forEach((st, i) => out.push(`Шаг ${i + 1}${st.title ? ' — ' + st.title : ''}`, '', '```bash', curlOf(st, R), '```', ''));
      const ex = (rf.poc.checks || []).map((c) => `- шаг ${c.step + 1}: ${c.note || expectOf(c)}`);
      if (ex.length) out.push('Уязвимость подтверждается, если:', '', ...ex, '');
    } else if (f.status === 'observed' && f.proof && f.proof.target_down) {
      out.push('**Когда упало.** ' + f.proof.target_down.suspects.map((t) => `\`${t.method} ${t.url}\``).join(', ') + ` — смотрите журнал сервера на ${new Date(f.proof.target_down.at).toLocaleString('ru-RU')}.`, '');
    }
  }
  out.push('---', 'Повторная заявка проверяется так же: сначала прогоняются все доказательства из этого отчёта, затем полная проверка.');
  return out.join('\n');
}

function reproMarkdown(R) {
  const s = R.scan;
  const out = [`# Reproduction report — ${s.app_name} ${s.version}`, '', `Scan ${s.id} · ${s.partner} · ${s.app_id}`, `${R.target_kind === 'remote' ? 'Partner dev server' : 'Sandbox target'}: ${R.target}`, ''];
  if (R.accounts) out.push(`Test accounts: attacker ${R.accounts.attacker_pool.join(', ')}; victim ${R.accounts.victim.phone} (user ${R.accounts.victim.user_id}, order ${R.accounts.victim.order_id}).`, '');
  if (R.target_kind === 'remote') out.push(`Target is the partner dev server. Partner consent: ${(R.consent && R.consent.reference) || '—'}. Keep to the test accounts and do not run more requests than the steps below.`, '');
  if (R.auth_notes) out.push(`How test accounts sign in: ${R.auth_notes}`, '');
  out.push('Run the commands in bash (Git Bash or WSL on Windows). Each finding is independent. Compare the answers with “Expected”.', '');
  for (const f of R.findings) {
    out.push(`## ${f.id} · ${SEV[f.severity] || f.severity} · ${f.title}`, '');
    if (f.impact) out.push(`**Impact.** ${f.impact}`, '');
    if (f.poc && f.poc.steps) {
      out.push(`**What the PoC does.** ${f.poc.summary || ''}`, '', '```bash', reproPreamble(R, f.poc), '```', '');
      f.poc.steps.forEach((st, i) => out.push(`Step ${i + 1}${st.title ? ' — ' + st.title : ''}`, '', '```bash', curlOf(st, R), '```', ''));
      out.push('**Expected.**', '');
      for (const c of f.poc.checks || []) out.push(`- step ${c.step + 1}: ${expectOf(c)}${c.note ? ' — ' + c.note : ''}`);
      out.push('');
    } else if (f.proof && f.proof.target_down) {
      const d = f.proof.target_down;
      out.push(`**What happened.** ${f.plain || ''}`, '', `${d.sure ? 'Request that crashed it' : 'Last requests the server answered before it went down'} (${d.at}):`, '');
      for (const t of d.suspects) out.push(`- \`${t.method} ${t.url}\` from ${t.actor} → ${t.error || t.status}`);
      out.push('', 'Not replayed automatically — it would take the server down again. Check the partner server log at this time; the full raw requests are in the scan evidence.', '');
    } else {
      out.push(`**Where.** \`${f.file}:${f.line}\` — found in code, check by reading this place.`, '');
    }
    if (f.fix) out.push(`**Fix.** ${f.fix}`, '');
    const last = (f.replays || [])[0];
    if (last) out.push(`Last replay: ${last.passed ? 'reproduced' : 'did not reproduce'} by ${last.actor}, ${date(last.at)}.`, '');
  }
  return out.join('\n');
}

function renderRepro() {
  const R = S.repro;
  if (!R) return '<div class="loading">Loading…</div>';
  const live = R.findings.filter((f) => f.poc && f.poc.steps && f.poc.steps.length);
  const crashed = R.findings.filter((f) => !(f.poc && f.poc.steps && f.poc.steps.length) && f.proof && f.proof.target_down);
  const code = R.findings.filter((f) => !(f.poc && f.poc.steps && f.poc.steps.length) && !(f.proof && f.proof.target_down));
  const crashCard = (f) => {
    const d = f.proof.target_down;
    return `<div class="card repro" id="rp-${esc(f.id)}"><div class="find-head"><span class="fid">${esc(f.id)}</span>${sevChip(f.severity)}<b>${esc(f.title)}</b><span class="spacer"></span><span class="pf fail">TARGET DOWN</span></div>
      <p class="muted" style="margin:6px 0 10px">${esc(f.plain || '')}</p>
      <div class="repro-steps">${d.suspects
        .map((t, i) => `<div class="repro-step"><div class="n">${i + 1}</div><div><b>${esc(t.method)} ${esc(t.url)}</b> <small class="muted">· ${esc(actor(t.actor))} → ${esc(t.error || t.status)}</small>${evButtons([t])}</div></div>`)
        .join('')}</div>
      <p class="hint">Not replayed automatically: it would take the partner server down again. ${d.sure ? 'The server died while handling this request.' : 'One of these requests most likely brought it down — check the server log at'} ${d.sure ? '' : esc(date(d.at)) + '.'}</p>
      ${f.fix ? `<details class="how"><summary>How to fix</summary><p>${esc(f.fix)}</p></details>` : ''}</div>`;
  };
  const running = S.detail.scan.status === 'running';
  const card = (f) => {
    const last = (f.replays || [])[0];
    const verified = f.proof && Array.isArray(f.proof.steps) ? f.proof.steps : [];
    return `<div class="card repro" id="rp-${esc(f.id)}">
      <div class="find-head"><span class="fid">${esc(f.id)}</span>${sevChip(f.severity)}<b>${esc(f.title)}</b><span class="spacer"></span>
        ${last ? `<span class="pf ${last.passed ? 'pass' : 'fail'}" title="${esc(last.actor)} · ${esc(date(last.at))}">${last.passed ? 'REPLAYED OK' : 'REPLAY FAILED'}</span>` : ''}
        <button class="btn sm" data-action="replay" data-fid="${esc(f.id)}" ${running || !R.sandbox ? 'disabled' : ''} title="${R.sandbox ? 'Run the PoC again against the target with a fresh account' : 'No live target for this submission'}">${ico('play')}Replay now</button></div>
      ${f.impact ? `<p class="muted" style="margin:6px 0 10px">${esc(f.impact)}</p>` : ''}
      <div class="repro-steps">
        <div class="repro-step"><div class="n">0</div><div><b>Set up</b><pre class="snippet">${esc(reproPreamble(R, f.poc))}</pre></div></div>
        ${f.poc.steps
          .map((st, i) => {
            const v = verified[i];
            return `<div class="repro-step"><div class="n">${i + 1}</div><div><b>${esc(st.title || (st.method || 'GET') + ' request')}</b>${
              v ? ` <small class="muted">· verifier got ${esc(v.status != null ? v.status : (v.statuses || []).join(', '))}</small>` : ''
            }
            <div class="snip-wrap"><pre class="snippet">${esc(curlOf(st, R))}</pre><button class="btn ghost sm copy" data-action="copy-snip">Copy</button></div></div></div>`;
          })
          .join('')}
      </div>
      <div class="expect"><b>Expected</b><ul class="plain-list">${(f.poc.checks || [])
        .map((c) => {
          const r = last && Array.isArray(last.checks) ? last.checks.find((x) => x.step === c.step && x.note === (c.note || '')) : null;
          return `<li>${r ? `<span class="pf ${r.ok ? 'pass' : 'fail'}">${r.ok ? 'OK' : 'NO'}</span> ` : ''}step ${c.step + 1}: ${esc(expectOf(c))}${c.note ? ` <span class="muted">— ${esc(c.note)}</span>` : ''}${
            r && !r.ok ? `<br><small class="muted">${esc(r.detail)}</small>` : ''
          }</li>`;
        })
        .join('')}</ul></div>
      ${last && last.error ? `<p class="hint">Replay error: ${esc(last.error)}</p>` : ''}
      ${f.fix ? `<details class="how"><summary>How to fix</summary><p>${esc(f.fix)}</p></details>` : ''}
    </div>`;
  };
  return `<div class="repro-head card">
      <div style="flex:1;min-width:260px"><h2>Reproduction report</h2>
        <p class="muted" style="margin:0">Every exploited finding with the exact requests, the test accounts and what the answer must contain. Run the commands yourself in bash, or press <b>Replay now</b>: the platform repeats the PoC against the target with a fresh attacker account, through the scope proxy, and records the result in the audit log.</p>
        ${R.accounts ? `<p class="hint" style="margin-top:8px">${R.target_kind === 'remote' ? 'Partner dev server' : 'Sandbox'} <span class="mono">${esc(R.target)}</span> · attacker accounts <span class="mono">${esc(R.accounts.attacker_pool.slice(0, 3).join(', '))}</span> · victim <span class="mono">${esc(R.accounts.victim.phone)}</span>, order ${esc(R.accounts.victim.order_id)}</p>` : '<p class="hint">This submission has no live target: findings come from code review and are checked by reading the code.</p>'}</div>
      <div class="row" style="align-self:flex-start"><button class="btn ghost" data-action="download-repro">${ico('download')}Download .md</button>
        <button class="btn" data-action="replay-all" ${running || !R.sandbox || !live.length ? 'disabled' : ''}>${ico('play')}Replay all ${live.length}</button></div></div>
    ${live.length ? `<div class="group-title">Exploited — reproduce with requests (${live.length})</div>${live.map(card).join('')}` : '<div class="card empty">No exploited findings to reproduce.</div>'}
    ${crashed.length ? `<div class="group-title">Target crashed during the scan (${crashed.length})</div>${crashed.map(crashCard).join('')}` : ''}
    ${
      code.length
        ? `<div class="group-title">Found in code — check by reading (${code.length})</div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Finding</th><th>Severity</th><th>Where</th></tr></thead><tbody>${code
            .map((f) => `<tr><td class="mono">${esc(f.id)}</td><td>${esc(f.title)}</td><td>${sevChip(f.severity)}</td>${pathCell(f.file, f.line)}</tr>`)
            .join('')}</tbody></table></div>`
        : ''
    }`;
}

async function replayOne(fid) {
  const btn = document.querySelector(`[data-action=replay][data-fid="${CSS.escape(fid)}"]`);
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>Replaying…';
  }
  try {
    const r = await api(`/api/scans/${S.scanId}/findings/${encodeURIComponent(fid)}/replay`, { method: 'POST', body: {} });
    return r.passed;
  } catch (e) {
    toast(e.message);
    return null;
  }
}

// ---------- agent sessions ----------
async function loadSessions() {
  const id = S.scanId;
  const r = await api(`/api/scans/${id}/sessions`);
  S.sess.list = r.sessions;
  S.sess.meta = r;
  const ids = r.sessions.map((x) => x.id);
  if (S.pendingSess && ids.includes(S.pendingSess)) {
    selectSession(S.pendingSess);
    S.pendingSess = null;
  }
  if (!S.sess.sel || !ids.includes(S.sess.sel)) {
    const root = r.sessions.find((x) => x.role === 'root');
    selectSession(root ? root.id : ids[0] || null);
  }
  if (S.sess.sel) {
    const m = await api(`/api/sessions/${S.sess.sel}/messages?after=${S.sess.after}`);
    if (m.length) {
      S.sess.msgs.push(...m);
      S.sess.after = m[m.length - 1].id;
    }
  }
}

function selectSession(sid) {
  if (S.sess.sel === sid) return;
  S.sess.sel = sid;
  S.sess.msgs = [];
  S.sess.after = 0;
  S.sess.renderedKey = '';
}

function composer() {
  return `<div class="composer"><div class="box">
    <textarea id="ask" rows="2" placeholder="Message the root agent: a directive (“also check order refunds”) or a question (“what is confirmed so far?”)"></textarea>
    <div class="row"><span class="hint">Directives reach the next subagents · Ctrl+Enter to send</span>
      <button class="btn ghost sm" data-action="ask" data-directive="0">${ico('ask')}Ask</button>
      <button class="btn sm" data-action="ask" data-directive="1">${ico('send')}Directive</button></div>
  </div></div>`;
}

function sessionsLayout() {
  return `<div class="sess-wrap">
    <div class="card sess-list"><div class="head" id="sess-head"></div><div class="sess-scroll" id="sess-items"></div></div>
    <div class="card chat"><div class="chat-head" id="chat-head"></div><div class="msgs" id="msgs"></div>${composer()}</div>
  </div>`;
}

function stIcon(st) {
  if (st === 'running') return '<span class="st-ico"><span class="spin"></span></span>';
  const n = st === 'done' ? 'check' : st === 'failed' ? 'x' : st === 'skipped' ? 'pause' : 'minus';
  return `<span class="st-ico ${esc(st)}">${ico(n)}</span>`;
}

const ROOT_TITLES = { 'Главный агент': 'Root agent', 'Планировщик': 'Planner', 'Скептик': 'Skeptic' };
const sessTitle = (t) => ROOT_TITLES[t] || t;
const modelName = (m) => (m === 'код оркестратора' ? 'orchestrator code' : m);

function sessItem(x) {
  const m = String(x.title || '').match(/^([WR]-\d+)\s*·\s*(.*)$/);
  const t = m ? `<span>${esc(m[1])}</span>${esc(m[2])}` : esc(sessTitle(x.title || x.role));
  const tok = Number(x.tok_in || 0) + Number(x.tok_out || 0);
  return `<button class="sess-item ${S.sess.sel === x.id ? 'on' : ''}" data-sess="${esc(x.id)}" title="${esc(x.title)}">${stIcon(x.status)}
    <span class="t">${t}</span><small>${tok ? fmtTok(tok) : x.status === 'running' ? '' : '—'}</small></button>`;
}

function updateSessions(force) {
  if (!$('#sess-items')) return;
  const L = S.sess.list;
  const meta = S.sess.meta || {};
  const sum = (k) => L.reduce((a, x) => a + Number(x[k] || 0), 0);
  const tin = sum('tok_in');
  const tcache = sum('tok_cache');
  const anyLive = L.some((x) => x.status === 'running');
  $('#sess-head').innerHTML = `<div class="row"><b style="font-weight:500">Agent sessions</b>${anyLive ? '<span class="live">live</span>' : ''}</div>
    <div style="margin-top:8px"><span class="tok">In <b>${fmtTok(tin)}</b></span><span class="tok">Cache <b>${fmtTok(tcache)}</b></span><span class="tok">Out <b>${fmtTok(sum('tok_out'))}</b></span></div>
    <div class="hint" style="margin-top:6px">${tin ? `DeepSeek cache covered ${Math.round((tcache / tin) * 100)}% of input · ` : ''}${pl(sum('compactions'), 'compaction')} · ${pl(meta.facts || 0, 'fact')} · ${pl(meta.skill_calls || 0, 'skill load')}</div>`;

  const root = L.filter((x) => x.role === 'root');
  const plan = L.filter((x) => x.role === 'planner' || x.role === 'skeptic');
  const work = L.filter((x) => x.role === 'worker' || x.role === 'reviewer');
  const grp = (icon, title, items, extra) => (items.length ? `<div class="sess-grp">${ico(icon)}${title}${extra || ''}</div>${items.map(sessItem).join('')}` : '');
  $('#sess-items').innerHTML =
    L.length === 0
      ? '<div class="empty">No sessions yet. Scans started before this version have none.</div>'
      : grp('user', 'Root agent', root) +
        grp('plan', 'Planning', plan) +
        grp('cpu', 'Subagents', work, ` <span class="num-chip" style="margin-left:auto">${work.filter((x) => x.status === 'running').length} active · ${work.length}</span>`);

  const cur = L.find((x) => x.id === S.sess.sel);
  renderChatHead(cur);
  const key = `${S.sess.sel}|${S.sess.msgs.length}|${cur ? cur.status : ''}|${S.sess.waiting}`;
  if (force || key !== S.sess.renderedKey) {
    S.sess.renderedKey = key;
    renderMessages(cur);
  }
}

function renderChatHead(cur) {
  const h = $('#chat-head');
  if (!h) return;
  if (!cur) {
    h.innerHTML = '<h2>No session</h2>';
    return;
  }
  const end = cur.finished_at ? new Date(cur.finished_at).getTime() : Date.now();
  const took = dur(end - new Date(cur.started_at).getTime());
  h.innerHTML = `<div class="row"><h2>${esc(sessTitle(cur.title))}</h2>${cur.status === 'running' ? '<span class="live">live</span>' : `<span class="pill-st ${esc(cur.status)}">${esc(SESS_STATUS[cur.status] || cur.status)}</span>`}
      ${cur.model ? `<span class="tag">${esc(modelName(cur.model))}</span>` : ''}${cur.hypothesis_id ? `<span class="tag">${esc(String(cur.hypothesis_id).split('/').pop())}</span>` : ''}</div>
    <div class="meta"><span class="tok">in <b>${fmtTok(cur.tok_in)}</b></span><span class="tok">cache <b>${fmtTok(cur.tok_cache)}</b></span><span class="tok">out <b>${fmtTok(cur.tok_out)}</b></span>
      <span class="tok">calls <b>${cur.calls || 0}</b></span>${cur.compactions ? `<span class="tok">compactions <b>${cur.compactions}</b></span>` : ''}<span class="tok">${took}</span></div>
    ${cur.summary ? `<div class="summary">${esc(cur.summary)}</div>` : ''}`;
}

function toolArgs(name, raw) {
  let a = null;
  try {
    a = JSON.parse(raw);
  } catch {
    return String(raw || '').slice(0, 160);
  }
  if (a && typeof a === 'object') {
    if (name === 'http_request') return `${String(a.method || 'GET').toUpperCase()} ${a.url || ''}`;
    if (name === 'shell') return a.command || '';
    if (name === 'skill_load') return a.name || '';
    if (name === 'fact_save') return a.fact || '';
    if (name === 'facts_search' || name === 'mem_search') return a.query || '';
    if (name === 'read_file' || name === 'grep' || name === 'list_files') return Object.values(a).join(' ');
    if (name === 'submit_poc') return `${a.title || ''} · ${pl((a.steps || []).length, 'step')}, ${pl((a.checks || []).length, 'check')}`;
    if (name === 'give_up') return a.reason || '';
    return JSON.stringify(a).slice(0, 160);
  }
  return String(raw).slice(0, 160);
}

function renderMessages(cur) {
  const box = $('#msgs');
  if (!box) return;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const prevTop = box.scrollTop;
  const ms = S.sess.msgs;
  const used = new Set();
  const out = [];
  for (let i = 0; i < ms.length; i++) {
    if (used.has(i)) continue;
    const m = ms[i];
    if (m.kind === 'tool_call') {
      let j = -1;
      for (let k = i + 1; k < ms.length; k++) {
        if (!used.has(k) && ms[k].kind === 'tool_result' && ms[k].name === m.name) {
          j = k;
          break;
        }
      }
      if (j >= 0) used.add(j);
      const r = j >= 0 ? ms[j] : null;
      const res = !r ? (cur && cur.status === 'running' ? '<span class="res-wait"><span class="spin"></span></span>' : '<span></span>') : r.ok === false ? '<span class="res-no">✗</span>' : '<span class="res-ok">✓</span>';
      const key = 't' + m.id;
      out.push(`<details class="m-tool" data-mid="${key}" ${S.sess.open.has(key) ? 'open' : ''}><summary><span class="car">▶</span>${ico('wrench')}<span class="nm">${esc(m.name)}</span><span class="args">${esc(toolArgs(m.name, m.content))}</span>${res}</summary>
        <div class="body"><span class="lbl">arguments</span><pre>${esc(prettyJson(m.content).slice(0, 6000))}</pre>${r ? `<span class="lbl">result · ${num(r.size)} chars</span><pre>${esc(r.content.slice(0, 8000))}</pre>` : ''}</div></details>`);
      continue;
    }
    if (m.kind === 'tool_result') {
      out.push(`<div class="m-note">${esc(m.name || 'tool')}: ${esc(m.content.slice(0, 300))}</div>`);
    } else if (m.role === 'operator') {
      const lbl = m.name === 'указание' ? 'directive' : m.name === 'вопрос' ? 'question' : m.name || 'operator';
      out.push(`<div class="m-op"><span class="b">${esc(m.content)}</span><small class="muted">${esc(lbl)} · ${esc(time(m.at))}</small></div>`);
    } else if (m.kind === 'reasoning') {
      const key = 'r' + m.id;
      out.push(`<details class="m-fold reason" data-mid="${key}" ${S.sess.open.has(key) ? 'open' : ''}><summary>Reasoning · ${num(m.size)} chars</summary><pre>${esc(m.content)}</pre></details>`);
    } else if (m.kind === 'prompt') {
      const key = 'p' + m.id;
      out.push(`<details class="m-fold" data-mid="${key}" ${S.sess.open.has(key) ? 'open' : ''}><summary>${m.role === 'system' ? 'System prompt' : 'Task'} · ${num(m.size)} chars</summary><pre>${esc(m.content)}</pre></details>`);
    } else if (m.kind === 'compacted') {
      out.push(`<div class="m-compact">${ico('compress')}${esc(m.content)}</div>`);
    } else if (m.kind === 'skill') {
      out.push(`<div class="m-compact">${ico('sparkle')}${esc(m.content)}</div>`);
    } else if (m.role === 'assistant' && m.kind === 'text') {
      out.push(`<div class="m-text">${md(m.content)}</div><div class="m-time">${esc(time(m.at))}</div>`);
    } else {
      out.push(`<div class="m-note">${esc(m.content)}</div>`);
    }
  }
  if (S.sess.waiting) out.push('<div class="streaming"><i></i><i></i><i></i>Root agent is thinking…</div>');
  else if (cur && cur.status === 'running') out.push('<div class="streaming"><i></i><i></i><i></i>Working…</div>');
  if (!out.length) out.push('<div class="empty">Nothing here yet.</div>');
  box.innerHTML = out.join('');
  box.scrollTop = nearBottom || !prevTop ? box.scrollHeight : prevTop;
}

async function sendAsk(directive) {
  const ta = $('#ask');
  const text = ta.value.trim();
  if (!text) return;
  ta.value = '';
  const root = S.sess.list.find((x) => x.role === 'root');
  if (root) selectSession(root.id);
  S.sess.waiting = true;
  await loadSessions().catch(() => {});
  refreshSessView();
  try {
    await api(`/api/scans/${S.scanId}/ask`, { method: 'POST', body: { text, directive } });
  } catch (e) {
    toast(e.message);
  }
  S.sess.waiting = false;
  await loadSessions().catch(() => {});
  refreshSessView();
}
const refreshSessView = () => (S.chatMode ? updateChat(true) : updateSessions(true));

// ---------- chat with the root agent ----------
async function viewChat(id) {
  page('chat', 'Chat', true);
  await loadOverview();
  const tasks = S.scans.filter(inScope);
  const pick = id || (tasks.find((s) => s.status === 'running') || tasks[0] || {}).id;
  if (!pick) {
    app.innerHTML = '<div class="card empty">No tasks yet — start a scan on the dashboard, then talk to its root agent here.</div>';
    return;
  }
  if (S.scanId !== pick || !S.chatMode) {
    resetScanState(pick, 'sessions');
    S.chatMode = true;
  }
  app.innerHTML = `<div class="split">
    <div class="card"><div class="pane-h"><b style="font-weight:500">Tasks</b><span class="spacer"></span><span class="hint" style="margin:0">one root agent per task</span></div>
      <div class="pane-scroll">${tasks
        .map(
          (s) => `<a class="li ${s.id === pick ? 'on' : ''}" href="#/chat/${esc(s.id)}" style="text-decoration:none"><div class="row"><b style="flex:1">${esc(s.app_name)} ${esc(s.version)}</b>${badge(s.status)}</div>
          <small class="mono">${esc(s.id)} · ${pl(s.sessions || 0, 'session')}</small></a>`
        )
        .join('')}</div></div>
    <div class="card chat"><div class="chat-head" id="chat-head"></div><div class="msgs" id="msgs"></div>${composer()}</div>
  </div>`;
  await refreshChat(true);
}

async function refreshChat(first) {
  const id = S.scanId;
  try {
    await loadSessions();
  } catch (e) {
    $('#msgs').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }
  if (!S.chatMode || S.scanId !== id) return;
  updateChat(first);
  const live = S.sess.list.some((x) => x.status === 'running');
  S.timer = setTimeout(() => refreshChat(false), live ? 1500 : 6000);
}

function updateChat(force) {
  const root = S.sess.list.find((x) => x.role === 'root');
  if (root && S.sess.sel !== root.id) {
    selectSession(root.id);
    loadSessions().then(() => updateChat(true));
    return;
  }
  renderChatHead(root);
  const key = `${S.sess.sel}|${S.sess.msgs.length}|${root ? root.status : ''}|${S.sess.waiting}`;
  if (force || key !== S.sess.renderedKey) {
    S.sess.renderedKey = key;
    renderMessages(root);
  }
}

// ---------- task overview ----------
function gauge(risk) {
  const r = risk == null ? 0 : risk;
  const a = Math.PI * (1 - r / 100);
  const x = 85 + 70 * Math.cos(a), y = 90 - 70 * Math.sin(a);
  return `<svg viewBox="0 0 170 100"><path d="M15 90 A70 70 0 0 1 155 90" fill="none" stroke="var(--soft)" stroke-width="14" stroke-linecap="round"/>
    ${r > 0 ? `<path d="M15 90 A70 70 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${riskColor(r)}" stroke-width="14" stroke-linecap="round"/>` : ''}</svg>
    <div class="num" style="color:${riskColor(r)}">${risk == null ? '…' : r}</div><div class="lbl">risk out of 100</div>`;
}

function stepper(scan) {
  const st = scan.stage;
  const cur = scan.status !== 'running' ? (scan.decision ? 4 : 3) : st === 'planning' || st === 'skeptic' ? 0 : st === 'execution' ? 1 : 2;
  const items = [
    ['Planning', 'rules → hypotheses → skeptic'],
    ['Execution', 'subagents attack the sandbox'],
    ['Verification', 'every PoC is replayed from scratch'],
    ['Decision', 'approve or send back to the partner']
  ];
  return `<div class="stepper">${items
    .map((it, i) => `<div class="step ${i < cur ? 'done' : ''} ${i === cur && scan.status !== 'failed' ? 'cur' : ''}"><b>${it[0]}</b><small>${it[1]}</small></div>`)
    .join('')}</div>`;
}

function nowSentence(d) {
  const s = d.scan;
  if (s.status === 'running') {
    const last = [...S.feed].reverse().find((e) => e.kind !== 'step') || S.feed[S.feed.length - 1];
    return `<p class="now">Now: <b>${esc(STAGE[s.stage] || s.stage)}</b>.</p>${last ? `<p class="muted" style="margin:4px 0 0">${esc(last.text)}</p>` : ''}`;
  }
  if (s.status === 'failed') return `<p class="now">The scan stopped: ${esc(s.error)}</p>`;
  const st = s.stats || {};
  const took = st.duration_ms ? ` in ${dur(st.duration_ms)}` : '';
  if (s.status === 'awaiting_decision')
    return `<p class="now">Scan finished${took}. <b>${pl(st.reproduced || 0, 'vulnerability', 'vulnerabilities')} exploited</b>, ${st.static || 0} more found in code.</p><p class="muted" style="margin:4px 0 0">Review the findings and decide below.</p>`;
  return `<p class="now">Scan finished${took}. Decision: <b>${s.decision === 'approve' ? 'approved for the marketplace' : 'sent back to the partner for rework'}</b>.</p>`;
}

function renderOverview() {
  const d = S.detail;
  const s = d.scan;
  const hy = d.hypotheses;
  const sp = s.spent || {};
  const killed = hy.filter((h) => h.status === 'killed').length;
  const reproduced = Math.max(d.findings.filter((f) => f.status === 'reproduced').length, hy.filter((h) => h.status === 'confirmed').length);
  return `<section class="scan-grid">
      <div class="card">${nowSentence(d)}${stepper(s)}</div>
      <div class="card gauge">${gauge(s.risk_score)}
        ${s.verdict_hint ? `<div class="verdict ${esc(s.verdict_hint)}">${s.verdict_hint === 'rework' ? 'Recommendation: rework' : 'Recommendation: approve'}</div>` : ''}</div>
    </section>
    <div class="stats">
      <div class="stat good"><b>${reproduced}</b><span>exploited</span></div>
      <div class="stat"><b>${Math.max(0, d.findings.length - reproduced)}</b><span>found in code</span></div>
      <div class="stat"><b>${hy.length}</b><span>hypotheses</span></div>
      <div class="stat"><b>${killed}</b><span>killed by skeptic</span></div>
      <div class="stat"><b>${sp.reused || 0}</b><span>re-checks skipped</span></div>
      <div class="stat"><b>${sp.http_requests || 0}</b><span>requests to target</span></div>
      <div class="stat bad"><b>${d.traffic.blocked}</b><span>blocked at boundary</span></div>
    </div>
    ${decisionBlock(s, d)}
    <div class="section-title" style="margin-top:6px">Activity</div>
    ${renderFeed()}`;
}

function decisionBlock(s, d) {
  if (s.status === 'awaiting_decision') {
    const top = d.findings.filter((f) => f.severity === 'critical' || f.severity === 'high');
    const suggestion = top.length ? 'Fix before resubmitting:\n' + top.map((f) => `— ${f.id}: ${f.title}`).join('\n') : 'No critical or high vulnerabilities.';
    return `<div class="card decision" style="margin-bottom:18px">
      <h2>Your decision</h2>
      <p class="muted" style="margin:0">Agents only recommend. Admission to the bank marketplace is the operator’s call; it goes to the audit log, memory and mPaaS.</p>
      <textarea id="note" placeholder="Comment for the partner">${esc(suggestion)}</textarea>
      <div class="row"><button class="btn warn" data-action="decide" data-decision="rework">Send back for rework</button>
      <button class="btn" data-action="decide" data-decision="approve">Approve for marketplace</button></div></div>`;
  }
  if (s.decision) {
    return `<div class="card decided ${esc(s.decision)}" style="margin-bottom:18px"><b>${s.decision === 'approve' ? 'Approved for the marketplace' : 'Sent back to the partner for rework'}</b>
      <span class="muted"> · ${esc(s.decided_by)} · ${esc(date(s.decided_at))}</span>${s.decision_note ? `<pre style="margin-top:8px;font-family:inherit;font-size:14px">${esc(s.decision_note)}</pre>` : ''}</div>`;
  }
  return '';
}

function roleOf(e) {
  const r = ROLES[e.actor] || { n: e.actor, c: '#9d9ea3', i: '?' };
  const worker = e.data && e.data.worker;
  return { ...r, n: e.actor === 'worker' && worker ? `${r.n} ${worker}` : r.n };
}

function renderFeed() {
  const f = S.feedFilter;
  const list = S.feed.filter((e) =>
    f === 'all' ? true : f === 'main' ? e.kind !== 'step' : f === 'agents' ? ['planner', 'skeptic', 'worker', 'verifier'].includes(e.actor) : e.actor === 'scope-proxy' || e.kind === 'target-down'
  );
  const pills = [
    ['main', 'Key events'],
    ['all', 'Everything'],
    ['agents', 'Agents'],
    ['boundary', 'Boundary']
  ];
  return `<div class="feed-filter">${pills.map(([k, n]) => `<button class="pill ${f === k ? 'on' : ''}" data-feed="${k}">${n}</button>`).join('')}</div>
  <div class="card"><div class="feed">${
    list.length
      ? list
          .slice(-300)
          .map((e) => {
            const r = roleOf(e);
            return `<div class="ev k-${esc(e.kind)}"><div class="ava" style="background:${r.c}">${esc(r.i)}</div>
            <div><div class="who">${esc(r.n)}</div><div class="txt">${esc(e.text)}</div></div><time>${esc(time(e.at))}</time></div>`;
          })
          .join('')
      : '<div class="empty">Quiet so far…</div>'
  }</div></div>`;
}

function renderBoard() {
  const hy = S.detail.hypotheses;
  const cols = [
    ['On the board', (h) => h.status === 'proposed' || h.status === 'accepted'],
    ['Killed by skeptic', (h) => h.status === 'killed'],
    ['In progress', (h) => h.status === 'in_progress' || h.status === 'verifying'],
    ['Confirmed', (h) => h.status === 'confirmed'],
    ['Not confirmed / not tested', (h) => ['not_confirmed', 'not_reproduced', 'skipped', 'inconclusive'].includes(h.status)]
  ];
  const card = (h) => {
    const note =
      h.status === 'killed'
        ? h.skeptic_note
        : h.status === 'confirmed'
          ? `Exploited and replayed → ${h.finding_id || ''}`
          : ['not_confirmed', 'not_reproduced', 'skipped', 'inconclusive'].includes(h.status)
            ? h.result_note
            : h.status === 'verifying'
              ? 'Verifier is replaying the PoC…'
              : h.status === 'accepted'
                ? h.skeptic_note
                : h.rationale;
    return `<div class="hyp ${esc(h.status)}" data-hyp="${esc(h.id)}" style="cursor:pointer" title="Open the worker session"><div class="row" style="gap:6px"><span class="id">${esc(h.id)}</span>${sevChip(h.severity)}
      ${h.skeptic_score != null ? `<span class="score">· ${Math.round(h.skeptic_score * 100)}%</span>` : ''}</div>
      <b>${esc(h.title)}</b><div class="ep">${esc(h.endpoint)}</div>
      ${h.worker ? `<span class="worker">${esc(h.worker)}</span>` : ''}${h.author === 'Главный агент' ? ' <span class="tag">second wave</span>' : ''}
      ${note ? `<div class="note">${esc(note)}</div>` : ''}</div>`;
  };
  return `<p class="muted" style="margin-top:0">Hypothesis = endpoint × attack class. The planner writes them, the skeptic kills weak ones, subagents take the rest, the verifier confirms. Click a card to open its worker session.</p>
    <div class="board">${cols
      .map(([n, fn]) => {
        const list = hy.filter(fn);
        return `<div class="col"><h3>${n}<span>${list.length}</span></h3>${list.map(card).join('')}</div>`;
      })
      .join('')}</div>`;
}

function evButtons(evs) {
  if (!evs || !evs.length) return '';
  const e = evs[0];
  const more = evs.length > 1 ? ` <span class="muted">and ${evs.length - 1} more</span>` : '';
  return `<div style="margin-top:4px;font-size:12px" class="muted">evidence: <button class="ev-link" data-sha="${esc(e.req_sha)}" data-title="Request">request ${esc(e.req_sha.slice(0, 10))}…</button>
    · <button class="ev-link" data-sha="${esc(e.resp_sha)}" data-title="Response">response ${esc(e.resp_sha.slice(0, 10))}…</button>${more}</div>`;
}

function findingCard(f, scanId) {
  const p = f.proof;
  const loc = `${f.file}:${f.line}`;
  const how =
    f.status === 'reproduced' && p
      ? `<details class="how" data-fid="${esc(f.id)}" ${S.open.has(f.id) ? 'open' : ''}>
          <summary>How it was proven: ${pl(p.steps.length, 'step')}, worker ${esc(p.worker)} and the verifier — independently</summary>
          <div class="how-body"><p>${esc(p.summary)}</p>
          <ul class="checks">${p.checks
            .map((c) => `<li class="${c.ok ? '' : 'no'}">${esc(c.note || 'check')}${c.detail && c.detail !== c.note ? ` <span class="muted">— ${esc(c.detail)}</span>` : ''}</li>`)
            .join('')}</ul>
          ${p.steps
            .map(
              (s, i) => `<div class="pstep"><div class="ttl">${i + 1}. ${esc(s.title)} ${s.status != null ? `<span class="muted">→ ${s.statuses ? esc(s.statuses.join(' ')) : esc(s.status)}</span>` : ''}</div>
              <pre>${esc(s.request)}</pre>${s.body ? `<pre>${esc(s.body.slice(0, 700))}</pre>` : ''}${evButtons(s.evidence)}</div>`
            )
            .join('')}
          </div></details>`
      : p && p.target_down
        ? (() => {
            const d = p.target_down;
            const req = (t) => `<div class="pstep"><div class="ttl">${esc(t.method)} <span class="muted">${esc(t.url)}</span> <span class="muted">· ${esc(actor(t.actor))} → ${t.status === 502 && t.error ? 'no answer: ' + esc(t.error) : esc(t.status)}</span></div>${evButtons([t])}</div>`;
            return `<details class="how" data-fid="${esc(f.id)}" ${S.open.has(f.id) ? 'open' : ''}><summary>How it was found: the target stopped answering mid-scan</summary><div class="how-body">
            <p>${esc(date(d.at))} the target stopped answering${d.times > 1 ? ` (${d.times} times during the scan)` : ''}; the watchdog paused the agents and ${d.recovered ? `the target came back after ${Math.max(1, Math.round(d.down_ms / 1000))} s` : 'the target did not come back'}.
            ${d.sure ? 'The connection broke while the server was handling the request below — the process died on it.' : 'The requests below were the last ones it answered; one of them most likely brought it down. Check the partner server log at this time.'}
            Not replayed automatically: replaying would take the partner server down again.</p>
            <div class="group-title" style="margin:8px 0 4px">${d.sure ? (d.suspects.length > 1 ? 'Requests that crashed it' : 'Request that crashed it') : 'Last requests before the crash'}</div>${d.suspects.map(req).join('')}
            ${d.first_fail && !d.sure ? `<div class="group-title" style="margin:8px 0 4px">First request left without an answer</div>${req(d.first_fail)}` : ''}</div></details>`;
          })()
        : f.source === 'sca'
        ? `<details class="how" data-fid="${esc(f.id)}" ${S.open.has(f.id) ? 'open' : ''}><summary>How it was found: dependency audit (SCA)</summary><div class="how-body">
          The platform took only the package manifests (package.json and the lock file), resolved versions without running any partner code or install scripts, and checked them with <b>npm audit</b> against the GitHub advisory database. Advisories: ${esc(f.impact)}</div></details>`
        : p && p.code_review
        ? `<details class="how" data-fid="${esc(f.id)}" ${S.open.has(f.id) ? 'open' : ''}><summary>How it was found: agent code review</summary><div class="how-body">
          The agent read the package and pointed at the line; the quote was checked against the file mechanically. Then ${esc(p.confirmed_by || 'the verifier')} re-checked it${p.verdict ? ` — verdict “${esc(p.verdict)}”` : ''}.
          ${p.verifier_note ? `<p class="muted">${esc(p.verifier_note)}</p>` : ''}</div></details>`
        : `<details class="how" data-fid="${esc(f.id)}" ${S.open.has(f.id) ? 'open' : ''}><summary>How it was found</summary><div class="how-body">
          Platform rule <b>${esc(f.rule_id)}</b>. The quote was checked against the file mechanically — it is a line from the partner package, not a model paraphrase.
          ${f.side === 'server' ? ' Not confirmed by attack: either it cannot be tested by a request, or the hypothesis did not hold.' : ' Client side: the mini-app front end is checked from its code.'}</div></details>`;
  const sid = scanId || S.scanId;
  return `<div class="card find">
    <div class="find-head"><span class="fid">${esc(f.id)}</span>${sevChip(f.severity)}${evChip(f)}
      <span class="muted">${f.side === 'server' ? 'partner server' : 'mini-app'} · ${esc(CAT[f.category] || f.category)}${f.hypothesis_id ? ' · ' + esc(f.hypothesis_id) : ''}</span></div>
    <h3>${esc(f.title)}</h3>
    ${f.plain ? `<p class="plain">${esc(f.plain)}</p>` : ''}
    <dl class="kv">
      ${f.impact && f.impact !== f.plain ? `<dt>Impact</dt><dd>${esc(f.impact)}</dd>` : ''}
      <dt>Fix</dt><dd>${esc(f.fix)}</dd>
      <dt>${f.status === 'observed' ? 'Request' : 'Code'}</dt><dd><div class="codeline">${f.file ? `<div class="loc"><a href="#/workspace/${esc(sid)}?path=${encodeURIComponent(f.file)}">${esc(loc)}</a></div>` : ''}<code>${esc(f.code_evidence)}</code></div></dd>
    </dl>${how}</div>`;
}

function renderFindings() {
  const all = S.detail.findings;
  if (!all.length) return `<div class="card empty">${S.detail.scan.status === 'running' ? 'Findings appear when the scan finishes.' : 'No findings.'}</div>`;
  const ff = S.findFilter;
  const list = all.filter((f) => ff === 'all' || (ff === 'reproduced' ? live(f) : !live(f)));
  const rep = list.filter(live);
  const stat = list.filter((f) => !live(f));
  const pills = [
    ['all', `All · ${all.length}`],
    ['reproduced', `Exploited · ${all.filter(live).length}`],
    ['static', `Code only · ${all.filter((f) => !live(f)).length}`]
  ];
  const where = S.detail.scan.target && S.detail.scan.target.kind === 'remote' ? 'on the partner dev server' : 'in the sandbox';
  return `<div class="feed-filter">${pills.map(([k, n]) => `<button class="pill ${ff === k ? 'on' : ''}" data-ffilter="${k}">${n}</button>`).join('')}</div>
    ${rep.length ? `<div class="group-title">Exploited ${where} and replayed by the verifier</div>${rep.map((f) => findingCard(f)).join('')}` : ''}
    ${stat.length ? `<div class="group-title">Found in code</div>${stat.map((f) => findingCard(f)).join('')}` : ''}`;
}

function trafficRows(rows, withApp) {
  return rows.length
    ? rows
        .map(
          (t) => `<tr class="click ${esc(t.decision)}" data-traffic="${t.id}"><td>${esc(time(t.at))}</td>${withApp ? `<td><small>${esc(t.app_name || '—')}</small></td>` : ''}<td>${esc(actor(t.actor))}</td>
        <td class="url"><div class="clip" title="${esc(t.url)}"><span class="method">${esc(t.method)}</span> ${esc(t.url)}</div></td>
        <td class="dec ${esc(t.decision)}">${t.decision === 'allow' ? '✓ allowed' : '⛔ ' + esc(t.reason)}</td><td>${esc(t.status == null ? '—' : t.status)} <span class="muted">${esc(t.ms == null ? '' : t.ms + ' ms')}</span></td></tr>`
        )
        .join('')
    : `<tr><td colspan="${withApp ? 6 : 5}" class="empty">No traffic.</td></tr>`;
}

function renderBoundary() {
  const d = S.detail;
  const who = { agent: 'Agents', target: 'Target', any: 'Everyone' };
  const tf = S.trafficFilter;
  return `<div class="grid-2">
    <div class="card"><h2>Scan scope</h2><p class="muted" style="margin-top:0">Default-deny: only what is listed below is allowed. Every request is logged; request and response bodies are stored by sha256.</p>
      <div class="scope-list">${d.scope
        .map((r) => `<div class="scope-item"><span class="arrow">${esc(who[r.actor] || r.actor)} → ${esc(r.host)}${r.port ? ':' + esc(r.port) : ''}</span><span class="muted">${esc(r.note || '')}</span></div>`)
        .join('')}<div class="scope-item deny"><span class="arrow">Everything else → denied</span><span>internet, internal network, the platform itself, cloud metadata</span></div></div></div>
    <div class="card"><h2>Counters</h2><div class="grid-2" style="gap:10px">
      <div class="stat-card"><b>${d.traffic.total}</b><span>requests through the boundary</span></div>
      <div class="stat-card"><b style="color:var(--high)">${d.traffic.blocked}</b><span>blocked</span></div>
      <div class="stat-card"><b>${d.traffic.target}</b><span>outbound requests by the target</span></div>
      <div class="stat-card"><b style="color:var(--high)">${d.traffic.blocked_target}</b><span>of them not let out</span></div></div>
      <p class="muted">Outbound requests by the target are what the partner server tried to do on its own: SMS gateway, SSRF links. Without the boundary such a request would reach the bank’s internal network.</p></div>
  </div>
  <div class="feed-filter" style="margin-top:16px">${[
    ['all', 'All traffic'],
    ['blocked', 'Blocked only'],
    ['target', 'Target outbound']
  ]
    .map(([k, n]) => `<button class="pill ${tf === k ? 'on' : ''}" data-tfilter="${k}">${n}</button>`)
    .join('')}</div>
  <div class="table-wrap"><table><thead><tr><th>Time</th><th>Who</th><th>Request</th><th>Decision</th><th>Response</th></tr></thead><tbody>${trafficRows(S.traffic, false)}</tbody></table></div>`;
}

function meter(label, used, limit, note) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return `<div class="card meter ${pct > 80 ? 'hot' : ''}"><b>${label}</b><div class="bar"><i style="width:${pct}%"></i></div>
    <div class="row"><span>${num(used)} of ${num(limit)}</span><span class="spacer"></span><span class="muted">${note || pct + ' %'}</span></div></div>`;
}

function renderBudget() {
  const s = S.detail.scan;
  const b = s.budget || {};
  const sp = s.spent || {};
  const started = s.started_at ? new Date(s.started_at).getTime() : Date.now();
  const end = s.finished_at ? new Date(s.finished_at).getTime() : Date.now();
  const minutes = Math.max(0, (end - started) / 60000);
  const accepted = S.detail.hypotheses.filter((h) => h.status !== 'killed').length;
  return `<p class="muted" style="margin-top:0">Budgets are enforced by the orchestrator — plain code, not the model. DeepSeek cache hits count with weight 0.1, since they cost about ten times less.
    When a budget runs out, remaining hypotheses are marked “skipped”: the scan never hangs and never burns money.</p>
  <div class="meters">
    ${meter('Requests to target', sp.http_requests || 0, b.http_requests || 0)}
    ${meter('LLM tokens (billable)', sp.llm_tokens || 0, b.llm_tokens || 0, s.mode === 'llm' ? `${sp.llm_calls || 0} calls · ${fmtTok(sp.llm_cache || 0)} from cache` : 'no LLM in this mode')}
    ${meter('Time, minutes', Math.round(minutes * 10) / 10, b.minutes || 0)}
    ${meter('Subagents', sp.workers || 0, Math.max(accepted, sp.workers || 0), `up to ${b.max_workers} at once, ${b.worker_steps} steps each`)}
    ${meter('Re-checks skipped', sp.reused || 0, Math.max(1, accepted), 'same code already checked')}
    ${meter('Blocked by boundary', sp.blocked_requests || 0, Math.max(1, (sp.http_requests || 0) + (sp.blocked_requests || 0)), 'of all requests')}
  </div>`;
}

function renderAudit() {
  return `<p class="muted" style="margin-top:0">Every action of agents and operators: who, what, on which object. Agents never write to the database directly — only through tools, and all of it is here.</p>
  <div class="table-wrap"><table><thead><tr><th>Time</th><th>Who</th><th>Action</th><th>Object</th><th>Details</th></tr></thead><tbody>${
    S.audit.length
      ? S.audit
          .map(
            (a) => `<tr><td>${esc(time(a.at))}</td><td>${esc(a.actor)}</td><td class="mono">${esc(a.action)}</td><td class="url"><div class="clip" title="${esc(a.target)}">${esc(a.target)}</div></td>
          <td class="mono muted" style="font-size:11.5px">${esc(a.detail ? JSON.stringify(a.detail).slice(0, 140) : '')}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="5" class="empty">Loading…</td></tr>'
  }</tbody></table></div>`;
}

// ---------- findings (all tasks) ----------
async function viewFindings() {
  page('findings', 'Findings');
  await loadOverview();
  S.gfind.rows = await api('/api/findings');
  const rows = S.gfind.rows.filter(inScope);
  const counts = {};
  for (const f of rows) counts[f.severity] = (counts[f.severity] || 0) + 1;
  app.innerHTML = `<div class="page-head"><div><h1>Findings</h1><p>Vulnerabilities from every scan. <b>Exploited</b> — the PoC was replayed by the verifier; <b>code</b> — a platform rule or agent code review, with an exact quote.</p></div></div>
    <div class="table-wrap"><div class="filters"><input class="search-in" id="gf-q" placeholder="Search title, file, app" value="${esc(S.gfind.q)}">
      <select id="gf-sev"><option value="all">All severities</option>${Object.entries(SEV).map(([k, n]) => `<option value="${k}" ${S.gfind.sev === k ? 'selected' : ''}>${n}${counts[k] ? ' · ' + counts[k] : ''}</option>`).join('')}</select>
      <select id="gf-ev"><option value="all">Any evidence</option><option value="reproduced" ${S.gfind.ev === 'reproduced' ? 'selected' : ''}>Exploited</option><option value="code" ${S.gfind.ev === 'code' ? 'selected' : ''}>Code only</option></select>
      <span class="count" id="gf-count"></span></div>
    <table><thead><tr><th>Evidence</th><th>ID</th><th>Finding</th><th>Severity</th><th>Source</th><th>Where</th><th>App</th><th>Task</th></tr></thead><tbody id="gf-body"></tbody></table></div>`;
  $('#gf-q').addEventListener('input', (e) => {
    S.gfind.q = e.target.value;
    renderGFind();
  });
  $('#gf-sev').addEventListener('change', (e) => {
    S.gfind.sev = e.target.value;
    renderGFind();
  });
  $('#gf-ev').addEventListener('change', (e) => {
    S.gfind.ev = e.target.value;
    renderGFind();
  });
  renderGFind();
}

function renderGFind() {
  const q = S.gfind.q.toLowerCase();
  const all = S.gfind.rows.filter(inScope);
  const rows = all.filter(
    (f) =>
      (S.gfind.sev === 'all' || f.severity === S.gfind.sev) &&
      (S.gfind.ev === 'all' || (S.gfind.ev === 'reproduced' ? live(f) : !live(f))) &&
      (!q || `${f.title} ${f.file} ${f.app_name}`.toLowerCase().includes(q))
  );
  $('#gf-count').textContent = `${rows.length} of ${all.length}`;
  $('#gf-body').innerHTML = rows.length
    ? rows
        .map(
          (f) => `<tr class="click" data-finding="${esc(f.scan_id)}|${esc(f.id)}"><td>${evChip(f)}</td><td class="mono muted" style="font-size:12px">${esc(f.id)}</td>
      <td><b style="font-weight:500">${esc(f.title)}</b><br><small>${esc(CAT[f.category] || f.category)} · ${f.side === 'server' ? 'server' : 'mini-app'}</small></td>
      <td>${sevChip(f.severity)}</td><td><small>${f.status === 'reproduced' ? 'attack + replay' : f.status === 'observed' ? 'target crashed' : f.source === 'sca' ? 'dependency audit' : f.source === 'agent' ? 'agent code review' : 'platform rule'}</small></td>
      ${pathCell(f.file, f.line)}<td class="nowrap">${esc(f.app_name)} ${esc(f.version)}</td><td class="mono" style="font-size:12px">${esc(f.scan_id)}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="8" class="empty">Nothing found.</td></tr>';
}

async function openFinding(scanId, fid) {
  openDrawer(fid, '<div class="loading">Loading…</div>');
  try {
    const d = await api('/api/scans/' + scanId);
    const f = d.findings.find((x) => x.id === fid);
    if (!f) throw new Error('finding not found');
    S.open.add(f.id);
    $('#drawer-title').textContent = `${f.id} · ${d.scan.app_name} ${d.scan.version}`;
    $('#drawer-body').innerHTML = `${findingCard(f, scanId)}<div class="row" style="margin-top:14px"><a class="btn ghost sm" href="#/scan/${esc(scanId)}/findings">Open task</a>
      ${f.hypothesis_id ? `<button class="btn ghost sm" data-hyp="${esc(f.hypothesis_id)}" data-scan="${esc(scanId)}">Worker session</button>` : ''}</div>`;
  } catch (e) {
    $('#drawer-body').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

// ---------- traffic (all tasks) ----------
async function viewTraffic() {
  page('traffic', 'Traffic');
  await loadOverview();
  const r = await api('/api/traffic' + (S.gtraffic.f === 'all' ? '' : '?filter=' + S.gtraffic.f));
  S.gtraffic.rows = r.rows;
  S.gtraffic.totals = r.totals || {};
  const t = S.gtraffic.totals;
  app.innerHTML = `<div class="page-head"><div><h1>Traffic</h1><p>Every request that crossed the scope proxy — from agents and from the target itself. Default-deny: anything outside a scan’s scope is blocked and recorded.</p></div></div>
    <div class="kpis">
      <div class="kpi"><span class="lbl">${ico('refresh')}Requests</span><b>${num(t.total)}</b><small class="muted">all scans</small></div>
      <div class="kpi bad"><span class="lbl">${ico('shield')}Blocked</span><b>${num(t.blocked)}</b><small class="muted">outside the scope</small></div>
      <div class="kpi"><span class="lbl">${ico('target')}Target outbound</span><b>${num(t.target)}</b><small class="muted">initiated by partner servers</small></div>
      <div class="kpi"><span class="lbl">${ico('cpu')}Hosts</span><b>${num(t.hosts)}</b><small class="muted">distinct destinations</small></div>
    </div>
    <div class="table-wrap"><div class="filters"><input class="search-in" id="tr-q" placeholder="Search URL or host" value="${esc(S.gtraffic.q)}">
      <select id="tr-f"><option value="all">All traffic</option><option value="blocked" ${S.gtraffic.f === 'blocked' ? 'selected' : ''}>Blocked only</option><option value="target" ${S.gtraffic.f === 'target' ? 'selected' : ''}>Target outbound</option></select>
      <span class="count" id="tr-count"></span></div>
    <table><thead><tr><th>Time</th><th>App</th><th>Who</th><th>Request</th><th>Decision</th><th>Response</th></tr></thead><tbody id="tr-body"></tbody></table></div>`;
  $('#tr-q').addEventListener('input', (e) => {
    S.gtraffic.q = e.target.value;
    renderGTraffic();
  });
  $('#tr-f').addEventListener('change', (e) => {
    S.gtraffic.f = e.target.value;
    viewTraffic();
  });
  renderGTraffic();
}

function renderGTraffic() {
  const q = S.gtraffic.q.toLowerCase();
  const rows = S.gtraffic.rows.filter(inScope).filter((t) => !q || `${t.url} ${t.host}`.toLowerCase().includes(q));
  $('#tr-count').textContent = `${rows.length} shown (latest 400)`;
  $('#tr-body').innerHTML = trafficRows(rows, true);
}

async function openTraffic(id) {
  const t = S.gtraffic.rows.concat(S.traffic, S.browser.rows).find((x) => x.id === id);
  if (!t) return;
  openDrawer(`${t.method} ${t.url}`, '<div class="loading">Loading…</div>');
  const get = async (sha) => {
    if (!sha) return '—';
    const r = await fetch('/api/evidence/' + sha);
    return r.ok ? prettyHttp(await r.text()) : 'not stored';
  };
  const [req, resp] = await Promise.all([get(t.req_sha), get(t.resp_sha)]);
  $('#drawer-body').innerHTML = `<dl class="kvt"><dt>Time</dt><dd>${esc(date(t.at))}</dd><dt>Who</dt><dd>${esc(actor(t.actor))}</dd>
    <dt>Destination</dt><dd class="mono">${esc(t.host)}${t.port ? ':' + esc(t.port) : ''}</dd>
    <dt>Decision</dt><dd class="dec ${esc(t.decision)}">${t.decision === 'allow' ? '✓ allowed' : '⛔ ' + esc(t.reason)}</dd>
    <dt>Response</dt><dd>${esc(t.status == null ? '—' : t.status)} · ${esc(t.ms == null ? '—' : t.ms + ' ms')}</dd>
    ${t.scan_id ? `<dt>Task</dt><dd><a href="#/scan/${esc(t.scan_id)}/boundary">${esc(t.scan_id)}</a></dd>` : ''}</dl>
    <div class="section-title" style="margin-top:0">Request ${t.req_sha ? `<span class="mono muted">sha256 ${esc(t.req_sha.slice(0, 12))}…</span>` : ''}</div><pre>${esc(req)}</pre>
    <div class="section-title">Response ${t.resp_sha ? `<span class="mono muted">sha256 ${esc(t.resp_sha.slice(0, 12))}…</span>` : ''}</div><pre>${esc(resp)}</pre>`;
}

// ---------- browser: what the agents actually saw ----------
async function viewBrowser() {
  page('browser', 'Browser', true);
  await loadOverview();
  const r = await api('/api/traffic');
  S.browser.rows = r.rows.filter((t) => t.decision === 'allow' && t.actor !== 'цель' && t.resp_sha).filter(inScope);
  app.innerHTML = `<div class="split">
    <div class="card"><div class="pane-h"><input class="search-in" id="br-q" placeholder="Filter by URL" value="${esc(S.browser.q)}"></div><div class="pane-scroll" id="br-list"></div></div>
    <div class="card" id="br-view"></div></div>`;
  $('#br-q').addEventListener('input', (e) => {
    S.browser.q = e.target.value;
    renderBrowserList();
  });
  if (!S.browser.rows.some((t) => t.id === S.browser.sel)) S.browser.sel = S.browser.rows.length ? S.browser.rows[0].id : null;
  renderBrowserList();
  await renderBrowserView();
}

function renderBrowserList() {
  const q = S.browser.q.toLowerCase();
  const rows = S.browser.rows.filter((t) => !q || t.url.toLowerCase().includes(q));
  $('#br-list').innerHTML = rows.length
    ? rows
        .map(
          (t) => `<button class="li mono ${S.browser.sel === t.id ? 'on' : ''}" data-br="${t.id}"><div class="row"><span class="method">${esc(t.method)}</span><b style="flex:1">${esc(t.url.replace(/^https?:\/\/[^/]+/, '') || '/')}</b><small>${esc(t.status)}</small></div>
          <small>${esc(t.app_name || '')} · ${esc(actor(t.actor))} · ${esc(time(t.at))}</small></button>`
        )
        .join('')
    : '<div class="empty">No pages yet. Agents’ requests to the target appear here.</div>';
}

async function renderBrowserView() {
  const box = $('#br-view');
  const t = S.browser.rows.find((x) => x.id === S.browser.sel);
  if (!t) {
    box.innerHTML = '<div class="empty">Pick a request on the left.</div>';
    return;
  }
  const v = S.browser.view;
  box.innerHTML = `<div class="url-bar"><span class="method">${esc(t.method)}</span><span class="addr">${esc(t.url)}</span><span class="pill-st ${t.status >= 400 ? 'rework' : 'done'}">${esc(t.status)}</span><span class="muted" style="font-size:12.5px">${esc(t.ms)} ms</span></div>
    <div class="pane-h"><div class="seg">${[
      ['response', 'Response body'],
      ['headers', 'Headers'],
      ['request', 'Request']
    ]
      .map(([k, n]) => `<button class="${v === k ? 'on' : ''}" data-brview="${k}">${n}</button>`)
      .join('')}</div><span class="spacer"></span><button class="btn ghost sm" data-traffic="${t.id}">Details</button></div>
    <div class="code-pane"><pre id="br-body">Loading…</pre></div>`;
  const sha = v === 'request' ? t.req_sha : t.resp_sha;
  const r = await fetch('/api/evidence/' + sha);
  const text = r.ok ? await r.text() : 'not stored';
  if (S.browser.sel !== t.id || S.browser.view !== v || !$('#br-body')) return;
  const p = splitHttp(text);
  const shown = v === 'response' ? p.body : v === 'headers' ? p.head || '(no headers stored)' : prettyHttp(text);
  $('#br-body').textContent = shown.slice(0, 200000);
}

// ---------- tool execution ----------
async function viewToolExec(name) {
  page('tool-exec', 'Tool Execution');
  await loadOverview();
  S.tools.name = name || '';
  const r = await api('/api/tool-calls' + (S.tools.name ? '?name=' + encodeURIComponent(S.tools.name) : ''));
  S.tools.rows = r.rows;
  S.tools.stats = r.stats;
  app.innerHTML = `<div class="page-head"><div><h1>Tool Execution</h1><p>Every tool call made by every agent, with arguments and results. Click a row for the full payload.</p></div></div>
    <div class="feed-filter"><button class="pill ${!S.tools.name ? 'on' : ''}" data-toolf="">All · ${r.stats.reduce((a, s) => a + s.calls, 0)}</button>${r.stats
      .map((s) => `<button class="pill ${S.tools.name === s.name ? 'on' : ''}" data-toolf="${esc(s.name)}">${esc(s.name)} · ${s.calls}${s.failed ? ` ✗${s.failed}` : ''}</button>`)
      .join('')}</div>
    <div class="table-wrap"><div class="filters"><input class="search-in" id="te-q" placeholder="Search arguments" value="${esc(S.tools.q)}"><span class="count" id="te-count"></span></div>
    <table><thead><tr><th>Time</th><th>Tool</th><th>Arguments</th><th>Result</th><th>Agent</th><th>Task</th></tr></thead><tbody id="te-body"></tbody></table></div>`;
  $('#te-q').addEventListener('input', (e) => {
    S.tools.q = e.target.value;
    renderToolRows();
  });
  renderToolRows();
}

function renderToolRows() {
  const q = S.tools.q.toLowerCase();
  const rows = S.tools.rows.filter(inScope).filter((t) => !q || String(t.args).toLowerCase().includes(q));
  $('#te-count').textContent = `${rows.length} shown (latest 300)`;
  $('#te-body').innerHTML = rows.length
    ? rows
        .map(
          (t) => `<tr class="click" data-tcall="${t.id}"><td class="nowrap"><small>${esc(hm(t.at))}</small></td><td class="mono" style="font-size:12.5px;color:var(--brand-ink)">${esc(t.name)}</td>
        <td class="url"><div class="clip">${esc(toolArgs(t.name, t.args))}</div></td>
        <td class="nowrap">${t.ok === false ? '<span class="pf fail">ERROR</span>' : t.ok === true ? '<span class="pf pass">OK</span>' : '<span class="pf muted">—</span>'} <small class="muted">${t.result_size ? num(t.result_size) + ' ch' : ''}</small></td>
        <td><small class="sub" title="${esc(sessTitle(t.session_title || t.role || ''))}">${esc(sessTitle(t.session_title || t.role || ''))}</small></td><td class="mono" style="font-size:12px">${esc(t.scan_id)}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="6" class="empty">No tool calls yet — run a scan with AI agents.</td></tr>';
}

function openToolCall(id) {
  const t = S.tools.rows.find((x) => x.id === id);
  if (!t) return;
  openDrawer(`${t.name} · ${sessTitle(t.session_title || '')}`, `<dl class="kvt"><dt>Time</dt><dd>${esc(date(t.at))}</dd><dt>Agent</dt><dd>${esc(sessTitle(t.session_title || t.role))}</dd>
    <dt>Task</dt><dd><a href="#/scan/${esc(t.scan_id)}/sessions" data-opensess="${esc(t.session_id)}" data-scan="${esc(t.scan_id)}">${esc(t.scan_id)} → open session</a></dd>
    <dt>Result</dt><dd>${t.ok === false ? '<span class="pf fail">ERROR</span>' : t.ok === true ? '<span class="pf pass">OK</span>' : '—'} ${t.result_size ? num(t.result_size) + ' chars' : ''}</dd></dl>
    <div class="section-title" style="margin-top:0">Arguments</div><pre>${esc(prettyJson(t.args))}</pre>
    <div class="section-title">Result</div><pre>${esc(t.result || '—')}</pre>`);
}

// ---------- LLM recording ----------
async function viewLlm() {
  page('llm', 'LLM Recording');
  await loadOverview();
  const r = await api('/api/llm');
  const T = r.totals;
  const tin = Number(T.tok_in || 0);
  S.llm.rows = r.rows.filter(inScope);
  app.innerHTML = `<div class="page-head"><div><h1>LLM Recording</h1><p>Every agent session is recorded in Postgres: prompts, reasoning, tool calls and results. The model only receives what it needs — this is where everything else lives.</p></div></div>
    <div class="kpis">
      <div class="kpi"><span class="lbl">${ico('cpu')}Sessions</span><b>${num(T.sessions)}</b><small class="muted">${num(T.calls)} model calls</small></div>
      <div class="kpi"><span class="lbl">${ico('zap')}Input tokens</span><b>${fmtTok(tin)}</b><small class="muted">${fmtTok(T.tok_out)} output</small></div>
      <div class="kpi good"><span class="lbl">${ico('refresh')}From cache</span><b>${tin ? Math.round((Number(T.tok_cache) / tin) * 100) : 0}%</b><small class="muted">${fmtTok(T.tok_cache)} tokens at ~10% price</small></div>
      <div class="kpi"><span class="lbl">${ico('compress')}Context savings</span><b>${num(T.compactions)}</b><small class="muted">compactions · ${num(T.facts)} facts · ${num(T.verdict_cache)} cached verdicts</small></div>
    </div>
    <div class="dash"><div class="card wide" style="padding:0;overflow:hidden"><div class="card-h" style="padding:16px 18px 0"><h2>By model</h2></div>
      <table style="margin-top:6px"><thead><tr><th>Model</th><th>Sessions</th><th>Input</th><th>Cache</th><th>Output</th><th>Cache hit</th></tr></thead><tbody>${
        r.by_model
          .map(
            (m) => `<tr><td class="mono" style="font-size:12.5px">${esc(modelName(m.model))}</td><td>${m.sessions}</td><td>${fmtTok(m.tok_in)}</td><td>${fmtTok(m.tok_cache)}</td><td>${fmtTok(m.tok_out)}</td>
        <td style="min-width:140px">${m.tok_in ? `<div class="risk"><div class="risk-bar"><i style="width:${(m.tok_cache / m.tok_in) * 100}%;background:var(--brand)"></i></div><b>${Math.round((m.tok_cache / m.tok_in) * 100)}%</b></div>` : '—'}</td></tr>`
          )
          .join('') || '<tr><td colspan="6" class="empty">No sessions yet.</td></tr>'
      }</tbody></table></div>
      <div class="card"><h2>Why it is cheap</h2><ul class="plain-list" style="font-size:13.5px">
        <li>Identical worker system prompt → DeepSeek prefix cache.</li><li>Skills load on demand; only the index is in the prompt.</li>
        <li>Old tool results are compacted to <code>ctx_get N</code> references.</li><li>The root agent sees summaries and facts, never transcripts.</li>
        <li>Already-verified code + attack class is not re-checked.</li></ul></div></div>
    <div class="table-wrap"><div class="filters"><input class="search-in" id="llm-q" placeholder="Search title, task, summary" value="${esc(S.llm.q)}">
      <select id="llm-role"><option value="all">All roles</option>${AGENT_ROLES.map(([k, n]) => `<option value="${k}" ${S.llm.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="count" id="llm-count"></span></div>
    <table><thead><tr><th></th><th>Session</th><th>Role</th><th>Model</th><th>In</th><th>Cache</th><th>Out</th><th>Calls</th><th>Msgs</th><th>Task</th><th>Started</th></tr></thead><tbody id="llm-body"></tbody></table></div>`;
  $('#llm-q').addEventListener('input', (e) => {
    S.llm.q = e.target.value;
    renderLlmRows();
  });
  $('#llm-role').addEventListener('change', (e) => {
    S.llm.role = e.target.value;
    renderLlmRows();
  });
  renderLlmRows();
}

function renderLlmRows() {
  const q = S.llm.q.toLowerCase();
  const rows = S.llm.rows.filter((x) => (S.llm.role === 'all' || x.role === S.llm.role) && (!q || `${x.title} ${x.scan_id} ${x.summary} ${x.app_name}`.toLowerCase().includes(q)));
  $('#llm-count').textContent = pl(rows.length, 'session');
  $('#llm-body').innerHTML = rows.length
    ? rows
        .map(
          (x) => `<tr class="click" data-llmsess="${esc(x.id)}" data-scan="${esc(x.scan_id)}"><td>${stIcon(x.status)}</td><td><b style="font-weight:500">${esc(sessTitle(x.title))}</b>${x.summary ? `<br><small>${esc(String(x.summary).slice(0, 110))}</small>` : ''}</td>
        <td><small>${esc((AGENT_ROLES.find((r) => r[0] === x.role) || [0, x.role])[1])}</small></td><td class="mono" style="font-size:12px">${esc(modelName(x.model || '—'))}</td>
        <td class="num">${fmtTok(x.tok_in)}</td><td class="num">${fmtTok(x.tok_cache)}</td><td class="num">${fmtTok(x.tok_out)}</td><td class="num">${x.calls || 0}</td><td class="num">${x.messages}</td>
        <td><small>${esc(x.app_name || '')}</small><br><small class="mono muted">${esc(x.scan_id)}</small></td><td><small>${esc(hm(x.started_at))}</small></td></tr>`
        )
        .join('')
    : '<tr><td colspan="11" class="empty">No sessions.</td></tr>';
}

// ---------- assets ----------
async function viewAssets() {
  page('assets', 'Assets');
  await loadOverview();
  const rows = (await api('/api/assets')).filter((a) => !S.scope || a.app_id === S.scope);
  app.innerHTML = `<div class="page-head"><div><h1>Assets</h1><p>Mini-apps under control: versions, last scan, risk, open high-severity findings and the hosts agents were allowed to reach.</p></div>
    <a class="btn ghost" href="#/sync">${ico('upload')}Add via Asset Sync</a></div>
    <div class="table-wrap"><table><thead><tr><th>App</th><th>App ID</th><th>Versions</th><th>Scans</th><th>Last status</th><th>Risk</th><th>Critical + high</th><th>Hosts in scope</th><th>Sandbox</th><th></th></tr></thead><tbody>${
      rows.length
        ? rows
            .map(
              (a) => `<tr class="${a.last_scan_id ? 'click' : ''}" ${a.last_scan_id ? `data-href="#/scan/${esc(a.last_scan_id)}/overview"` : ''}>
          <td><b style="font-weight:500;white-space:nowrap">${esc(a.app_name)}</b><small class="sub" title="${esc(a.partner)}">${esc(a.partner)}</small></td><td class="mono" style="font-size:12px">${esc(a.app_id)}</td>
          <td>${(a.versions || []).map((v) => `<span class="tag">${esc(v)}</span>`).join('')}</td><td class="num">${a.scans}</td>
          <td>${a.last_status ? badge(a.last_status) : '<span class="muted">never scanned</span>'}</td><td style="min-width:110px">${riskBar(a.last_risk)}</td>
          <td class="num">${a.high ? `<b style="color:var(--crit)">${a.high}</b>` : 0}<small class="muted"> / ${a.findings}</small></td>
          <td class="url">${(a.hosts || []).filter(Boolean).slice(0, 3).map(esc).join('<br>') || '—'}</td>
          <td>${a.has_lab ? '<span class="pf pass">LIVE</span>' : '<span class="pf muted">CODE</span>'}</td>
          <td>${a.last_scan_id ? `<a class="act" href="#/scan/${esc(a.last_scan_id)}" title="Open last task">${ico('eye')}</a>` : ''}</td></tr>`
            )
            .join('')
        : '<tr><td colspan="10" class="empty">No assets yet.</td></tr>'
    }</tbody></table></div>`;
}

// ---------- workspace: package files ----------
async function viewWorkspace(scanId, path) {
  page('workspace', 'Workspace', true);
  await loadOverview();
  const tasks = S.scans.filter(inScope);
  const id = scanId || S.ws.scan || (tasks[0] || {}).id;
  if (!id) {
    app.innerHTML = '<div class="card empty">No tasks yet — package files appear here once a scan has run.</div>';
    return;
  }
  if (S.ws.scan !== id) {
    S.ws = { scan: id, files: [], path: null, q: '', findings: [], error: null };
    try {
      const [f, d] = await Promise.all([api(`/api/scans/${id}/files`), api('/api/scans/' + id)]);
      S.ws.files = f.files;
      S.ws.findings = d.findings;
    } catch (e) {
      S.ws.error = e.message;
    }
  }
  if (path) S.ws.path = path;
  if (!S.ws.path && S.ws.files.length) {
    const withFinding = S.ws.files.find((f) => S.ws.findings.some((x) => x.file === f.path));
    S.ws.path = (withFinding || S.ws.files.find((f) => /app\.json$/.test(f.path)) || S.ws.files[0]).path;
  }
  app.innerHTML = `<div class="split">
    <div class="card"><div class="pane-h"><select id="ws-scan">${tasks.map((s) => `<option value="${esc(s.id)}" ${s.id === id ? 'selected' : ''}>${esc(s.app_name)} ${esc(s.version)} · ${esc(s.id)}</option>`).join('')}</select>
      <input class="search-in" id="ws-q" placeholder="Filter files" value="${esc(S.ws.q)}"></div><div class="pane-scroll" id="ws-list"></div></div>
    <div class="card" id="ws-view"></div></div>`;
  $('#ws-scan').addEventListener('change', (e) => (location.hash = '#/workspace/' + e.target.value));
  $('#ws-q').addEventListener('input', (e) => {
    S.ws.q = e.target.value;
    renderWsList();
  });
  renderWsList();
  await renderWsFile();
}

function renderWsList() {
  if (S.ws.error) {
    $('#ws-list').innerHTML = `<div class="empty">${esc(S.ws.error)}</div>`;
    return;
  }
  const q = S.ws.q.toLowerCase();
  const hits = new Map();
  for (const f of S.ws.findings) hits.set(f.file, (hits.get(f.file) || 0) + 1);
  const files = S.ws.files.filter((f) => !q || f.path.toLowerCase().includes(q));
  let lastDir = null;
  const out = [];
  for (const f of files) {
    const i = f.path.lastIndexOf('/');
    const dir = i < 0 ? '' : f.path.slice(0, i);
    if (dir !== lastDir) {
      out.push(`<div class="tree-dir">${esc(dir || '/')}</div>`);
      lastDir = dir;
    }
    const n = hits.get(f.path);
    out.push(
      `<button class="li mono ${S.ws.path === f.path ? 'on' : ''}" data-wsfile="${esc(f.path)}"><div class="row"><b style="flex:1">${esc(f.path.slice(i + 1))}</b>${
        n ? `<span class="sev high">${n}</span>` : `<small>${f.size > 1024 ? Math.round(f.size / 1024) + ' KB' : f.size + ' B'}</small>`
      }</div></button>`
    );
  }
  $('#ws-list').innerHTML = out.join('') || '<div class="empty">No files.</div>';
}

async function renderWsFile() {
  const box = $('#ws-view');
  if (!S.ws.path) {
    box.innerHTML = '<div class="empty">Pick a file.</div>';
    return;
  }
  const p = S.ws.path;
  box.innerHTML = '<div class="loading">Loading…</div>';
  let f;
  try {
    f = await api(`/api/scans/${S.ws.scan}/file?path=${encodeURIComponent(p)}`);
  } catch (e) {
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }
  if (S.ws.path !== p) return;
  const fnd = S.ws.findings.filter((x) => x.file === p);
  const lines = new Set(fnd.map((x) => Number(x.line)));
  const body = f.binary
    ? '<div class="empty">Binary file — not shown.</div>'
    : `<div class="code-view"><table>${f.content
        .split('\n')
        .map((l, i) => `<tr class="${lines.has(i + 1) ? 'hit' : ''}" id="ln-${i + 1}"><td class="ln">${i + 1}</td><td>${esc(l)}</td></tr>`)
        .join('')}</table></div>`;
  box.innerHTML = `<div class="url-bar">${ico('file').replace('<svg', '<svg width="16" height="16"')}<span class="addr">${esc(p)}</span><span class="muted" style="font-size:12.5px">${num(f.size)} B${f.truncated ? ' · truncated' : ''}</span></div>
    ${fnd.length ? `<div class="pane-h" style="gap:6px">${fnd.map((x) => `<button class="pill" data-finding="${esc(S.ws.scan)}|${esc(x.id)}">${esc(x.id)} · line ${esc(x.line)} · ${esc(x.title)}</button>`).join('')}</div>` : ''}${body}`;
  if (fnd.length) {
    const el = $('#ln-' + fnd[0].line);
    if (el) el.scrollIntoView({ block: 'center' });
  }
}

// ---------- skills ----------
async function viewSkills(name) {
  page('skills', 'Skill');
  await loadOverview();
  S.skills.list = await api('/api/skills');
  if (name !== undefined) S.skills.sel = name || null;
  app.innerHTML = `<div class="page-head"><div><h1>Skills</h1><p>Playbooks for agents in the agentskills format (a folder with <code>SKILL.md</code>). Only the “name — description” index goes into an agent’s prompt; the agent loads a body itself when it needs it.
    Knowledge costs no tokens until it is used. Visibility is set per role.</p></div></div>
    <div class="skills-wrap">
      <div class="card skills-side">
        <button class="btn ghost" data-action="new-skill">${ico('plus')}New skill</button>
        <button class="btn ghost" data-action="upload-skill">${ico('upload')}Upload SKILL.md or zip</button>
        <input type="file" id="skill-file" accept=".md,.zip" hidden>
        <input class="search-in" id="skill-q" placeholder="Search skills" value="${esc(S.skills.q)}">
        <div class="skill-list" id="skill-list"></div>
      </div>
      <div id="skill-main"></div>
    </div>`;
  $('#skill-q').addEventListener('input', (e) => {
    S.skills.q = e.target.value;
    renderSkillList();
  });
  $('#skill-file').addEventListener('change', uploadSkill);
  renderSkillList();
  await renderSkillMain();
}

function renderSkillList() {
  const q = S.skills.q.toLowerCase();
  const rows = S.skills.list.filter((s) => !q || `${s.name} ${s.title} ${s.description}`.toLowerCase().includes(q));
  $('#skill-list').innerHTML = rows.length
    ? rows
        .map(
          (s) => `<button class="skill-row ${S.skills.sel === s.name ? 'on' : ''} ${s.enabled ? '' : 'off'}" data-skill="${esc(s.name)}" title="${esc(s.description)}">${ico('folder')}
        <b>${esc(s.name)}</b>${s.calls ? `<span class="num-chip">${s.calls}</span>` : '<span></span>'}</button>`
        )
        .join('')
    : '<div class="empty">No skills.</div>';
}

async function renderSkillMain() {
  const box = $('#skill-main');
  if (S.skills.creating) return (box.innerHTML = skillForm(null));
  if (!S.skills.sel) {
    const st = await api('/api/skills/stats');
    const max = Math.max(1, ...st.ranking.map((r) => r.calls));
    box.innerHTML = `<div class="card">
      <h2>Library overview</h2><p class="muted" style="margin-top:0">Pick a skill on the left to see its body, visibility and call history.</p>
      <div class="grid-4" style="margin-top:14px">
        <div class="stat-card"><b>${st.total}</b><span>skills</span><small class="muted">${st.enabled} enabled</small></div>
        <div class="stat-card"><b>${st.calls}</b><span>loads</span><small class="muted">${st.used} distinct skills used</small></div>
        <div class="stat-card"><b>${st.unused.length}</b><span>never used</span><small class="muted">no agent loaded them</small></div>
        <div class="stat-card"><b>${st.total - st.enabled}</b><span>disabled</span><small class="muted">invisible to agents</small></div>
      </div>
      <div class="section-title">Most loaded</div>
      ${
        st.ranking.length
          ? st.ranking.map((r) => `<div class="rank"><a href="#/skills/${esc(r.skill)}">${esc(r.skill)}</a><div class="bar"><i style="width:${(r.calls / max) * 100}%"></i></div><span>${pl(r.calls, 'load')}</span></div>`).join('')
          : '<p class="muted">No loads yet — run a scan with LLM agents.</p>'
      }
      <div class="grid-2" style="margin-top:8px">
        <div><div class="section-title">Recent loads</div><div class="recent">${
          st.recent.length ? st.recent.map((r) => `<span>${esc(r.skill)} <small class="muted">· ${esc(r.role)}</small></span><span>${esc(hm(r.at))}</span>`).join('') : '<span class="muted">—</span>'
        }</div></div>
        <div><div class="section-title">Never used (${st.unused.length})</div><div class="chips">${st.unused.map((n) => `<span class="chip-b" data-skill="${esc(n)}">${esc(n)}</span>`).join('') || '<span class="muted">all in use</span>'}</div></div>
      </div></div>`;
    return;
  }
  try {
    const s = await api('/api/skills/' + encodeURIComponent(S.skills.sel));
    box.innerHTML = skillForm(s);
  } catch (e) {
    box.innerHTML = `<div class="card empty">${esc(e.message)}</div>`;
  }
}

function skillForm(s) {
  const isNew = !s;
  const builtin = s && s.source === 'builtin';
  const v = s || { name: '', title: '', description: '', body: '', tags: [], classes: [], agents: ['worker', 'planner', 'root'], enabled: true, source: 'user', calls: [] };
  const ro = builtin ? 'disabled' : '';
  return `<form class="card" id="skill-form">
    <div class="row" style="align-items:flex-start"><div style="flex:1;min-width:240px">
      <h2 style="margin:0">${isNew ? 'New skill' : esc(v.title || v.name)}</h2>
      ${isNew ? '' : `<span class="mono muted" style="font-size:12.5px">${esc(v.name)}</span> <span class="tag">${builtin ? 'built-in' : v.source === 'upload' ? 'uploaded' : 'custom'}</span>`}</div>
      <label class="switch"><input type="checkbox" id="sk-enabled" ${v.enabled ? 'checked' : ''}>Enabled</label></div>
    ${builtin ? '<p class="hint">Built-in skill bodies come from scanner/skills/library and refresh on start. Only visibility and “enabled” can be changed here.</p>' : ''}
    <div class="grid-2" style="gap:0 14px">
      <div class="field"><label>Name <span>latin, digits, dash</span></label><input type="text" id="sk-name" value="${esc(v.name)}" ${isNew ? '' : 'disabled'} placeholder="hunt-refunds"></div>
      <div class="field"><label>Title</label><input type="text" id="sk-title" value="${esc(v.title)}" ${ro} placeholder="Order refunds and cancellations"></div>
    </div>
    <div class="field"><label>Description <span>the agent decides whether to load it from this</span></label><input type="text" id="sk-desc" value="${esc(v.description)}" ${ro}></div>
    <div class="grid-2" style="gap:0 14px">
      <div class="field"><label>Attack classes <span>comma-separated — hint for workers</span></label><input type="text" id="sk-classes" value="${esc((v.classes || []).join(', '))}" ${ro} placeholder="idor, race"></div>
      <div class="field"><label>Tags</label><input type="text" id="sk-tags" value="${esc((v.tags || []).join(', '))}" ${ro}></div>
    </div>
    <div class="field"><label>Visible to</label><div class="roles">${AGENT_ROLES.map(
      ([k, n]) => `<label><input type="checkbox" name="sk-role" value="${k}" ${(v.agents || []).includes(k) ? 'checked' : ''}>${n}</label>`
    ).join('')}</div></div>
    <div class="field"><label>Body <span>markdown</span></label><textarea class="body-editor" id="sk-body" ${ro} placeholder="# How to test…">${esc(v.body)}</textarea></div>
    <div class="row"><button class="btn" type="submit">Save</button>
      ${isNew ? '<button class="btn ghost" type="button" data-action="cancel-skill">Cancel</button>' : ''}
      <span class="spacer"></span>${!isNew && !builtin ? '<button class="btn link" type="button" data-action="delete-skill">Delete</button>' : ''}</div>
    ${
      !isNew && v.calls && v.calls.length
        ? `<div class="section-title">Recent loads</div><div class="recent">${v.calls
            .map((c) => `<span><a href="#/scan/${esc(c.scan_id)}">${esc(c.scan_id)}</a> <small class="muted">· ${esc(c.role)}</small></span><span>${esc(hm(c.at))}</span>`)
            .join('')}</div>`
        : ''
    }</form>`;
}

async function saveSkill() {
  const roles = [...document.querySelectorAll('input[name=sk-role]:checked')].map((x) => x.value);
  try {
    const r = await api('/api/skills', {
      method: 'POST',
      body: {
        name: $('#sk-name').value.trim(),
        title: $('#sk-title').value.trim(),
        description: $('#sk-desc').value.trim(),
        classes: $('#sk-classes').value,
        tags: $('#sk-tags').value,
        body: $('#sk-body').value,
        agents: roles,
        enabled: $('#sk-enabled').checked
      }
    });
    toast('Skill saved');
    S.skills.creating = false;
    if (location.hash === '#/skills/' + r.name) viewSkills(r.name);
    else location.hash = '#/skills/' + r.name;
  } catch (e) {
    toast(e.message);
  }
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new Error('could not read the file'));
    r.readAsDataURL(file);
  });
}

async function uploadSkill(e) {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const r = await api('/api/skills/upload', { method: 'POST', body: { filename: f.name, content_base64: await readBase64(f) } });
    toast(`Added: ${r.names.join(', ')}`);
    viewSkills(r.names[0]);
  } catch (err) {
    toast(err.message);
  }
}

// ---------- tools ----------
async function viewTools() {
  page('tools', 'Tools');
  await loadOverview();
  const [reg, calls] = await Promise.all([api('/api/tools'), api('/api/tool-calls')]);
  const stat = new Map(calls.stats.map((s) => [s.name, s]));
  app.innerHTML = `<div class="page-head"><div><h1>Tools</h1><p>What agents can do — and nothing else. Network tools go through the scope proxy; <code>shell</code> is a sandbox without OS or network; database access is only through these tools.</p></div></div>
    <div class="table-wrap"><table><thead><tr><th>Tool</th><th>What it does</th><th>Used by</th><th>Calls</th><th>Errors</th><th></th></tr></thead><tbody>${reg
      .map((t) => {
        const s = stat.get(t.name) || { calls: 0, failed: 0 };
        return `<tr class="click" data-href="#/tool-exec/${esc(t.name)}"><td class="mono" style="font-size:12.5px;color:var(--brand-ink)">${esc(t.name)}</td><td>${esc(TOOL_INFO[t.name] || t.description)}</td>
        <td>${t.agents.map((a) => `<span class="tag">${esc(a)}</span>`).join('')}</td><td class="num">${s.calls}</td><td class="num">${s.failed ? `<span style="color:var(--crit)">${s.failed}</span>` : 0}</td>
        <td><a class="act" href="#/tool-exec/${esc(t.name)}" title="Show calls">${ico('eye')}</a></td></tr>`;
      })
      .join('')}</tbody></table></div>`;
}

// ---------- agents ----------
async function viewAgents() {
  page('agents', 'Agent');
  await loadOverview();
  const a = await api('/api/agents');
  const o = S.overview;
  const t = o.totals || {};
  const b = a.budget;
  app.innerHTML = `<div class="page-head"><div><h1>Agents</h1><p>One root agent per task and its subagents. Models think, but do not control: budgets, the queue and network access are plain code.
    Every claim becomes a PoC that the verifier replays from scratch — no replay, no finding.</p></div><a class="btn ghost" href="#/llm-settings">Models & keys</a></div>
    <div class="role-cards">${a.roles
      .map(
        (r) => `<div class="role-card"><b>${esc((AGENT_ROLES.find((x) => x[0] === r.role) || [0, r.role])[1])}</b><div class="m">${esc(r.model || 'rules only')}</div><p>${esc(ROLE_INFO[r.role] || '')}</p>
        <div class="mini"><span><b>${r.skills}</b> skills</span><span><b>${r.sessions}</b> sessions</span><span><b>${fmtTok(r.tokens)}</b> tokens</span></div></div>`
      )
      .join('')}</div>
    <div class="dash" style="margin-top:16px">
      <div class="card"><h2>Default budget per task</h2><dl class="kvt" style="margin-top:12px">
        <dt>Parallel workers</dt><dd>${b.max_workers}</dd><dt>Steps per worker</dt><dd>${b.worker_steps}</dd><dt>Requests to target</dt><dd>${num(b.http_requests)}</dd>
        <dt>LLM tokens</dt><dd>${num(b.llm_tokens)}</dd><dt>Time limit</dt><dd>${b.minutes} min</dd></dl><p class="hint">Change it per scan on the dashboard.</p></div>
      <div class="card wide"><h2>How tokens are saved</h2><ul class="plain-list">
        <li><b>Context lives in the database, not the prompt.</b> Full transcripts of every agent are in Postgres. The root agent gets subagent summaries and facts only.</li>
        <li><b>DeepSeek prefix cache.</b> All workers share one system prompt, so DeepSeek serves it from cache at ~10% of the price.</li>
        <li><b>History compaction.</b> As a worker’s history grows, old tool results become references; the agent pulls the full text with <code>ctx_get</code> only if needed.</li>
        <li><b>Skills on demand.</b> Only the index is in the prompt; a body is loaded when the agent decides it needs it.</li>
        <li><b>Facts instead of repeated recon.</b> What one subagent learns (login flow, tokens, leaks), the others find with <code>facts_search</code>.</li>
        <li><b>No redundant re-checks.</b> Code + attack class already verified is skipped: “not confirmed” is not retried, “confirmed” is replayed with the old PoC, no LLM.</li></ul></div>
    </div>
    <div class="arch">
      <div class="card layer"><h2><span class="n">1</span>Planning</h2>
        <div class="boxes"><div class="box"><b>Operator</b><small>web & CLI · directives to the root agent</small></div><span class="arrow-r">→</span><div class="box hl"><b>Root agent</b><small>summaries and facts only</small></div></div>
        <div class="boxes"><div class="box"><b>Planner</b><small>hypotheses</small></div><div class="box"><b>Skeptic</b><small>kills weak ones</small></div><div class="box"><b>Platform rules</b><small>deterministic</small></div></div>
        <p class="muted" style="margin:0">After the first wave the root agent reviews the results and may add a second: chains and gaps.</p></div>
      <div class="card layer"><h2><span class="n">2</span>Execution</h2>
        <div class="boxes"><div class="box hl"><b>Orchestrator</b><small>code: queue, budgets, limits</small></div><span class="arrow-r">→</span><div class="box"><b>Subagents</b><small>one hypothesis each</small></div><span class="arrow-r">→</span><div class="box"><b>Verifier</b><small>replays the PoC from scratch</small></div></div>
        <p class="muted" style="margin:0">Destructive checks run last and one at a time; the sandbox is restarted after each.</p></div>
      <div class="card layer"><h2><span class="n">3</span>Boundary</h2>
        <div class="boxes"><div class="box"><b>Tools</b><small>http · shell · skills · facts · memory</small></div><span class="arrow-r">→</span><div class="box hl"><b>Scope proxy :${o.ports.proxy}</b><small>default-deny</small></div><span class="arrow-r">→</span><div class="box"><b>Target :${o.ports.target}</b><small>in scope only</small></div></div>
        <p class="muted" style="margin:0">The target’s own outbound requests go through the proxy too. Blocked so far: <b>${t.blocked || 0}</b>.</p></div>
      <div class="card layer"><h2><span class="n">4</span>Storage</h2>
        <div class="boxes"><div class="box hl"><b>Postgres + pgvector</b><small>sessions, board, facts, verdict cache, skills, memory (${t.memory || 0})</small></div><div class="box hl"><b>Evidence store</b><small>traffic by sha256 (${t.evidence || 0})</small></div></div>
        <p class="muted" style="margin:0">Agents read and write the database only through tools — no direct access.</p></div>
    </div>`;
}

// ---------- MCP ----------
async function viewMcp() {
  page('mcp', 'MCP');
  await loadOverview();
  app.innerHTML = `<div class="page-head"><div><h1>MCP servers</h1><p>External tool servers for agents (Model Context Protocol).</p></div></div>
    <div class="card"><h2>No MCP servers connected</h2>
      <p class="muted" style="margin:4px 0 12px">BCC Security Gate does not load MCP servers yet, on purpose: every agent action has to pass the scope proxy and the audit log. An external MCP server would be a side door — its requests would not be limited to the scan scope, and its results would not be stored as evidence.</p>
      <ul class="plain-list"><li>Agents currently use only the built-in tools — see <a href="#/tools">Tools</a>.</li>
      <li>Methodology is extended through <a href="#/skills">Skills</a>, which need no network access.</li>
      <li>A safe MCP bridge would run each server inside the sandbox, route its network through the scope proxy and log every call like a built-in tool.</li></ul></div>`;
}

// ---------- memory ----------
async function viewMemory(qs) {
  page('memory', 'Memory');
  await loadOverview();
  const query = qs || '';
  const rows = await api('/api/memory' + (query ? '?q=' + encodeURIComponent(query) : ''));
  app.innerHTML = `<div class="page-head"><div><h1>Memory</h1>
    <p>What the platform learned from past scans: confirmed techniques, killed ideas, operator decisions. Postgres + pgvector; agents query it with <code>mem_search</code> — similar cases are found by vector similarity, not exact phrase. Within one task subagents share <b>facts</b>, and the <b>verdict cache</b> stops re-checking the same code.</p></div></div>
    <div class="card"><form class="search" id="mem-form" style="margin-top:0"><input class="input" id="mem-q" placeholder="e.g. promo code, unsigned payment callback, someone else’s order" value="${esc(query)}"><button class="btn">Search</button></form>
    ${
      rows.length
        ? rows
            .map(
              (m) => `<div class="mem"><div class="sim">${
                m.similarity != null ? `${Math.round(m.similarity * 100)} %<div class="risk-bar"><i style="width:${Math.max(3, m.similarity * 100)}%;background:var(--brand)"></i></div>` : `<span class="tag">${esc(m.kind)}</span>`
              }</div>
            <div>${esc(m.text)}<div style="margin-top:4px">${(m.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
            <a class="muted" style="font-size:12px" href="#/scan/${esc(m.scan_id)}">${esc(m.scan_id)}</a></div></div></div>`
            )
            .join('')
        : '<div class="empty">Memory is empty — it fills up after every scan.</div>'
    }</div>`;
  $('#mem-form').addEventListener('submit', (e) => {
    e.preventDefault();
    viewMemory($('#mem-q').value.trim());
  });
}

// ---------- notifications ----------
const NOTIF = {
  confirmed: ['bug', 'Vulnerability confirmed'],
  rejected: ['x', 'Claim rejected by the verifier'],
  error: ['alert', 'Error'],
  'target-down': ['alert', 'Target crashed'],
  decision: ['scale', 'Operator decision'],
  wave2: ['sparkle', 'Root agent launched a second wave'],
  'root-summary': ['user', 'Root agent summary'],
  reuse: ['refresh', 'Re-check skipped']
};

async function viewNotifications() {
  page('notifications', 'Notifications');
  await loadOverview();
  const n = S.notif || { rows: [], waiting: [] };
  const seen = Number(localStorage.getItem('sg-notif-seen') || 0);
  const rows = n.rows.filter(inScope);
  const waiting = n.waiting.filter((w) => inScope({ id: w.id }));
  app.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p>Confirmed vulnerabilities, errors, target crashes, root-agent decisions and scans waiting for you.</p></div>
    <button class="btn ghost" data-action="notif-read">Mark all as read</button></div>
    ${
      waiting.length
        ? `<div class="card" style="padding:0;margin-bottom:16px">${waiting
            .map(
              (w) => `<a class="notif k-wait" href="#/scan/${esc(w.id)}/overview" style="color:inherit;text-decoration:none"><span class="ic">${ico('scale')}</span>
          <div><b>${esc(w.app_name)} ${esc(w.version)} needs your decision</b><div class="muted" style="font-size:13px">Risk ${esc(w.risk_score)}/100 · ${w.verdict_hint === 'rework' ? 'recommendation: rework' : 'recommendation: approve'}</div></div><time>${esc(hm(w.finished_at))}</time></a>`
            )
            .join('')}</div>`
        : ''
    }
    <div class="card" style="padding:0">${
      rows.length
        ? rows
            .map((r) => {
              const [icon, title] = NOTIF[r.kind] || ['bell', r.kind];
              return `<a class="notif k-${esc(r.kind)} ${r.id > seen ? 'unread' : ''}" href="#/scan/${esc(r.scan_id)}/overview" style="color:inherit;text-decoration:none"><span class="ic">${ico(icon)}</span>
            <div><b>${esc(title)}</b> <span class="muted" style="font-size:13px">· ${esc(r.app_name || '')} ${esc(r.version || '')}</span><div style="font-size:13.5px;margin-top:2px">${esc(r.text)}</div></div><time>${esc(hm(r.at))}</time></a>`;
            })
            .join('')
        : '<div class="empty">Nothing yet.</div>'
    }</div>`;
}

// ---------- LLM settings ----------
const DEEPSEEK_MODELS = ['deepseek-flash', 'deepseek-v4-pro'];

function keyStatus(p) {
  return p.set ? `<div class="status-line"><span class="dot ok"></span>Key saved <span class="mono">${esc(p.masked)}</span></div>` : `<div class="status-line"><span class="dot bad"></span>No key</div>`;
}

function modelSelect(id, list, cur) {
  const all = list.includes(cur) ? list : [cur, ...list];
  return `<select id="${id}">${all.map((m) => `<option ${m === cur ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>`;
}

async function viewSettings() {
  page('llm-settings', 'LLM');
  await loadOverview();
  const s = await api('/api/settings');
  S.settings = s;
  const m = s.mpaas;
  app.innerHTML = `
  <div class="page-head"><div><h1>Models & keys</h1>
    <p>Keys are stored only on this machine, in <code>scanner/.env</code>, and never reach the UI, reports or agents — only a mask is shown here. Changes apply immediately, no restart.</p></div></div>
  <div class="grid-2">
    <div class="card">
      <h2>DeepSeek</h2>
      <p class="muted" style="margin:0 0 12px">One model for every agent role. Without a key only the platform rules run.</p>
      ${keyStatus(s.deepseek)}
      <div class="field"><label>${s.deepseek.set ? 'Replace key' : 'API key'}</label><input type="password" id="ds-key" autocomplete="off" spellcheck="false" placeholder="sk-…"></div>
      <div class="field"><label>Model <span>used by every role</span></label>${modelSelect('ds-model', DEEPSEEK_MODELS, s.deepseek.model)}</div>
      <div class="row"><button class="btn" data-action="save-provider" data-provider="deepseek">Save</button>
        <button class="btn ghost" data-action="test-provider" data-provider="deepseek">Test</button>
        <span class="spacer"></span>${s.deepseek.set ? '<button class="btn link" data-action="clear-key" data-provider="deepseek">Remove key</button>' : ''}</div>
      <div class="hint" id="test-deepseek"></div>
    </div>
    <div class="card">
      <h2>Model by role</h2>
      <table class="kvt"><tbody>${[
        ['Root agent', 'coordinates, answers you, adds the second wave'],
        ['Planner', 'writes attack hypotheses'],
        ['Skeptic', 'drops weak hypotheses'],
        ['Workers', 'attack the sandbox, submit PoCs'],
        ['Reviewers', 'read code when there is no sandbox']
      ]
        .map(([r, d]) => `<tr><th>${r}</th><td><span class="mono">${esc(s.deepseek.model)}</span><br><small class="muted">${d}</small></td></tr>`)
        .join('')}</tbody></table>
      <p class="hint">Workers share one system prompt, so DeepSeek serves most of their input from its prefix cache.</p>
    </div>
  </div>
  <div class="section-title">mPaaS integration</div>
  <div class="grid-2">
    <div class="card"><h2>Console & callback</h2>
      <div class="field"><label>mPaaS console URL <span>for links in reports</span></label><input type="url" id="mp-console" value="${esc(m.console_url)}" placeholder="https://…"></div>
      <div class="field"><label>Workspace</label><input type="text" id="mp-ws" value="${esc(m.workspace)}" placeholder="e.g. default"></div>
      <div class="field"><label>Callback URL <span>where the decision is sent</span></label><input type="url" id="mp-callback" value="${esc(m.callback_url)}" placeholder="https://…/secgate/decision">
        <div class="hint">After your decision the platform POSTs the result and findings here. A submission may carry its own URL, which wins.</div></div>
      <button class="btn" data-action="save-mpaas">Save</button></div>
    <div class="card"><h2>Integration token</h2>
      <p class="muted" style="margin:0 0 12px">The mPaaS pipeline signs package uploads with it (<code>Authorization: Bearer …</code>); the platform signs callbacks with it (HMAC-SHA256).</p>
      ${m.token_set ? `<div class="status-line"><span class="dot ok"></span>Token issued <span class="mono">${esc(m.token_masked)}</span></div>` : '<div class="status-line"><span class="dot bad"></span>No token — the webhook rejects every request</div>'}
      <div id="token-once"></div>
      <div class="row" style="margin-top:14px"><button class="btn ${m.token_set ? 'ghost' : ''}" data-action="rotate-token">${m.token_set ? 'Issue a new one' : 'Issue token'}</button>
        ${m.token_set ? '<span class="hint" style="margin:0">the old one stops working immediately</span>' : ''}</div></div>
  </div>`;
}

async function saveSettings(patch, okText) {
  try {
    await api('/api/settings', { method: 'POST', body: patch });
    toast(okText);
    await viewSettings();
    return true;
  } catch (err) {
    toast(err.message);
    return false;
  }
}

async function testProvider(p) {
  const out = $('#test-' + p);
  out.innerHTML = '<span class="status-line"><span class="dot run"></span>Testing…</span>';
  try {
    const r = await api('/api/settings/test', { method: 'POST', body: { provider: p } });
    out.innerHTML = `<span class="status-line"><span class="dot ${r.ok ? 'ok' : 'bad'}"></span>${esc(r.text)}</span>`;
  } catch (err) {
    out.innerHTML = `<span class="status-line"><span class="dot bad"></span>${esc(err.message)}</span>`;
  }
}

// ---------- asset sync (mPaaS) ----------
const SUB_STATUS = { received: 'received', scanning: 'scanning', decided: 'decision sent' };

async function viewSync() {
  page('sync', 'Asset Sync');
  await loadOverview();
  const [subs, st] = await Promise.all([api('/api/mpaas/submissions'), api('/api/settings')]);
  const o = S.overview;
  const llm = o.engine.deepseek;
  const hook = `${location.protocol}//${location.hostname}:${o.ports.ui}/api/integrations/mpaas/submissions`;
  app.innerHTML = `
  <div class="page-head"><div><h1>Asset Sync · mPaaS</h1>
    <p>Mini-app packages arrive two ways: you upload a zip, or the mPaaS publishing pipeline sends it before releasing a version. Then it is the same scan, operator decision and answer back to mPaaS.</p></div></div>
  <div class="grid-2">
    <form class="card" id="pkg-form">
      <h2>Upload a package</h2>
      <p class="muted" style="margin:0 0 6px">Zip with the mini-app sources (axml, ts/js, app.json), optionally with a <code>server/</code> folder. Up to 30 MB.</p>
      <div class="field"><label>Archive</label><input type="file" id="pkg-file" accept=".zip,application/zip" required></div>
      <div class="grid-2" style="gap:0 12px">
        <div class="field"><label>App ID</label><input type="text" id="pkg-appid" placeholder="2026120400000001" required></div>
        <div class="field"><label>Version</label><input type="text" id="pkg-ver" placeholder="1.0.0" required></div>
        <div class="field"><label>Name</label><input type="text" id="pkg-name" placeholder="Coffee shop"></div>
        <div class="field"><label>Partner</label><input type="text" id="pkg-partner" placeholder="Partner LLP"></div>
      </div>
      <div class="field"><label>Declared domains <span>comma-separated</span></label><input type="text" id="pkg-domains" placeholder="api.partner.kz"></div>
      <label class="toggle ${llm ? '' : 'disabled'}"><input type="checkbox" id="pkg-llm" ${llm ? 'checked' : 'disabled'}>
        <span><b>AI agents</b><br><small>${llm ? 'Code review (SAST) always; live attacks (DAST) when the partner dev server is given below.' : 'Needs a model key — <a href="#/llm-settings">add one</a>. Without it, platform rules only.'}</small></span></label>
      <details class="dast" id="pkg-dast"><summary><b>Live testing (DAST) on the partner dev server</b><small>agents attack the partner backend through the scope proxy</small></summary>
        <div class="field"><label>Dev server URL</label><input type="url" id="dast-url" placeholder="https://dev-api.partner.kz"></div>
        <div class="field"><label>Extra hosts <span>comma-separated, e.g. auth server</span></label><input type="text" id="dast-hosts" placeholder="auth.dev.partner.kz"></div>
        <div class="grid-2" style="gap:0 12px">
          <div class="field"><label>Attacker test accounts <span>comma-separated</span></label><input type="text" id="dast-att" placeholder="77020000001, 77020000002"></div>
          <div class="field"><label>Victim test account</label><input type="text" id="dast-vic" placeholder="77010000001"></div>
          <div class="field"><label>Victim user ID <span>optional</span></label><input type="text" id="dast-vic-uid"></div>
          <div class="field"><label>Victim order / object ID <span>optional</span></label><input type="text" id="dast-vic-oid"></div>
          <div class="field"><label>Victim bankUserId <span>superapp identity, optional</span></label><input type="text" id="dast-vic-bid" placeholder="bcc-…"></div>
        </div>
        <div class="field"><label>How test accounts sign in</label><textarea id="dast-auth" rows="2" placeholder="Test numbers accept OTP 1111. Token in Authorization: Bearer …"></textarea></div>
        <div class="grid-2" style="gap:0 12px">
          <div class="field"><label>Rate limit <span id="v-rps">5</span> req/s</label><input type="range" id="dast-rps" min="1" max="20" value="5"></div>
          <div class="field"><label>Partner consent reference</label><input type="text" id="dast-consent" placeholder="Letter №123 of 05.12.2026"></div>
        </div>
        <label class="toggle"><input type="checkbox" id="dast-destr"><span><b>Allow destructive checks</b><br><small>crash and DoS checks — only if the partner agreed in writing</small></span></label>
        <label class="toggle"><input type="checkbox" id="dast-ok"><span><b>The partner authorized testing of these hosts</b><br><small>required for live attacks; the consent goes into the audit log</small></span></label>
      </details>
      <div class="row" style="margin-top:12px"><button class="btn big" id="pkg-send" ${o.running ? 'disabled' : ''}>Submit for scan</button>
        <span class="hint" id="pkg-msg" style="margin:0">${o.running ? 'Another scan is running — wait for it to finish.' : ''}</span></div>
    </form>
    <div class="card">
      <h2>Pipeline webhook</h2>
      <p class="muted" style="margin:0 0 12px">A step in the mPaaS publishing pipeline: before releasing a version, send the package here and wait for the decision.</p>
      ${st.mpaas.token_set ? '<div class="status-line"><span class="dot ok"></span>Token issued — the webhook accepts packages</div>' : '<div class="status-line"><span class="dot bad"></span>No token — <a href="#/llm-settings">issue one in settings</a></div>'}
      <div class="field"><label>Endpoint</label><div class="snippet">POST ${esc(hook)}</div></div>
      <div class="field"><label>Sending a package</label><div class="snippet">curl -X POST ${esc(hook)} \\
  -H "Authorization: Bearer $SECGATE_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d @- &lt;&lt;EOF
{"app_id":"2026120400000001","version":"1.0.3",
 "app_name":"Coffee shop","partner":"Partner LLP",
 "callback_url":"https://…/secgate/decision",
 "dast":{"base_url":"https://dev-api.partner.kz",
   "accounts":{"attacker_pool":["77020000001"],"victim":{"phone":"77010000001"}},
   "auth_notes":"test numbers accept OTP 1111","rate_limit_rps":5,
   "consent":{"reference":"Letter №123 of 05.12.2026"}},
 "package_base64":"$(base64 -w0 app.zip)"}
EOF</div>
        <div class="hint">Returns <code>202</code> with <code>submission_id</code> and <code>status_url</code> — GET it with the same token for status, risk and findings.</div></div>
      <div class="field"><label>Callback after the decision</label>
        <div class="hint" style="margin:0">POST to the callback URL with the same body as <code>status_url</code>. Header <code>X-SecGate-Signature: sha256=&lt;HMAC-SHA256(token, body)&gt;</code> — verify it before trusting the decision.</div></div>
      <p class="hint">Only <code>/api/integrations/*</code> is reachable from outside, and only when started with <code>SECGATE_BIND=0.0.0.0</code>. The UI is local-only.</p>
    </div>
  </div>
  <div class="section-title">Submissions</div>
  <div class="table-wrap"><table><thead><tr><th>Submission</th><th>App</th><th>Source</th><th>Received</th><th>Status</th><th>Callback</th><th>Task</th></tr></thead><tbody>${
    subs.length
      ? subs
          .map(
            (x) => `<tr><td class="mono" style="font-size:12px">${esc(x.id)}</td><td><b style="font-weight:500">${esc(x.app_name || x.app_id)}</b> ${esc(x.version)}<br><small class="muted">${esc(x.app_id)} · ${esc(x.files)} files · sha256 ${esc(String(x.package_sha256 || '').slice(0, 10))}…</small></td>
        <td>${x.source === 'webhook' ? 'webhook' : 'upload'}</td><td>${esc(date(x.received_at))}</td><td>${esc(SUB_STATUS[x.status] || x.status)}</td>
        <td><small>${esc(x.callback_status || '—')}</small></td><td>${x.scan_id ? `<a href="#/scan/${esc(x.scan_id)}">${esc(x.scan_id)} →</a>` : '—'}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="7" class="empty">No submissions yet.</td></tr>'
  }</tbody></table></div>`;
  $('#dast-rps').addEventListener('input', (e) => ($('#v-rps').textContent = e.target.value));
  $('#pkg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendPackage();
  });
}

function dastFromForm() {
  const url = $('#dast-url').value.trim();
  if (!url) return undefined;
  if (!$('#dast-ok').checked) throw new Error('Confirm that the partner authorized testing of the dev server');
  const list = (v) => v.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  return {
    base_url: url,
    extra_hosts: list($('#dast-hosts').value),
    accounts: {
      attacker_pool: list($('#dast-att').value),
      victim: { phone: $('#dast-vic').value.trim(), user_id: $('#dast-vic-uid').value.trim() || undefined, order_id: $('#dast-vic-oid').value.trim() || undefined, bank_user_id: $('#dast-vic-bid').value.trim() || undefined }
    },
    auth_notes: $('#dast-auth').value.trim(),
    rate_limit_rps: +$('#dast-rps').value,
    allow_destructive: $('#dast-destr').checked,
    consent: { reference: $('#dast-consent').value.trim() }
  };
}

async function sendPackage() {
  const file = $('#pkg-file').files[0];
  const msg = $('#pkg-msg');
  if (!file) return toast('Choose a zip archive');
  let dast;
  try {
    dast = dastFromForm();
  } catch (e) {
    return toast(e.message);
  }
  if (file.size > 30 * 1024 * 1024) return toast('The archive is larger than 30 MB');
  const btn = $('#pkg-send');
  btn.disabled = true;
  msg.textContent = 'Uploading and unpacking…';
  try {
    const r = await api('/api/packages', {
      method: 'POST',
      body: {
        package_base64: await readBase64(file),
        app_id: $('#pkg-appid').value.trim(),
        version: $('#pkg-ver').value.trim(),
        app_name: $('#pkg-name').value.trim() || undefined,
        partner: $('#pkg-partner').value.trim() || undefined,
        declared_domains: $('#pkg-domains').value,
        use_llm: $('#pkg-llm').checked,
        dast
      }
    });
    toast(`Submission ${r.submission_id} accepted`);
    location.hash = '#/scan/' + r.id;
  } catch (err) {
    msg.textContent = '';
    btn.disabled = false;
    toast(err.message);
  }
}

// ---------- events ----------
async function openSession(scanId, sid) {
  closeDrawer();
  S.pendingSess = sid;
  if (S.scanId === scanId && !S.chatMode && location.hash.startsWith('#/scan/')) {
    S.tab = 'sessions';
    history.replaceState(null, '', `#/scan/${scanId}/sessions`);
    selectSession(sid);
    S.pendingSess = null;
    stopTimer();
    await refreshScan(false);
  } else location.hash = `#/scan/${scanId}/sessions`;
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest(
    '[data-action],[data-tab],[data-feed],[data-ffilter],[data-tfilter],[data-sha],[data-sess],[data-hyp],[data-skill],[data-finding],[data-traffic],[data-tcall],[data-llmsess],[data-br],[data-brview],[data-wsfile],[data-toolf],[data-opensess]'
  );
  const rowLink = e.target.closest('tr[data-href]');
  if (!t && rowLink && !e.target.closest('a,button')) {
    location.hash = rowLink.dataset.href;
    return;
  }
  if (!t) return;
  const d = t.dataset;
  if (d.tab) {
    S.tab = d.tab;
    history.replaceState(null, '', `#/scan/${S.scanId}/${S.tab}`);
    stopTimer();
    await refreshScan(false);
    window.scrollTo(0, 0);
    return;
  }
  if (d.opensess) {
    e.preventDefault();
    return openSession(d.scan, d.opensess);
  }
  if (d.llmsess) return openSession(d.scan, d.llmsess);
  if (d.sess) {
    selectSession(d.sess);
    await loadSessions().catch(() => {});
    updateSessions(true);
    return;
  }
  if (d.hyp) {
    const scan = d.scan || S.scanId;
    const r = await api(`/api/scans/${scan}/sessions`).catch(() => ({ sessions: [] }));
    const found = r.sessions.find((x) => x.hypothesis_id === d.hyp || String(x.hypothesis_id || '').split('/').pop() === d.hyp);
    if (!found) return toast('This hypothesis has no worker session: it was killed or skipped as already verified.');
    return openSession(scan, found.id);
  }
  if (d.finding) {
    e.preventDefault();
    const [scan, fid] = d.finding.split('|');
    return openFinding(scan, fid);
  }
  if (d.traffic) return openTraffic(Number(d.traffic));
  if (d.tcall) return openToolCall(Number(d.tcall));
  if (d.br) {
    S.browser.sel = Number(d.br);
    renderBrowserList();
    return renderBrowserView();
  }
  if (d.brview) {
    S.browser.view = d.brview;
    return renderBrowserView();
  }
  if (d.wsfile) {
    S.ws.path = d.wsfile;
    history.replaceState(null, '', `#/workspace/${S.ws.scan}?path=${encodeURIComponent(d.wsfile)}`);
    renderWsList();
    return renderWsFile();
  }
  if (d.toolf !== undefined) {
    location.hash = d.toolf ? '#/tool-exec/' + d.toolf : '#/tool-exec';
    return;
  }
  if (d.skill) {
    S.skills.creating = false;
    location.hash = '#/skills/' + d.skill;
    return;
  }
  if (d.feed) {
    S.feedFilter = d.feed;
    renderTabBody(true);
    return;
  }
  if (d.ffilter) {
    S.findFilter = d.ffilter;
    renderTabBody(true);
    return;
  }
  if (d.tfilter) {
    S.trafficFilter = d.tfilter;
    S.traffic = await api(`/api/scans/${S.scanId}/traffic${S.trafficFilter === 'all' ? '' : '?filter=' + S.trafficFilter}`);
    renderTabBody(true);
    return;
  }
  if (d.sha) {
    e.preventDefault();
    return showEvidence(d.sha, d.title);
  }
  const a = d.action;
  if (a === 'start') startScan();
  if (a === 'close-modal') $('#modal').hidden = true;
  if (a === 'close-drawer') closeDrawer();
  if (a === 'print') window.print();
  if (a === 'replay' || a === 'replay-all') {
    const ids = a === 'replay' ? [d.fid] : S.repro.findings.filter((f) => f.poc && f.poc.steps && f.poc.steps.length).map((f) => f.id);
    if (a === 'replay-all') t.disabled = true;
    let ok = 0;
    let done = 0;
    for (const id of ids) {
      const r = await replayOne(id);
      if (r === null) break;
      done++;
      if (r) ok++;
    }
    if (done) toast(ids.length === 1 ? (ok ? 'Reproduced — the PoC still works' : 'Did not reproduce — see the checks') : `${ok} of ${done} reproduced`);
    S.repro = await api(`/api/scans/${S.scanId}/repro`);
    renderTabBody(true);
  }
  if (a === 'partner-report') {
    const id = S.scanId;
    const R = S.repro && S.repro.scan.id === id ? S.repro : await api(`/api/scans/${id}/repro`);
    const blob = new Blob([partnerReport(S.detail, R)], { type: 'text/markdown;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${id}-otchet-partneru.md`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => (URL.revokeObjectURL(link.href), link.remove()), 1000);
  }
  if (a === 'download-repro' && S.repro) {
    const blob = new Blob([reproMarkdown(S.repro)], { type: 'text/markdown;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${S.repro.scan.id}-reproduction.md`;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => (URL.revokeObjectURL(link.href), link.remove()), 1000);
  }
  if (a === 'copy-snip') {
    const pre = t.parentElement.querySelector('pre');
    navigator.clipboard.writeText(pre.textContent).then(() => toast('Copied'), () => toast('Copy failed — select the text manually'));
  }
  if (a === 'toggle-side') $('#shell').classList.toggle('collapsed');
  if (a === 'theme') {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
    try {
      localStorage.setItem('sg-theme', document.documentElement.dataset.theme);
    } catch {
      /* private mode */
    }
  }
  if (a === 'ask') sendAsk(d.directive === '1');
  if (a === 'notif-read') {
    const max = Math.max(0, ...((S.notif && S.notif.rows) || []).map((r) => r.id));
    localStorage.setItem('sg-notif-seen', String(max));
    viewNotifications();
  }
  if (a === 'stop' || a === 'stop-scan') {
    const id = a === 'stop' ? S.scanId : d.id;
    if (!confirm('Stop the scan? Subagents will finish their current step.')) return;
    try {
      await api(`/api/scans/${id}/stop`, { method: 'POST', body: {} });
      toast('Stopping: subagents will finish their current steps.');
    } catch (err) {
      toast(err.message);
    }
  }
  if (a === 'decide') {
    const decision = d.decision;
    if (!confirm(decision === 'approve' ? 'Approve this mini-app for the bank marketplace?' : 'Send the submission back to the partner for rework?')) return;
    try {
      await api(`/api/scans/${S.scanId}/decision`, { method: 'POST', body: { decision, note: $('#note').value } });
      S.draftNote = null;
      toast('Decision recorded in the audit log.');
      stopTimer();
      refreshScan(false);
    } catch (err) {
      toast(err.message);
    }
  }
  if (a === 'new-skill') {
    S.skills.creating = true;
    S.skills.sel = null;
    renderSkillList();
    renderSkillMain();
  }
  if (a === 'cancel-skill') {
    S.skills.creating = false;
    renderSkillMain();
  }
  if (a === 'upload-skill') $('#skill-file').click();
  if (a === 'delete-skill') {
    if (!confirm(`Delete skill “${S.skills.sel}”? This cannot be undone.`)) return;
    try {
      await api(`/api/skills/${encodeURIComponent(S.skills.sel)}/delete`, { method: 'POST', body: {} });
      toast('Skill deleted');
      location.hash = '#/skills';
    } catch (err) {
      toast(err.message);
    }
  }
  if (a === 'save-provider') {
    const key = $('#ds-key').value.trim();
    const patch = { DEEPSEEK_MODEL: $('#ds-model').value };
    if (key) patch.DEEPSEEK_API_KEY = key;
    if ((await saveSettings(patch, key ? 'Key saved' : 'Model saved')) && key) testProvider(d.provider);
  }
  if (a === 'test-provider') testProvider(d.provider);
  if (a === 'clear-key') {
    if (!confirm('Remove the DeepSeek key from scanner/.env? Agents stop until a new key is saved.')) return;
    saveSettings({ DEEPSEEK_API_KEY: '' }, 'Key removed');
  }
  if (a === 'save-mpaas') {
    saveSettings({ MPAAS_CONSOLE_URL: $('#mp-console').value.trim(), MPAAS_WORKSPACE: $('#mp-ws').value.trim(), MPAAS_CALLBACK_URL: $('#mp-callback').value.trim() }, 'mPaaS settings saved');
  }
  if (a === 'rotate-token') {
    if (S.settings && S.settings.mpaas.token_set && !confirm('Issue a new token? The mPaaS pipeline using the old token will stop passing.')) return;
    try {
      const r = await api('/api/settings/mpaas-token', { method: 'POST', body: {} });
      await viewSettings();
      $('#token-once').innerHTML = `<div class="secret-once" id="token-value">${esc(r.token)}</div>
        <div class="row" style="margin-top:8px"><button class="btn ghost sm" data-action="copy-token">Copy</button>
        <span class="hint" style="margin:0">Shown once — store it in the mPaaS pipeline secrets.</span></div>`;
    } catch (err) {
      toast(err.message);
    }
  }
  if (a === 'copy-token') {
    navigator.clipboard.writeText($('#token-value').textContent).then(() => toast('Copied'), () => toast('Could not copy — select and copy it manually'));
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'skill-form') {
    e.preventDefault();
    saveSkill();
  }
});

document.addEventListener(
  'toggle',
  (e) => {
    const el = e.target;
    if (!el.matches) return;
    if (el.matches('details[data-fid]')) el.open ? S.open.add(el.dataset.fid) : S.open.delete(el.dataset.fid);
    if (el.matches('details[data-mid]')) el.open ? S.sess.open.add(el.dataset.mid) : S.sess.open.delete(el.dataset.mid);
  },
  true
);

document.addEventListener('input', (e) => {
  if (e.target.id === 'note') S.draftNote = e.target.value;
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('#modal').hidden = true;
    closeDrawer();
  }
  if (e.target.id === 'ask' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    sendAsk(true);
  }
});

$('#modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal') $('#modal').hidden = true;
});

$('#scope-sel').addEventListener('change', (e) => {
  S.scope = e.target.value;
  localStorage.setItem('sg-scope', S.scope);
  route();
});

// ---------- routing ----------
async function route() {
  stopTimer();
  closeDrawer();
  const h = location.hash || '#/';
  const [path, qs] = h.split('?');
  const params = new URLSearchParams(qs || '');
  try {
    let m;
    if ((m = path.match(/^#\/scan\/([\w-]+)(?:\/(\w+))?/))) return await viewScan(m[1], m[2]);
    if ((m = path.match(/^#\/chat(?:\/([\w-]+))?/))) return await viewChat(m[1]);
    S.scanId = null;
    S.chatMode = false;
    if (path.startsWith('#/tasks')) return await viewTasks(false);
    if (path.startsWith('#/findings')) return await viewFindings();
    if (path.startsWith('#/traffic')) return await viewTraffic();
    if (path.startsWith('#/browser')) return await viewBrowser();
    if ((m = path.match(/^#\/tool-exec(?:\/([\w-]+))?/))) return await viewToolExec(m[1] || '');
    if (path === '#/llm') return await viewLlm();
    if (path.startsWith('#/assets')) return await viewAssets();
    if (path.startsWith('#/sync') || path.startsWith('#/mpaas')) return await viewSync();
    if ((m = path.match(/^#\/workspace(?:\/([\w-]+))?/))) return await viewWorkspace(m[1], params.get('path'));
    if (path.startsWith('#/llm-settings') || path.startsWith('#/settings')) return await viewSettings();
    if (path.startsWith('#/agents') || path.startsWith('#/about')) return await viewAgents();
    if (path.startsWith('#/mcp')) return await viewMcp();
    if ((m = path.match(/^#\/skills(?:\/([a-z0-9-]+))?/))) return await viewSkills(m[1] || '');
    if (path.startsWith('#/tools')) return await viewTools();
    if (path.startsWith('#/memory')) return await viewMemory('');
    if (path.startsWith('#/notifications')) return await viewNotifications();
    return await viewHome();
  } catch (e) {
    app.innerHTML = `<div class="card empty">Could not load: ${esc(e.message)}</div>`;
  }
}
window.addEventListener('hashchange', route);
route();
