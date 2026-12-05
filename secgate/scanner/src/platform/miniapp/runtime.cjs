// Среда исполнения мини-аппа для безголового эмулятора. Запускается дочерним Node с --permission:
// без доступа к файлам (кроме этого скрипта), без сети, без дочерних процессов, с пустым env.
// Код партнёра получает от родителя по IPC и исполняет в vm-контексте с эмуляцией my.*, App/Page/getApp
// и мостов BCC. Любой сетевой запрос мини-аппа уходит родителю — тот решает: на цель через scope-прокси,
// заглушка или «наружу не отправлено». Это граница по процессу (--permission), а не по vm.
'use strict';
const vm = require('vm');

const MAX_EVENTS = 400;
const events = [];
let seq = 0;
const ev = (kind, o) => {
  if (events.length < MAX_EVENTS) events.push({ n: ++seq, t: Date.now(), kind, ...o });
};
const clip = (v, n = 1500) => {
  let s;
  try {
    s = typeof v === 'string' ? v : JSON.stringify(v);
  } catch {
    s = String(v);
  }
  return s && s.length > n ? s.slice(0, n) + '…' : s;
};

// ---------- запросы к родителю ----------
let reqId = 0;
let inflight = 0;
const waiting = new Map();
process.on('message', (m) => {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'res' && waiting.has(m.id)) {
    const cb = waiting.get(m.id);
    waiting.delete(m.id);
    inflight--;
    cb(m);
  } else if (m.type === 'init') init(m);
  else if (m.type === 'run') run(m.actions || []).then(
    () => process.send({ type: 'done', events }),
    (e) => process.send({ type: 'done', events, error: String((e && e.stack) || e).slice(0, 600) })
  );
});
function ask(payload) {
  return new Promise((resolve) => {
    const id = ++reqId;
    inflight++;
    ev('req', { rid: id });
    waiting.set(id, resolve);
    process.send({ type: 'req', id, ...payload });
  });
}

// ---------- состояние ----------
let cfg = null;
let bundle = '';
const storage = new Map();
const pageDefs = new Map(); // route → options
let appDef = null;
let appInst = null;
const stack = []; // открытые страницы
let currentRoute = null;
let pendingPay = null;
let timers = 0;

function encQuery(data) {
  return Object.entries(data || {})
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : String(v)))
    .join('&');
}
function parseUrl(url) {
  const [p, qs] = String(url || '').split('?');
  const query = {};
  for (const kv of (qs || '').split('&').filter(Boolean)) {
    const i = kv.indexOf('=');
    const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
    query[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
  }
  return { route: p.replace(/^\/+/, ''), query };
}
const cb = (o, name, arg) => {
  try {
    if (o && typeof o[name] === 'function') o[name](arg);
  } catch (e) {
    ev('error', { where: 'callback ' + name, message: String(e && e.message) });
  }
};
function finish(o, ok, res) {
  cb(o, ok ? 'success' : 'fail', res);
  cb(o, 'complete', res);
}

// ---------- my.* ----------
function makeMy() {
  const known = {
    request(o) {
      o = o || {};
      const method = String(o.method || 'GET').toUpperCase();
      const headers = Object.assign({}, o.headers || o.header || {});
      const ct = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
      let url = String(o.url || '');
      let body;
      if (o.data !== undefined && o.data !== null) {
        if (method === 'GET' || method === 'HEAD') {
          if (typeof o.data === 'object') {
            const qs = encQuery(o.data);
            if (qs) url += (url.includes('?') ? '&' : '?') + qs;
          }
        } else if (typeof o.data === 'string') body = o.data;
        else if (ct && /json/i.test(headers[ct])) body = JSON.stringify(o.data);
        else {
          body = encQuery(o.data);
          if (!ct) headers['content-type'] = 'application/x-www-form-urlencoded';
        }
      }
      const p = ask({ kind: 'http', method, url, headers, body, page: currentRoute }).then((r) => {
        if (r.error) {
          const err = { error: 19, errorMessage: r.error, status: r.status || 0 };
          finish(o, false, err);
          return Promise.reject(err);
        }
        let data = r.body;
        if ((o.dataType || 'json') === 'json') {
          try {
            data = JSON.parse(r.body);
          } catch {
            /* оставляем текст */
          }
        }
        const res = { status: r.status, statusCode: r.status, data, headers: r.headers || {} };
        finish(o, true, res);
        return res;
      });
      p.catch(() => {});
      return { abort() {}, then: p.then.bind(p), catch: p.catch.bind(p) };
    },
    setStorageSync(o) {
      ev('my', { api: 'setStorageSync', args: clip(o, 400) });
      storage.set(String(o.key), JSON.parse(JSON.stringify(o.data === undefined ? null : o.data)));
    },
    getStorageSync(o) {
      const k = String(o && o.key);
      return { data: storage.has(k) ? storage.get(k) : null };
    },
    removeStorageSync(o) {
      storage.delete(String(o && o.key));
    },
    clearStorageSync() {
      storage.clear();
    },
    setStorage(o) {
      known.setStorageSync(o);
      finish(o, true, {});
    },
    getStorage(o) {
      const r = known.getStorageSync(o);
      finish(o, r.data !== null, r);
    },
    removeStorage(o) {
      known.removeStorageSync(o);
      finish(o, true, {});
    },
    clearStorage(o) {
      storage.clear();
      finish(o, true, {});
    },
    getSystemInfoSync() {
      return { platform: 'android', model: 'secgate-emulator', version: '10.6.0', windowWidth: 390, windowHeight: 844, pixelRatio: 3, language: 'ru', app: 'bcc' };
    },
    getSystemInfo(o) {
      finish(o, true, known.getSystemInfoSync());
    },
    navigateTo(o) {
      ev('nav', { api: 'navigateTo', url: String(o && o.url) });
      queueNav(o, false);
    },
    redirectTo(o) {
      ev('nav', { api: 'redirectTo', url: String(o && o.url) });
      queueNav(o, true);
    },
    reLaunch(o) {
      ev('nav', { api: 'reLaunch', url: String(o && o.url) });
      queueNav(o, true);
    },
    switchTab(o) {
      ev('nav', { api: 'switchTab', url: String(o && o.url) });
      queueNav(o, true);
    },
    navigateBack(o) {
      ev('nav', { api: 'navigateBack' });
      if (stack.length > 1) {
        const p = stack.pop();
        cb(p.opts, 'onUnload');
        currentRoute = stack[stack.length - 1].route;
      }
      finish(o, true, {});
    },
    tradePay(o) {
      o = o || {};
      // настоящая касса — нативная шторка банка с подтверждением пользователя; исход задаёт сценарий
      const outcome = cfg.pay || 'success';
      ev('tradePay', { tradeNO: o.tradeNO || o.orderStr || null, outcome, page: currentRoute });
      const codes = { success: '9000', fail: '4000', cancel: '6001' };
      const res = { resultCode: codes[outcome] || '4000' };
      pendingPay = Promise.resolve().then(() => finish(o, outcome === 'success', res));
    },
    confirm(o) {
      ev('my', { api: 'confirm', args: clip({ title: o && o.title, content: o && o.content }, 300) });
      finish(o, true, { confirm: cfg.confirm !== false });
    },
    alert(o) {
      ev('ui', { api: 'alert', text: clip(o && (o.content || o.title), 300) });
      finish(o, true, {});
    },
    showToast(o) {
      ev('ui', { api: 'showToast', text: clip(o && (o.content || o.title), 300) });
      finish(o, true, {});
    },
    getAuthCode(o) {
      ev('my', { api: 'getAuthCode', args: clip(o, 200) });
      finish(o, true, { authCode: 'emu-auth-code' });
    }
  };
  return new Proxy(known, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (k in t) return t[k];
      // любой другой my.* — фиксируем вызов и отвечаем «успешно, пусто»
      return function (o) {
        ev('my', { api: k, args: clip(o, 400) });
        if (o && typeof o === 'object') finish(o, true, {});
        return /Sync$/.test(k) ? {} : undefined;
      };
    }
  });
}

// ---------- навигация и страницы ----------
const navQueue = [];
function queueNav(o, replace) {
  navQueue.push({ url: String((o && o.url) || ''), replace });
  finish(o, true, {});
}

function makeInstance(route, opts) {
  const inst = Object.create(null);
  for (const [k, v] of Object.entries(opts)) inst[k] = typeof v === 'function' ? v : v;
  inst.data = JSON.parse(JSON.stringify(opts.data || {}));
  inst.route = route;
  inst.setData = function (patch, done) {
    for (const [k, v] of Object.entries(patch || {})) {
      // поддерживаем пути вида 'a.b' и 'list[0].x' — без подробностей, только верхний уровень и точку
      const parts = k.replace(/\[(\d+)\]/g, '.$1').split('.');
      let o = inst.data;
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] = o[parts[i]] && typeof o[parts[i]] === 'object' ? o[parts[i]] : {};
      o[parts[parts.length - 1]] = v;
    }
    ev('setData', { page: route, patch: clip(patch, 700) });
    if (typeof done === 'function') done();
  };
  inst.$spliceData = inst.setData;
  return inst;
}

async function openPage(url, replace) {
  const { route, query } = parseUrl(url);
  const opts = pageDefs.get(route);
  if (!opts) {
    ev('error', { where: 'navigation', message: 'нет такой страницы: ' + route });
    return;
  }
  if (replace && stack.length) {
    const p = stack.pop();
    await call(p.inst, 'onUnload');
  }
  const inst = makeInstance(route, opts);
  stack.push({ route, inst, opts });
  currentRoute = route;
  ev('open', { page: route, query });
  await call(inst, 'onLoad', query);
  await call(inst, 'onShow');
  await call(inst, 'onReady');
}

async function call(inst, name, arg) {
  if (!inst || typeof inst[name] !== 'function') return;
  try {
    await inst[name](arg);
  } catch (e) {
    ev('error', { where: (inst.route || 'app') + '.' + name, message: String((e && e.message) || clip(e, 300)) });
  }
}

/** ждём, пока мини-апп успокоится: нет запросов, таймеров и переходов */
async function settle() {
  const end = Date.now() + 20000;
  let quiet = 0;
  while (Date.now() < end) {
    if (pendingPay) {
      const p = pendingPay;
      pendingPay = null;
      await p;
    }
    while (navQueue.length) {
      const n = navQueue.shift();
      if (stack.length > 12) {
        ev('error', { where: 'navigation', message: 'слишком глубокая навигация' });
        break;
      }
      await openPage(n.url, n.replace);
    }
    await new Promise((r) => setTimeout(r, 40));
    if (inflight === 0 && timers === 0 && !navQueue.length && !pendingPay) quiet++;
    else quiet = 0;
    if (quiet >= 3) return;
  }
  ev('error', { where: 'settle', message: 'мини-апп не успокоился за 20 с (висящие запросы или таймеры)' });
}

// ---------- запуск ----------
let ctx = null;
function init(m) {
  cfg = m.config || {};
  bundle = String(m.bundle || '');
  for (const [k, v] of Object.entries(cfg.storage || {})) storage.set(k, v);
  const my = makeMy();
  const identity = cfg.identity || {};
  const bridges = {
    identity: {
      getIdentity: async () => {
        ev('bridge', { api: 'identityBridge.getIdentity', page: currentRoute });
        return Object.assign({}, identity);
      }
    },
    payment: {
      holdAmount: async (r) => {
        const outcome = cfg.pay || 'success';
        ev('tradePay', { api: 'paymentBridge.holdAmount', args: clip(r, 300), outcome, page: currentRoute });
        return outcome === 'success' ? { status: 'held', holdId: 'emu-hold-1' } : outcome === 'cancel' ? { status: 'cancelled' } : { status: 'declined', reason: 'emulator' };
      }
    },
    other: (name) =>
      new Proxy(
        {},
        {
          get: (_, k) => async (...a) => {
            ev('bridge', { api: name + '.' + String(k), args: clip(a, 300) });
            return { status: 'granted', granted: true };
          }
        }
      )
  };
  const sandbox = {
    my,
    console: {
      log: (...a) => ev('console', { level: 'log', text: clip(a.map((x) => (typeof x === 'string' ? x : clip(x, 300))).join(' '), 500) }),
      info: (...a) => ev('console', { level: 'info', text: clip(a.join(' '), 500) }),
      warn: (...a) => ev('console', { level: 'warn', text: clip(a.join(' '), 500) }),
      error: (...a) => ev('console', { level: 'error', text: clip(a.join(' '), 500) }),
      debug: () => {}
    },
    setTimeout: (fn, ms, ...a) => {
      timers++;
      return setTimeout(() => {
        timers--;
        try {
          fn(...a);
        } catch (e) {
          ev('error', { where: 'setTimeout', message: String(e && e.message) });
        }
      }, Math.min(Number(ms) || 0, 3000));
    },
    clearTimeout: (h) => {
      if (h) {
        clearTimeout(h);
        timers = Math.max(0, timers - 1);
      }
    },
    setInterval: () => 0, // повторяющиеся таймеры не крутим — эмулятор исполняет сценарий, а не живёт
    clearInterval: () => {},
    App: (o) => {
      appDef = o || {};
    },
    Page: (o) => {
      pageDefs.set(sandbox.__route, o || {});
    },
    Component: () => {},
    getApp: () => appInst || appDef || {},
    getCurrentPages: () => stack.map((p) => p.inst),
    __route: null,
    __bcc: bridges,
    URLSearchParams,
    TextEncoder,
    TextDecoder
  };
  ctx =vm.createContext(sandbox, { codeGeneration: { strings: true, wasm: false } });
  try {
    new vm.Script(bundle, { filename: 'miniapp.bundle.js' }).runInContext(ctx, { timeout: 5000 });
  } catch (e) {
    ev('error', { where: 'bundle', message: String((e && e.message) || e).slice(0, 400) });
  }
  ev('boot', { pages: [...pageDefs.keys()], app: Boolean(appDef) });
  process.send({ type: 'ready', pages: [...pageDefs.keys()] });
}

async function run(actions) {
  for (const a of actions) {
    if (events.length >= MAX_EVENTS) break;
    if (a.launch) {
      appInst = appDef ? Object.assign(Object.create(null), appDef) : {};
      if (appDef) appInst.globalData = JSON.parse(JSON.stringify(appDef.globalData || {}));
      ev('launch', { query: a.query || {} });
      await call(appInst, 'onLaunch', { query: a.query || {}, path: a.open || '' });
      await settle();
    }
    if (a.open) {
      await openPage(a.open + (a.query && Object.keys(a.query).length ? '?' + encQuery(a.query) : ''), Boolean(a.replace));
      await settle();
    } else if (a.tap || a.handler || a.input) {
      const top = stack[stack.length - 1];
      const name = a.tap || a.handler || (a.input && a.input.handler);
      if (!top || typeof top.inst[name] !== 'function') {
        ev('error', { where: 'tap', message: `на странице ${top ? top.route : '—'} нет обработчика ${name}` });
        continue;
      }
      const value = a.input ? a.input.value : a.value;
      const evt =
        a.input || a.value !== undefined
          ? value
          : { type: 'tap', detail: a.detail || {}, currentTarget: { dataset: a.dataset || {} }, target: { dataset: a.dataset || {} } };
      ev('tap', { page: top.route, handler: name, arg: clip(evt, 200) });
      await call(top.inst, name, evt);
      await settle();
    } else if (a.back) {
      makeMy().navigateBack({});
    }
  }
  ev('end', { page: currentRoute, data: currentRoute ? clip(stack[stack.length - 1].inst.data, 1500) : null, storage: clip(Object.fromEntries(storage), 800) });
}
