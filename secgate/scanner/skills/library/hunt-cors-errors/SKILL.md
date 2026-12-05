---
name: hunt-cors-errors
title: CORS и утечки в ошибках
description: Сервер отражает любой Origin с credentials; ответы с ошибкой отдают стек, SQL и пути.
classes: cors, error-leak
agents: worker, planner, root
tags: конфигурация
---

# CORS и ошибки

**CORS.** Запрос с `Origin: https://evil.example` к API с токеном. Уязвимо, если в ответе `Access-Control-Allow-Origin: https://evil.example` **и** `Access-Control-Allow-Credentials: true`. Проверки: `in: headers`, `contains` на оба заголовка.

**Утечка в ошибке.** Сломай вход синхронно: невалидный JSON в теле (`{"a":`), неверный тип поля. Проверка: в теле ответа есть `at ` + путь к файлу, `node_modules`, текст SQL или `stack`.

Важно: в Express 4 ошибка в async-обработчике может уронить процесс — это уже класс `crash`, его проверяют отдельно и последним.
