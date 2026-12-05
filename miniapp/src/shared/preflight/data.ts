// Сгенерировано scripts/export-preflight-data.mjs из API платформы Preflight (2026-12-05T06:19).
// Не править руками: перегенерируйте скриптом.
import type { PfSubmission } from './types';

export const SUBMISSIONS: PfSubmission[] = [
  {
    "id": "SUB-1006",
    "appName": "Аптека Плюс",
    "partner": "ТОО «Аптека Плюс»",
    "version": "1.0.0",
    "source": "h5",
    "status": "auto_check",
    "updatedAt": "2026-12-05T06:18:26.178Z",
    "history": [
      {
        "at": "2026-12-05T06:04:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-12-05T06:18:26.178Z",
        "status": "auto_check"
      }
    ],
    "decision": null,
    "run": null
  },
  {
    "id": "SUB-1004",
    "appName": "Kino.kz Билеты",
    "partner": "ТОО «Kino Group»",
    "version": "3.2.1",
    "source": "h5",
    "status": "in_review",
    "updatedAt": "2026-12-05T04:10:53.178Z",
    "history": [
      {
        "at": "2026-12-05T03:39:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-12-05T04:09:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-05T04:10:53.178Z",
        "status": "in_review"
      }
    ],
    "decision": null,
    "run": {
      "number": 1,
      "verdict": "ready_with_warnings",
      "counts": {
        "critical": 0,
        "high": 1,
        "medium": 1,
        "low": 2,
        "passed": 56,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 16,
        "skipped": 0,
        "counts": {
          "critical": 0,
          "high": 1,
          "medium": 0,
          "low": 0
        },
        "findings": [
          {
            "id": "RUN-1004-1-MA-NET-002",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: your-api.example.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/tools/examples/pay-confirm/index.ts:64",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 47,
        "passed": 40,
        "skipped": 4,
        "counts": {
          "critical": 0,
          "high": 0,
          "medium": 1,
          "low": 2
        },
        "findings": [
          {
            "id": "RUN-1004-1-QA-025",
            "severity": "medium",
            "title": "Первый экран загружается дольше 2,5 с",
            "impact": "Медленный старт снижает конверсию и портит впечатление о супераппе.",
            "fix": "Сожмите изображения, разделите бандл, кэшируйте статику.",
            "ref": "Core Web Vitals (LCP ≤ 2,5 с, INP ≤ 200 мс, CLS ≤ 0,1); Правила BCC (производительность)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1004-1-QA-023",
            "severity": "low",
            "title": "Пустые экраны без пояснений",
            "impact": "Клиент не понимает, работает ли приложение.",
            "fix": "Добавьте пояснение и кнопку следующего шага («Сделать первый заказ»).",
            "ref": "Правила BCC (UI)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1004-1-QA-026",
            "severity": "low",
            "title": "Часть элементов недоступна для экранного диктора или плохо различима",
            "impact": "Клиенты с нарушениями зрения не смогут пользоваться сервисом.",
            "fix": "Добавьте aria-label кнопкам-иконкам, увеличьте области касания, проверьте контраст.",
            "ref": "WCAG 2.2 — 1.4.3, 2.5.8, 4.1.2",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      }
    }
  },
  {
    "id": "SUB-1001",
    "appName": "Coffee Go",
    "partner": "ТОО «Coffee Go Kazakhstan»",
    "version": "1.0.3",
    "source": "h5",
    "status": "in_review",
    "updatedAt": "2026-12-05T01:21:08.178Z",
    "history": [
      {
        "at": "2026-12-02T04:19:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-12-02T06:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-02T06:21:08.178Z",
        "status": "in_review"
      },
      {
        "at": "2026-12-03T02:19:26.178Z",
        "status": "changes_requested"
      },
      {
        "at": "2026-12-05T01:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-05T01:21:08.178Z",
        "status": "in_review"
      }
    ],
    "decision": null,
    "run": {
      "number": 7,
      "verdict": "blocked",
      "counts": {
        "critical": 1,
        "high": 3,
        "medium": 3,
        "low": 3,
        "passed": 49,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 14,
        "skipped": 0,
        "counts": {
          "critical": 1,
          "high": 1,
          "medium": 0,
          "low": 1
        },
        "findings": [
          {
            "id": "RUN-1001-7-MA-SEC-001",
            "severity": "critical",
            "title": "Секрет или ключ API в коде мини-аппа",
            "impact": "Пакет мини-аппа скачивается вместе с суперапом и распаковывается за минуты: ключ получит любой желающий.",
            "fix": "Убрать секрет из мини-аппа, отозвать и перевыпустить ключ. Запросы, которым нужен секрет, подписывать на бэкенде партнёра.",
            "ref": "SecGate MA-SEC-001",
            "where": "client/main.js:8",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1001-7-MA-NET-002",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: analytics.example-tracker.io",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/main.js:9",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1001-7-MA-PII-001",
            "severity": "low",
            "title": "Персональные данные в логах",
            "impact": "Телефон и идентификаторы клиента оседают в логах устройства и систем сбора логов.",
            "fix": "Не логировать персональные данные, маскировать идентификаторы.",
            "ref": "SecGate MA-PII-001",
            "where": "client/main.js:324",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 47,
        "passed": 35,
        "skipped": 4,
        "counts": {
          "critical": 0,
          "high": 2,
          "medium": 3,
          "low": 2
        },
        "findings": [
          {
            "id": "RUN-1001-7-QA-004",
            "severity": "high",
            "title": "После отказа оплаты приложение показывает ошибку вместо сообщения",
            "impact": "Клиент не понимает, списаны ли деньги, повторяет оплату и обращается в поддержку банка.",
            "fix": "Обработайте исход declined: покажите «Банк отклонил оплату» без технических деталей, сохраните корзину и предложите повторить.",
            "ref": "Правила BCC (мост оплаты); OWASP Top 10 A10:2025",
            "where": "main.js:358",
            "platforms": [
              "ios"
            ]
          },
          {
            "id": "RUN-1001-7-QA-006",
            "severity": "high",
            "title": "При таймауте оплаты бесконечная загрузка",
            "impact": "Клиент не знает, прошёл ли платёж, и может оплатить повторно.",
            "fix": "Ограничьте ожидание, затем запросите статус платежа на сервере и покажите экран «Проверяем статус оплаты».",
            "ref": "Правила BCC (мост оплаты); OWASP Top 10 A10:2025",
            "where": "",
            "platforms": [
              "android"
            ]
          },
          {
            "id": "RUN-1001-7-QA-016",
            "severity": "medium",
            "title": "Элементы уходят за край экрана",
            "impact": "Клиенты с небольшими экранами могут не найти кнопку и уйти.",
            "fix": "Сделайте вёрстку адаптивной от ширины 320 px и проверьте её в обоих профилях.",
            "ref": "WCAG 2.2 — 1.4.10 Reflow; Правила BCC (UI)",
            "where": "styles.css:216",
            "platforms": [
              "android"
            ]
          },
          {
            "id": "RUN-1001-7-QA-018",
            "severity": "medium",
            "title": "В тёмной теме текст нечитаем",
            "impact": "Клиенты с тёмной темой не могут прочитать информацию о заказе.",
            "fix": "Используйте цветовые токены темы вместо фиксированных цветов и проверьте контраст.",
            "ref": "WCAG 2.2 — 1.4.3, 1.4.11; Правила BCC (UI)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1001-7-QA-020",
            "severity": "medium",
            "title": "После «назад» теряется корзина",
            "impact": "Клиенту приходится собирать заказ заново.",
            "fix": "Храните состояние корзины на уровне приложения (роутер, хранилище состояния), а не внутри экрана.",
            "ref": "Правила BCC (навигация)",
            "where": "",
            "platforms": [
              "ios"
            ]
          },
          {
            "id": "RUN-1001-7-QA-023",
            "severity": "low",
            "title": "Пустые экраны без пояснений",
            "impact": "Клиент не понимает, работает ли приложение.",
            "fix": "Добавьте пояснение и кнопку следующего шага («Сделать первый заказ»).",
            "ref": "Правила BCC (UI)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      }
    }
  },
  {
    "id": "SUB-1008",
    "appName": "BCC Hackathon Starter",
    "partner": "Организаторы хакатона BCC",
    "version": "1.0.0",
    "source": "mpaas",
    "status": "in_review",
    "updatedAt": "2026-12-04T21:40:13.240Z",
    "history": [
      {
        "at": "2026-12-04T20:17:23.240Z",
        "status": "draft"
      },
      {
        "at": "2026-12-04T20:37:23.240Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-04T21:40:13.240Z",
        "status": "in_review"
      }
    ],
    "decision": null,
    "run": {
      "number": 1,
      "verdict": "blocked",
      "counts": {
        "critical": 3,
        "high": 11,
        "medium": 4,
        "low": 7,
        "passed": 128,
        "total": 160
      },
      "security": {
        "total": 24,
        "passed": 14,
        "skipped": 0,
        "counts": {
          "critical": 0,
          "high": 9,
          "medium": 0,
          "low": 1
        },
        "findings": [
          {
            "id": "RUN-1008-1-MA-NET-001",
            "severity": "high",
            "title": "Запрос по незашифрованному HTTP",
            "impact": "Трафик читается и подменяется в любой сети по пути: Wi-Fi кофейни, провайдер, прокси.",
            "fix": "Только HTTPS и только домены из заявки.",
            "ref": "SecGate MA-NET-001",
            "where": "client/scripts/network-doctor.mjs:31",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-MA-NET-002-1",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: edge.antdigital.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/scripts/network-doctor.mjs:35",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-MA-NET-002-2",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: my-team-ai.example.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/src/shared/api/env.ts:7",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-MA-NET-002-3",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: your-api.example.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/tools/catalog.ts:77",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-MA-NET-002-4",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: your-api.example.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/tools/examples/pay-confirm/index.ts:64",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-MA-NET-002-5",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: your-api.example.com",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/tools/examples/states/orders.ts:22",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 136,
        "passed": 114,
        "skipped": 0,
        "counts": {
          "critical": 3,
          "high": 2,
          "medium": 4,
          "low": 6
        },
        "findings": [
          {
            "id": "RUN-1008-1-BUG-01",
            "severity": "critical",
            "title": "Оплаченный счёт в ресторане можно оплатить ещё раз — деньги списываются повторно",
            "impact": "Клиент платит за один и тот же счёт дважды: вторая оплата на 7 370 ₸ проходит без предупреждения.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: После «Оплачено» тот же счёт нельзя оплатить второй раз одним нажатием: кнопка неактивна или приложение спрашивает подтверждение. Хост получает один запрос оплаты по заказу 12.",
            "ref": "QA Preflight · сценарий bill-05",
            "where": "cases/t1-payments/pages/bill/index.ts:72",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-BUG-05",
            "severity": "critical",
            "title": "Промокод в корзине нельзя применить: стрелка в поле не срабатывает",
            "impact": "Клиент не может получить скидку по промокоду и платит полную сумму.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: Для BCC10: подпись «Скидка применена», строка «Скидка −430 ₸», «Итого 4 670 ₸». Для ABC: подпись «Такого промокода нет».",
            "ref": "QA Preflight · сценарий cart-09",
            "where": "tools/examples/basket/index.axml:40",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-BUG-02",
            "severity": "critical",
            "title": "Экран оплаты принимает любую сумму и меняет большие числа: набрано 99 999 999 999 999 999 999, ушло 100 000 000 000 000 000 000",
            "impact": "Клиент видит и оплачивает не ту сумму, которую набрал. Предела суммы нет.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: Поле не даёт ввести сумму больше разумного предела или показывает ошибку. Сумма в поле равна набранной.",
            "ref": "QA Preflight · сценарий pay-08",
            "where": "cases/t1-payments/pages/pay/index.ts:47",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-BUG-04",
            "severity": "high",
            "title": "Шторка товара в меню и шторки сортировки и кэшбэка в каталоге открываются пустыми",
            "impact": "Клиент не видит, что добавляет в корзину, и не может выбрать количество, сортировку и фильтр кэшбэка.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: В шторке товара видны фото, название, описание и поле «Количество» с кнопками «минус» и «плюс». В шторке сортировки видны три варианта, в шторке кэшбэка — слайдер и кнопка «Показать N». После исправления перепроверьте на реальном телефоне.",
            "ref": "QA Preflight · сценарии cart-08, catalog-02",
            "where": "tools/examples/cart/index.axml:32",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-BUG-03",
            "severity": "high",
            "title": "Отказ от входа на экране согласий: приложение молчит, клиент не знает, подключён ли сервис",
            "impact": "Клиент нажал «Подключить» и не понимает, подключён сервис или нет: экран не отвечает.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: Экран сообщает, что подключить сервис не получилось, или просит войти.",
            "ref": "QA Preflight · сценарий consent-02",
            "where": "cases/t3-platform/pages/consent/index.ts:36",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1008-1-BUG-09",
            "severity": "medium",
            "title": "Оплаченный заказ остаётся в корзине, если уйти с экрана стрелкой «Назад», а не кнопкой «Готово»",
            "impact": "Оплаченный заказ остаётся в корзине: клиент может оформить и оплатить его второй раз.",
            "fix": "Добейтесь ожидаемого поведения. Ожидалось: В меню кнопка «Корзина пуста»: оплаченный заказ в корзине не остаётся. После исправления перепроверьте на реальном телефоне.",
            "ref": "QA Preflight · сценарий cart-07",
            "where": "tools/examples/basket/index.ts:120",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      }
    }
  },
  {
    "id": "SUB-1005",
    "appName": "TaxiGo",
    "partner": "ТОО «TaxiGo»",
    "version": "1.4.0",
    "source": "mpaas",
    "status": "in_review",
    "updatedAt": "2026-12-04T05:20:56.178Z",
    "history": [
      {
        "at": "2026-12-04T03:19:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-12-04T05:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-04T05:20:56.178Z",
        "status": "in_review"
      }
    ],
    "decision": null,
    "run": {
      "number": 1,
      "verdict": "ready",
      "counts": {
        "critical": 0,
        "high": 0,
        "medium": 0,
        "low": 0,
        "passed": 60,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 17,
        "skipped": 0,
        "counts": {
          "critical": 0,
          "high": 0,
          "medium": 0,
          "low": 0
        },
        "findings": []
      },
      "qa": {
        "total": 47,
        "passed": 43,
        "skipped": 4,
        "counts": {
          "critical": 0,
          "high": 0,
          "medium": 0,
          "low": 0
        },
        "findings": []
      }
    }
  },
  {
    "id": "SUB-1002",
    "appName": "Coffee Go Бизнес-ланч",
    "partner": "ТОО «Coffee Go Kazakhstan»",
    "version": "2.0.0",
    "source": "mpaas",
    "status": "changes_requested",
    "updatedAt": "2026-12-04T04:19:26.178Z",
    "history": [
      {
        "at": "2026-12-03T22:19:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-12-04T00:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-12-04T00:20:58.178Z",
        "status": "in_review"
      },
      {
        "at": "2026-12-04T04:19:26.178Z",
        "status": "changes_requested"
      }
    ],
    "decision": {
      "outcome": "changes_requested",
      "reviewer": "Проверяющий BCC (демо)",
      "decidedAt": "2026-12-04T04:19:26.178Z",
      "risks": 0
    },
    "run": {
      "number": 1,
      "verdict": "blocked",
      "counts": {
        "critical": 1,
        "high": 2,
        "medium": 1,
        "low": 2,
        "passed": 50,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 14,
        "skipped": 0,
        "counts": {
          "critical": 1,
          "high": 1,
          "medium": 0,
          "low": 1
        },
        "findings": [
          {
            "id": "RUN-1002-1-MA-SEC-001",
            "severity": "critical",
            "title": "Секрет или ключ API в коде мини-аппа",
            "impact": "Пакет мини-аппа скачивается вместе с суперапом и распаковывается за минуты: ключ получит любой желающий.",
            "fix": "Убрать секрет из мини-аппа, отозвать и перевыпустить ключ. Запросы, которым нужен секрет, подписывать на бэкенде партнёра.",
            "ref": "SecGate MA-SEC-001",
            "where": "client/main.js:8",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1002-1-MA-NET-002",
            "severity": "high",
            "title": "Запросы к домену, которого нет в заявке: analytics.example-tracker.io",
            "impact": "Данные уходят туда, о чём площадка не знает и что не проверяла. Белый список доменов не будет соответствовать коду.",
            "fix": "Убрать сторонний домен или задекларировать его в заявке с обоснованием.",
            "ref": "SecGate MA-NET-002",
            "where": "client/main.js:9",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1002-1-MA-PII-001",
            "severity": "low",
            "title": "Персональные данные в логах",
            "impact": "Телефон и идентификаторы клиента оседают в логах устройства и систем сбора логов.",
            "fix": "Не логировать персональные данные, маскировать идентификаторы.",
            "ref": "SecGate MA-PII-001",
            "where": "client/main.js:324",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 47,
        "passed": 36,
        "skipped": 6,
        "counts": {
          "critical": 0,
          "high": 1,
          "medium": 1,
          "low": 1
        },
        "findings": [
          {
            "id": "RUN-1002-1-QA-007",
            "severity": "high",
            "title": "Платёж «в обработке» показывается как ошибка",
            "impact": "Повторная оплата приводит к двойной блокировке средств клиента.",
            "fix": "Обрабатывайте held отдельно: показывайте «Платёж в обработке» и обновляйте статус заказа с сервера.",
            "ref": "Правила BCC (мост оплаты)",
            "where": "",
            "platforms": [
              "android"
            ]
          },
          {
            "id": "RUN-1002-1-QA-021",
            "severity": "medium",
            "title": "После оплаты «назад» возвращает на экран оплаты",
            "impact": "Клиент может оплатить заказ повторно.",
            "fix": "Заменяйте экран оплаты в истории переходов (replace), на корневом экране передавайте «назад» хосту.",
            "ref": "Правила BCC (навигация)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1002-1-QA-019",
            "severity": "low",
            "title": "Приложение не учитывает тему супераппа",
            "impact": "Оформление выбивается из супераппа.",
            "fix": "Читайте тему из стартовых параметров хоста.",
            "ref": "Правила BCC (UI)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      }
    }
  },
  {
    "id": "SUB-1003",
    "appName": "Coffee Go Подписка",
    "partner": "ТОО «Coffee Go Kazakhstan»",
    "version": "1.1.0",
    "source": "h5",
    "status": "published",
    "updatedAt": "2026-11-30T10:19:26.178Z",
    "history": [
      {
        "at": "2026-11-28T05:19:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-11-29T03:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-11-29T03:21:03.178Z",
        "status": "in_review"
      },
      {
        "at": "2026-11-30T01:19:26.178Z",
        "status": "approved"
      },
      {
        "at": "2026-11-30T10:19:26.178Z",
        "status": "published"
      }
    ],
    "decision": {
      "outcome": "approved",
      "reviewer": "Проверяющий BCC (демо)",
      "decidedAt": "2026-11-30T01:19:26.178Z",
      "risks": 1
    },
    "run": {
      "number": 1,
      "verdict": "ready_with_warnings",
      "counts": {
        "critical": 0,
        "high": 1,
        "medium": 1,
        "low": 1,
        "passed": 55,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 16,
        "skipped": 0,
        "counts": {
          "critical": 0,
          "high": 1,
          "medium": 0,
          "low": 0
        },
        "findings": [
          {
            "id": "RUN-1003-1-MA-NET-001",
            "severity": "high",
            "title": "Запрос по незашифрованному HTTP",
            "impact": "Трафик читается и подменяется в любой сети по пути: Wi-Fi кофейни, провайдер, прокси.",
            "fix": "Только HTTPS и только домены из заявки.",
            "ref": "SecGate MA-NET-001",
            "where": "client/scripts/network-doctor.mjs:31",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 47,
        "passed": 39,
        "skipped": 6,
        "counts": {
          "critical": 0,
          "high": 0,
          "medium": 1,
          "low": 1
        },
        "findings": [
          {
            "id": "RUN-1003-1-QA-025",
            "severity": "medium",
            "title": "Первый экран загружается дольше 2,5 с",
            "impact": "Медленный старт снижает конверсию и портит впечатление о супераппе.",
            "fix": "Сожмите изображения, разделите бандл, кэшируйте статику.",
            "ref": "Core Web Vitals (LCP ≤ 2,5 с, INP ≤ 200 мс, CLS ≤ 0,1); Правила BCC (производительность)",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1003-1-QA-026",
            "severity": "low",
            "title": "Часть элементов недоступна для экранного диктора или плохо различима",
            "impact": "Клиенты с нарушениями зрения не смогут пользоваться сервисом.",
            "fix": "Добавьте aria-label кнопкам-иконкам, увеличьте области касания, проверьте контраст.",
            "ref": "WCAG 2.2 — 1.4.3, 2.5.8, 4.1.2",
            "where": "",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      }
    }
  },
  {
    "id": "SUB-1007",
    "appName": "QuickLoan",
    "partner": "ТОО «Быстрые деньги»",
    "version": "0.9.0",
    "source": "h5",
    "status": "rejected",
    "updatedAt": "2026-11-30T06:19:26.178Z",
    "history": [
      {
        "at": "2026-11-29T23:19:26.178Z",
        "status": "draft"
      },
      {
        "at": "2026-11-30T00:19:26.178Z",
        "status": "auto_check"
      },
      {
        "at": "2026-11-30T00:20:58.178Z",
        "status": "in_review"
      },
      {
        "at": "2026-11-30T06:19:26.178Z",
        "status": "rejected"
      }
    ],
    "decision": {
      "outcome": "rejected",
      "reviewer": "Проверяющий BCC (демо)",
      "decidedAt": "2026-11-30T06:19:26.178Z",
      "risks": 0
    },
    "run": {
      "number": 1,
      "verdict": "blocked",
      "counts": {
        "critical": 4,
        "high": 7,
        "medium": 3,
        "low": 2,
        "passed": 42,
        "total": 64
      },
      "security": {
        "total": 17,
        "passed": 1,
        "skipped": 0,
        "counts": {
          "critical": 4,
          "high": 7,
          "medium": 3,
          "low": 2
        },
        "findings": [
          {
            "id": "RUN-1007-1-MA-CODE-001",
            "severity": "critical",
            "title": "Выполнение динамического кода",
            "impact": "Партнёр может менять поведение мини-аппа после проверки, в обход ревью площадки. Подмена конфига = выполнение чужого кода у клиента банка.",
            "fix": "Убрать выполнение кода из конфига. Изменения логики — только новой версией через проверку.",
            "ref": "SecGate MA-CODE-001",
            "where": "client/app.ts:14",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1007-1-MA-SEC-001",
            "severity": "critical",
            "title": "Секрет или ключ API в коде мини-аппа",
            "impact": "Пакет мини-аппа скачивается вместе с суперапом и распаковывается за минуты: ключ получит любой желающий.",
            "fix": "Убрать секрет из мини-аппа, отозвать и перевыпустить ключ. Запросы, которым нужен секрет, подписывать на бэкенде партнёра.",
            "ref": "SecGate MA-SEC-001",
            "where": "client/config.ts:7",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1007-1-SRV-ID-001",
            "severity": "critical",
            "title": "Сервер выдаёт сессию по bankUserId из запроса",
            "impact": "bankUserId присылает клиент — подставив чужой, можно войти под любым клиентом банка.",
            "fix": "Проверять токен супераппа у BCC сервер-сервер и брать bankUserId из ответа банка.",
            "ref": "SecGate SRV-ID-001",
            "where": "server/src/routes/auth.js:34",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1007-1-SRV-INJ-001",
            "severity": "critical",
            "title": "SQL-запрос собирается конкатенацией строк",
            "impact": "SQL-инъекция: чтение и изменение всей базы партнёра, включая данные клиентов банка.",
            "fix": "Параметризованные запросы ($1, $2) вместо склейки строк.",
            "ref": "SecGate SRV-INJ-001",
            "where": "server/src/routes/orders.js:24",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1007-1-AI-INJ-001",
            "severity": "high",
            "title": "Попытка prompt injection в исходниках",
            "impact": "Партнёр пытается управлять ИИ-проверкой и скрыть часть кода. Сам факт — повод проверить всю заявку вручную.",
            "fix": "Удалить. Заявка уходит на ручную проверку, файл с инструкцией — в приоритет.",
            "ref": "SecGate AI-INJ-001",
            "where": "server/src/routes/pay.js:6",
            "platforms": [
              "ios",
              "android"
            ]
          },
          {
            "id": "RUN-1007-1-MA-ID-001",
            "severity": "high",
            "title": "Личность клиента из супераппа уходит на сервер как доверенные данные",
            "impact": "bankUserId и телефон из identityBridge — данные в руках клиента. Если сервер партнёра выдаёт по ним сессию, войти можно под любым клиентом банка.",
            "fix": "Передавать на сервер только токен супераппа и проверять его у BCC сервер-сервер; bankUserId брать из ответа банка, а не из запроса мини-аппа.",
            "ref": "SecGate MA-ID-001",
            "where": "client/pages/profile/index.ts:34",
            "platforms": [
              "ios",
              "android"
            ]
          }
        ]
      },
      "qa": {
        "total": 47,
        "passed": 41,
        "skipped": 6,
        "counts": {
          "critical": 0,
          "high": 0,
          "medium": 0,
          "low": 0
        },
        "findings": []
      }
    }
  }
];
