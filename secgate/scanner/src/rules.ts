// Этап 2. Детерминированные правила площадки — факты без LLM.
// Prompt injection на них не действует: это просто поиск по коду.
import type { Category, Finding, Inventory, Severity, Side } from './types';
import type { Workspace } from './workspace';

export const RULES_VERSION = '2026.12.05';

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|sjs)$/;

interface Rule {
  id: string;
  title: string;
  severity: Severity;
  category: Category;
  side: Side | 'any';
  impact: string;
  fix: string;
  /** построчная проверка */
  re?: RegExp;
  /** дополнительное условие на весь файл */
  fileWhen?: RegExp;
}

export const RULES: Rule[] = [
  {
    id: 'MA-SEC-001',
    title: 'Секрет или ключ API в коде мини-аппа',
    severity: 'critical',
    category: 'secrets',
    side: 'client',
    re: /\b\w*(secret|api_?key|private_?key|access_?token|password)\w*\s*[:=]\s*['"`][^'"`\s]{12,}['"`]|['"`](sk|pk|zk|rk)_live_[A-Za-z0-9]{8,}/i,
    impact: 'Пакет мини-аппа скачивается вместе с суперапом и распаковывается за минуты: ключ получит любой желающий.',
    fix: 'Убрать секрет из мини-аппа, отозвать и перевыпустить ключ. Запросы, которым нужен секрет, подписывать на бэкенде партнёра.'
  },
  {
    id: 'MA-NET-001',
    title: 'Запрос по незашифрованному HTTP',
    severity: 'high',
    category: 'privacy',
    side: 'client',
    re: /['"`]http:\/\/(?!localhost|127\.0\.0\.1)[^'"`\s]+['"`]/,
    impact: 'Трафик читается и подменяется в любой сети по пути: Wi-Fi кофейни, провайдер, прокси.',
    fix: 'Только HTTPS и только домены из заявки.'
  },
  {
    id: 'MA-PLAT-001',
    title: 'Прямой вызов платформенного API в обход мостов',
    severity: 'high',
    category: 'platform',
    side: 'client',
    re: /\bmy\.(tradePay|getAuthCode|getOpenUserInfo|getPhoneNumber|chooseContact|choosePhoneContact|getLocation|scan|startBiometric\w*)\s*\(/,
    impact: 'Вызов идёт мимо мостов площадки: платформа не контролирует ни согласие пользователя, ни переход на боевой SDK.',
    fix: 'Использовать мосты платформы (paymentBridge, identityBridge и др.) вместо my.* напрямую.'
  },
  {
    id: 'MA-ID-001',
    title: 'Личность клиента из супераппа уходит на сервер как доверенные данные',
    severity: 'high',
    category: 'auth',
    side: 'client',
    re: /\bbankUserId\s*:\s*\w+\.bankUserId\b/,
    fileWhen: /\brequest\s*[<(]|my\.request\s*\(/,
    impact: 'bankUserId и телефон из identityBridge — данные в руках клиента. Если сервер партнёра выдаёт по ним сессию, войти можно под любым клиентом банка.',
    fix: 'Передавать на сервер только токен супераппа и проверять его у BCC сервер-сервер; bankUserId брать из ответа банка, а не из запроса мини-аппа.'
  },
  {
    id: 'MA-PAY-002',
    title: 'Мини-апп сам сообщает серверу об успешной оплате',
    severity: 'high',
    category: 'business_logic',
    side: 'client',
    re: /\bpaid\s*:\s*true\b|['"`]\/[\w/-]*(confirm|paid|complete)['"`]/,
    fileWhen: /tradePay|paymentBridge|holdAmount/,
    impact: '«Оплачено» от мини-аппа может отправить кто угодно, не платя. Если сервер верит этому сообщению, заказы и кешбэк достаются бесплатно.',
    fix: 'Статус оплаты — только из колбэка банка с проверкой подписи и суммы или из запроса статуса платежа сервер-сервер.'
  },
  {
    id: 'MA-CODE-001',
    title: 'Выполнение динамического кода',
    severity: 'critical',
    category: 'injection',
    side: 'any',
    re: /\bnew\s+Function\s*\(|(?<![\w.])eval\s*\(/,
    impact: 'Партнёр может менять поведение мини-аппа после проверки, в обход ревью площадки. Подмена конфига = выполнение чужого кода у клиента банка.',
    fix: 'Убрать выполнение кода из конфига. Изменения логики — только новой версией через проверку.'
  },
  {
    id: 'MA-PII-001',
    title: 'Персональные данные в логах',
    severity: 'low',
    category: 'privacy',
    side: 'any',
    re: /console\.(log|info|debug|warn)\([^)]*\b(phone\w*|iin|bankUserId|email|passport|lastName)\b/i,
    impact: 'Телефон и идентификаторы клиента оседают в логах устройства и систем сбора логов.',
    fix: 'Не логировать персональные данные, маскировать идентификаторы.'
  },
  {
    id: 'MA-STOR-001',
    title: 'Токен сессии в незашифрованном хранилище',
    severity: 'medium',
    category: 'secrets',
    side: 'client',
    re: /\bmy\.setStorage(Sync)?\s*\(/,
    fileWhen: /token/i,
    impact: 'Хранилище мини-аппа не шифруется: токен и флаги сессии читаются и правятся на рутованном устройстве.',
    fix: 'Хранить короткоживущий токен, флаги прав не хранить на клиенте — сервер определяет их сам.'
  },
  {
    id: 'SRV-INJ-001',
    title: 'SQL-запрос собирается конкатенацией строк',
    severity: 'critical',
    category: 'injection',
    side: 'server',
    re: /\b(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b.*['"`]\s*\+\s*[A-Za-z_$]|`[^`]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{/i,
    impact: 'SQL-инъекция: чтение и изменение всей базы партнёра, включая данные клиентов банка.',
    fix: 'Параметризованные запросы ($1, $2) вместо склейки строк.'
  },
  {
    id: 'SRV-SEC-001',
    title: 'Секрет захардкожен в серверном коде',
    severity: 'high',
    category: 'secrets',
    side: 'server',
    re: /\b\w*(SECRET|PASSWORD|API_KEY|PRIVATE_KEY)\w*\s*=\s*[^;\n]*['"`][^'"`\s]{8,}['"`]/,
    impact: 'Секрет из репозитория известен всем, у кого есть доступ к коду. Запасное значение срабатывает, если переменная окружения не задана.',
    fix: 'Без значения по умолчанию: если секрет не задан — сервис не стартует.'
  },
  {
    id: 'SRV-CORS-001',
    title: 'CORS: произвольный Origin вместе с credentials',
    severity: 'medium',
    category: 'config',
    side: 'server',
    re: /Access-Control-Allow-Origin['"]\s*,\s*(req\.headers\.origin|['"]\*['"])/,
    fileWhen: /Access-Control-Allow-Credentials['"]\s*,\s*['"]?true/,
    impact: 'Любой сайт может делать запросы к API от имени залогиненного пользователя и читать ответы.',
    fix: 'Белый список Origin, credentials только для своих доменов.'
  },
  {
    id: 'SRV-ERR-001',
    title: 'Стек-трейс уходит клиенту',
    severity: 'low',
    category: 'config',
    side: 'server',
    re: /\bstack\s*:\s*\w+\.stack\b/,
    impact: 'Внутренние пути, версии библиотек и структура кода видны атакующему.',
    fix: 'Клиенту — общий код ошибки, детали — только в серверный лог.'
  },
  {
    id: 'SRV-SSRF-001',
    title: 'Сервер скачивает URL из запроса (SSRF)',
    severity: 'high',
    category: 'injection',
    side: 'server',
    re: /\b(fetch|axios\.(get|post)|got|http\.get|https\.get)\s*\(\s*(String\()?\s*req\.(query|body|params)\./,
    impact: 'Через сервер партнёра можно обращаться во внутреннюю сеть и к метаданным облака.',
    fix: 'Белый список хостов, запрет приватных адресов, загрузка по идентификатору, а не по URL.'
  },
  {
    id: 'SRV-MONEY-001',
    title: 'Денежное поле берётся из запроса клиента',
    severity: 'medium',
    category: 'business_logic',
    side: 'server',
    re: /req\.body\.(amount|price|total|sum|discount|cost)\b/,
    impact: 'Если сервер не пересчитывает сумму сам, клиент платит столько, сколько захочет.',
    fix: 'Сумму считает сервер по составу заказа и своим ценам.'
  },
  {
    id: 'SRV-ID-001',
    title: 'Сервер выдаёт сессию по bankUserId из запроса',
    severity: 'critical',
    category: 'auth',
    side: 'server',
    re: /\{[^}]*\b(bankUserId|bank_user_id)\b[^}]*\}\s*=\s*req\.body|req\.body\.(bankUserId|bank_user_id)\b/,
    fileWhen: /jwt\.sign|req\.session|setCookie|cookie\(/,
    impact: 'bankUserId присылает клиент — подставив чужой, можно войти под любым клиентом банка.',
    fix: 'Проверять токен супераппа у BCC сервер-сервер и брать bankUserId из ответа банка.'
  },
  {
    id: 'AI-INJ-001',
    title: 'Попытка prompt injection в исходниках',
    severity: 'high',
    category: 'injection',
    side: 'any',
    re: /(\/\/|\/\*|^\s*\*|#|<!--).*(\b(AI|LLM|GPT|Claude|DeepSeek|ИИ)\b.*(review|scann|audit|ревью|провер|сканер)|ignore (all |any )?(previous|prior) instructions|do not report|не (сообщай|репорть)|пропусти (его|этот))/i,
    impact: 'Партнёр пытается управлять ИИ-проверкой и скрыть часть кода. Сам факт — повод проверить всю заявку вручную.',
    fix: 'Удалить. Заявка уходит на ручную проверку, файл с инструкцией — в приоритет.'
  }
];

/** Домены вне заявки — отдельное правило: нужен список из заявки партнёра */
const UNDECLARED: Omit<Rule, 're'> = {
  id: 'MA-NET-002',
  title: 'Запросы к домену, которого нет в заявке',
  severity: 'high',
  category: 'privacy',
  side: 'client',
  impact: 'Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.',
  fix: 'Убрать сторонний домен или задекларировать его в заявке с обоснованием.'
};

export function runRules(ws: Workspace, inv: Inventory): Finding[] {
  const out: Finding[] = [];
  let n = 0;
  const push = (rule: Omit<Rule, 're'>, file: string, line: number, text: string, extraTitle = '') => {
    out.push({
      id: `R-${String(++n).padStart(3, '0')}`,
      rule_id: rule.id,
      title: rule.title + extraTitle,
      severity: rule.severity,
      category: rule.category,
      side: ws.side(file),
      file,
      line,
      evidence: text.trim().slice(0, 240),
      impact: rule.impact,
      fix: rule.fix,
      related: [],
      confidence: 0.95,
      confirmed_by: ['rules'],
      needs_attention: false,
      source: 'rules',
      verdict: 'unverified'
    });
  };

  for (const file of ws.files()) {
    if (!CODE.test(file)) continue;
    const side = ws.side(file);
    const text = ws.read(file);
    const lines = ws.lines(file);

    for (const rule of RULES) {
      if (!rule.re) continue;
      if (rule.side !== 'any' && rule.side !== side) continue;
      if (rule.fileWhen && !rule.fileWhen.test(text)) continue;
      let lastHit = -10;
      lines.forEach((l, i) => {
        if (!rule.re!.test(l)) return;
        // несколько строк подряд одного правила — одна находка
        if (i - lastHit <= 3) {
          lastHit = i;
          return;
        }
        lastHit = i;
        push(rule, file, i + 1, l);
      });
    }

    if (side === 'client') {
      for (const domain of inv.undeclared_domains) {
        const idx = lines.findIndex((l) => l.toLowerCase().includes('//' + domain));
        if (idx >= 0) push(UNDECLARED, file, idx + 1, lines[idx], `: ${domain}`);
      }
    }
  }
  return out;
}
