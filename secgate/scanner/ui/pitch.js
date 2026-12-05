// Упрощённый экран для презентации (pitch.html): 5 слайдов 1600×900 из последней проверки.
// ?s=N — показать один слайд (для скриншота), ?scan=ID — взять конкретную проверку.
(async () => {
  const qs = new URLSearchParams(location.search);
  const only = Number(qs.get('s') || 0);
  if (only) document.body.classList.add('one');
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // обрезка по концу предложения — чтобы текст на слайде не обрывался посередине
  const clip = (t, n) => {
    const s = String(t || '').trim();
    if (s.length <= n) return s;
    const cut = s.slice(0, n);
    const dot = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'));
    return dot > n * 0.5 ? cut.slice(0, dot + 1) : cut.replace(/\s+\S*$/, '') + '…';
  };
  const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null));
  let id = qs.get('scan');
  if (!id) {
    const list = (await get('/api/scans')) || [];
    const done = list.filter((s) => s.finished_at && s.status !== 'failed' && s.stats);
    const pick = done.find((s) => /zerno/i.test(s.app_id || s.app_name)) || done[0];
    id = pick && pick.id;
  }
  const D = id ? await get('/api/scans/' + id) : null;
  const R = id ? await get('/api/scans/' + id + '/repro') : null;
  const s = (D && D.scan) || {};
  const F = (R && R.findings) || [];
  const ORDER = ['critical', 'high', 'medium', 'low', 'info'];
  const SEV = { critical: 'критично', high: 'высокий', medium: 'средний', low: 'низкий', info: 'инфо' };
  const isEmu = (f) => f.poc && f.poc.steps && f.poc.steps.length && f.poc.steps.every((x) => x.kind === 'miniapp');
  const live = (f) => f.status === 'reproduced' || f.status === 'observed';
  F.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || (live(a) ? 0 : 1) - (live(b) ? 0 : 1));
  const how = (f) =>
    f.status === 'reproduced' ? (isEmu(f) ? ['emu', 'показано в эмуляторе'] : ['attack', 'доказано атакой']) : f.status === 'observed' ? ['attack', 'сервер упал'] : f.source === 'sca' ? ['dep', 'уязвимая библиотека'] : ['code', 'найдено в коде'];
  const top = (n) => `<div class="top"><img src="/logo.svg" alt=""><b>BCC Security Gate</b><span class="pg">${n} / 5</span></div>`;
  const sevc = (v) => `<span class="sevc ${esc(v)}">${esc(SEV[v] || v)}</span>`;
  const slides = [];

  // 1 — как это работает
  slides.push(`<section class="slide">${top(1)}
    <h1>Каждый мини-апп партнёра <em>атакуют до того</em>, как он попадёт к клиентам BCC</h1>
    <p class="lead">Партнёр загружает мини-апп в mPaaS. ИИ-агенты проверяют его так, как это сделал бы настоящий злоумышленник, — и в отчёт попадает только то, что удалось доказать.</p>
    <div class="flow">
      <div class="fstep"><div class="n">1</div><h3>Заявка</h3><p>Партнёр присылает пакет мини-аппа и адрес своего dev-сервера через mPaaS.</p><small>Автоматически из конвейера публикации</small></div>
      <div class="fstep"><div class="n">2</div><h3>Читаем код</h3><p>Правила площадки, ИИ-ревью кода и проверка всех библиотек на известные уязвимости.</p><small>SAST · SCA</small></div>
      <div class="fstep key"><div class="n">3</div><h3>Атакуем вживую</h3><p>Агенты пытаются войти в чужой аккаунт, не заплатить, прочитать чужие заказы — на dev-сервере партнёра.</p><small>DAST · только в разрешённых границах</small></div>
      <div class="fstep key"><div class="n">4</div><h3>Запускаем мини-апп</h3><p>Эмулятор открывает экраны как клиент банка и записывает, что приложение реально отправляет и кому.</p><small>Утечки · код с сервера · оплаты</small></div>
      <div class="fstep"><div class="n">5</div><h3>Доказываем и решаем</h3><p>Каждую уязвимость повторяют с нуля. Оператор пускает или возвращает; партнёр получает план исправлений.</p><small>Новая версия — сначала повтор старых атак</small></div>
    </div>
    <div class="foot"><span class="pill"><i></i>Нет доказательства — нет находки</span><span class="pill"><i></i>Агенты не выходят за границы: каждый запрос в журнале</span><span class="pill"><i></i>Отчёт, по которому партнёр может исправить</span></div>
  </section>`);

  // 2 — итог одной проверки
  const nAttack = F.filter((f) => (f.status === 'reproduced' && !isEmu(f)) || f.status === 'observed').length;
  const nEmu = F.filter((f) => f.status === 'reproduced' && isEmu(f)).length;
  const nCode = F.filter((f) => !live(f) && f.source !== 'sca').length;
  const nDep = F.filter((f) => f.source === 'sca').length;
  const bad = s.decision ? s.decision !== 'approve' : (s.verdict_hint || '') !== 'approve';
  const dur = s.finished_at && s.created_at ? Math.max(1, Math.round((new Date(s.finished_at) - new Date(s.created_at)) / 60000)) : null;
  slides.push(`<section class="slide">${top(2)}
    <div class="appline"><div><div class="name">${esc(s.app_name || 'Мини-апп')} <span style="color:var(--muted);font-weight:500">${esc(s.version || '')}</span></div>
      <div class="meta">${esc(s.partner || '')} · проверка заняла ${dur != null ? dur + ' мин' : '—'} · риск ${s.risk_score != null ? s.risk_score : '—'}/100</div></div>
      <div class="verdict ${bad ? 'bad' : 'ok'}">${bad ? 'Не пускаем — вернули на доработку' : 'Допущен в маркетплейс'}</div></div>
    <div class="nums">
      <div class="num"><b style="color:var(--crit)">${nAttack}</b><span>доказано живой атакой</span><small>верификатор повторил с нуля</small></div>
      <div class="num"><b style="color:var(--run)">${nEmu}</b><span>показано в эмуляторе</span><small>что мини-апп делает у клиента</small></div>
      <div class="num"><b>${nCode}</b><span>найдено в коде</span><small>правила и ИИ-ревью</small></div>
      <div class="num"><b style="color:var(--med)">${nDep}</b><span>уязвимые библиотеки</span><small>известные CVE в зависимостях</small></div>
    </div>
    <div class="list">${F.slice(0, 6)
      .map((f) => {
        const [c, t] = how(f);
        return `<div class="row">${sevc(f.severity)}<span class="ttl">${esc(f.title)}</span><span class="how ${c}"><i></i>${t}</span></div>`;
      })
      .join('')}</div>
  </section>`);

  // 3 — доказательство, а не мнение
  const pr =
    F.find((f) => f.status === 'reproduced' && !isEmu(f) && /bankUserId|личност|identity/i.test(f.title + (f.plain || ''))) ||
    F.find((f) => f.status === 'reproduced' && !isEmu(f) && f.severity === 'critical') ||
    F.find((f) => f.status === 'reproduced' && !isEmu(f));
  const ph = (p) => esc(String(p || '').replace(/^https?:\/\/[^/]+/, ''));
  const steps = pr && pr.proof && pr.proof.steps ? pr.proof.steps : [];
  slides.push(`<section class="slide">${top(3)}
    <h1>Не мнение, а <em>работающая атака</em></h1>
    ${pr ? `<div class="two">
      <div class="card2"><h4>Что не так</h4><div class="fstitle">${esc(pr.title)}</div><p>${esc(clip(pr.plain, 300))}</p><h4>Чем грозит банку</h4><p style="margin:0">${esc(clip(pr.impact, 170))}</p></div>
      <div class="card2"><h4>Что сделал агент</h4>${steps
        .slice(0, 4)
        .map((x, i) => {
          const line = String(x.request || '').split('\n')[0];
          const okc = x.status && x.status < 400;
          return `<div class="req"><span class="k">${i + 1}</span><span class="t"><span class="ttl">${esc(clip(x.title, 90))}</span><span class="url">${ph(line)}</span></span><span class="st ${okc ? 'ok' : 'no'}">${x.status || ''}</span></div>`;
        })
        .join('')}${steps.length > 4 ? `<div class="more">и ещё ${steps.length - 4} шаг(а)</div>` : ''}
        <h4 style="margin-top:20px">Верификатор повторил с новой учёткой</h4>${(pr.proof && pr.proof.checks ? pr.proof.checks : [])
          .slice(0, 2)
          .map((c) => `<div class="check"><b>✓</b><span>${esc(clip(c.note || c.detail, 110))}</span></div>`)
          .join('')}</div>
    </div>` : '<p class="empty3">В этой проверке нет находок, доказанных живой атакой.</p>'}
  </section>`);

  // 4 — эмулятор
  const em = F.find((f) => isEmu(f) && /ПДН/.test(JSON.stringify(f.proof || {}))) || F.find(isEmu);
  const raw = em && em.proof && em.proof.steps && em.proof.steps[0] ? String(em.proof.steps[0].body || '') : '';
  const keep = raw
    .split('\n')
    .filter((l) => /^(OPEN|TAP|PAY|EGRESS|REQ|LAUNCH|NAV)\b/.test(l))
    .slice(0, 12);
  const kind = (l) => (l.startsWith('EGRESS') ? 'egress' : l.startsWith('PAY') ? 'pay' : l.startsWith('TAP') ? 'tap' : /^(OPEN|LAUNCH|NAV)/.test(l) ? 'open' : 'req');
  const pretty = (l) => {
    const k = l.split(' ')[0];
    let rest = l.slice(k.length + 1);
    let tag = '';
    const m = rest.match(/ПДН КЛИЕНТА: (.*)$/);
    if (m) {
      tag = `<span class="tag">ДАННЫЕ КЛИЕНТА: ${esc(m[1])}</span>`;
      rest = rest.slice(0, m.index);
    }
    rest = rest
      .replace(/ body .*$/, '')
      .replace(/ \[[^\]]*\]/, '')
      .replace('→ третья сторона, не отправлено', '→ третья сторона (перехвачено)')
      .replace(/→ цель \S+/, '→ сервер партнёра')
      .replace('заглушка сценария', 'подменённый ответ');
    return `<div class="${kind(l)}"><span class="k">${esc(k)}</span>${esc(rest.slice(0, 120))}${tag}</div>`;
  };
  const allEmu = F.filter(isEmu);
  slides.push(`<section class="slide">${top(4)}
    <h1>Запускаем <em>сам мини-апп</em> — как его откроет клиент банка</h1>
    <p class="lead" style="margin-bottom:26px">Эмулятор открывает экраны, нажимает кнопки и проходит оплату. Каждый запрос из приложения перехватывается — к третьим сторонам ничего не уходит.</p>
    <div class="emuwrap"><div class="term">${keep.length ? keep.map(pretty).join('') : '<div>В этой проверке эмулятор ещё не запускался.</div>'}</div>
      <div class="side3">${allEmu
        .slice(0, 3)
        .map((f) => `<div class="num"><span style="margin:0 0 6px;font-weight:600;color:var(--ink)">${esc(clip(f.title, 80))}</span><small>${esc(clip(f.plain, 120))}</small></div>`)
        .join('') || '<div class="num"><span>Эмулятор ничего не нашёл</span></div>'}</div></div>
  </section>`);

  // 5 — исправил → перепроверили
  const fc = s.fix_check;
  const ST = { open: 'не исправлено', fixed: 'исправлено', not_rechecked: 'не перепроверено' };
  slides.push(`<section class="slide">${top(5)}
    <h1>Партнёр исправил? <em>Проверяем снова</em> — автоматически</h1>
    <p class="lead" style="margin-bottom:26px">В новой версии сначала повторяются все старые атаки. Партнёр видит, что исправлено, а что нет${fc ? ` (сравнение с версией ${esc(fc.prev_version)})` : ''}.</p>
    ${fc ? `<div class="fixnums">
      <div class="num"><b style="color:var(--ok)">${fc.summary.fixed}</b><span>исправлено</span><small>старая атака больше не работает</small></div>
      <div class="num"><b style="color:var(--crit)">${fc.summary.open}</b><span>не исправлено</span><small>старая атака всё ещё работает</small></div>
      <div class="num"><b style="color:var(--muted)">${fc.summary.not_rechecked}</b><span>не перепроверено</span><small>нечем было проверить</small></div>
      <div class="num"><b style="color:var(--high)">${fc.summary.new}</b><span>новое в версии</span><small>раньше этого не было</small></div>
    </div>
    <div class="list">${fc.items
      .slice()
      .sort((a, b) => ['fixed', 'open', 'not_rechecked'].indexOf(a.status) - ['fixed', 'open', 'not_rechecked'].indexOf(b.status) || ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity))
      // сначала исправленное (до 3), затем главное неисправленное — чтобы на слайде было видно оба исхода
      .filter((i, n, all) => i.status !== 'fixed' || all.filter((x) => x.status === 'fixed').indexOf(i) < 3)
      .slice(0, 5)
      .map((i) => `<div class="frow"><span class="ttl">${sevc(i.severity)}${esc(i.title)}</span><span class="st-chip ${i.status}">${ST[i.status] || i.status}</span></div>`)
      .join('')}</div>` : '<p class="empty3">Это первая версия мини-аппа — сравнение появится со следующей заявкой.</p>'}
  </section>`);

  document.getElementById('deck').innerHTML = only ? slides[only - 1] || '' : slides.join('');
  document.body.dataset.ready = '1';
})();
