// Расширение pi: модель (gemma через AI-шлюз банка) сама ведёт мини-приложение в симуляторе BCCGalaxy.
// Инструменты sim_* — единственный доступ модели к машине: встроенные bash/read/edit выключаются флагом
// --no-builtin-tools (см. harness/gemma-run.mjs). IDE запускается при первом вызове и закрывается в конце сессии.
//
// Переменные окружения: LLM_URL, LLM_MODEL, LLM_VIRTUAL_KEY (из .env); PF_PROFILE ios|android; PF_OUT — папка улик.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { homedir } from "node:os";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as h from "./ide.mjs";

const PROFILE = process.env.PF_PROFILE || "ios";
const OUT = process.env.PF_OUT || join(process.cwd(), "runs", "gemma-adhoc");
const PROJECT = process.env.PROJECT || `${homedir()}/Downloads/bcc-hackathon-starter`;
// Страницы приложения берём из его app.json: модель не откроет то, чего в приложении нет.
const PAGES: string[] = JSON.parse(readFileSync(join(PROJECT, "app.json"), "utf8")).pages;

type Sim = { app: any; sim: any; console: unknown[]; started: number };
let session: Promise<Sim> | undefined;
let step = 0;
let host: Record<string, string> = { platform: PROFILE };

function ensure(): Promise<Sim> {
  session ??= (async () => {
    mkdirSync(join(OUT, "steps"), { recursive: true });
    const { app, sim } = await h.launchSim(PROJECT, { video: join(OUT, "video"), profile: PROFILE });
    const console = h.watchConsole(sim);
    await h.cleanStart(app, sim);
    await h.installFakeHost(app, sim, host);
    return { app, sim, console, started: Date.now() };
  })();
  return session;
}

/** Фрейм страницы, которую сейчас видит клиент. */
async function top(s: Sim) {
  const route = await h.currentRoute(s.app, s.sim);
  return { route, frame: await h.waitPage(s.sim, route) };
}

/** Родное окно симулятора поверх приложения (запрос доступа к геопозиции и т. п.). */
const overlay = (s: Sim) => s.sim.frameLocator('iframe[data-lyra-id="service-plugin"]');

/** Что на экране: маршрут, видимый текст, поля ввода, текст родного окна. */
async function describe(s: Sim): Promise<string> {
  await s.sim.waitForTimeout(700);
  const { route, frame } = await top(s);
  const text = (await h.screenText(s.app, s.sim, route)).replace(/\n{2,}/g, "\n").trim();
  const inputs = await frame.locator("input, textarea").evaluateAll((els: HTMLInputElement[]) =>
    els.map((e, i) => `#${i} значение="${e.value}"${e.disabled ? " (выключено)" : ""}`)
  );
  const native = (await overlay(s).locator("body").innerText({ timeout: 1500 }).catch(() => "")).trim();
  return [
    `Экран: ${route}`,
    `Текст:\n${text.slice(0, 3000)}`,
    inputs.length ? `Поля ввода (по порядку сверху вниз): ${inputs.join("; ")}` : "Полей ввода нет",
    native ? `Системное окно поверх приложения: ${native.slice(0, 300)}` : ""
  ].filter(Boolean).join("\n");
}

async function record(s: Sim, tool: string, args: unknown, result: string) {
  const shot = join(OUT, "steps", `${String(++step).padStart(2, "0")}-${tool}.png`);
  await s.sim.screenshot({ path: shot }).catch(() => {});
  appendFileSync(join(OUT, "actions.jsonl"), JSON.stringify({ step, at: Math.round((Date.now() - s.started) / 1000), tool, args, result: result.slice(0, 1500), shot }) + "\n");
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required }) as any;
const str = (description: string, values?: string[]) => ({ type: "string", description, ...(values ? { enum: values } : {}) });

export default function (pi: ExtensionAPI) {
  if (process.env.LLM_URL && process.env.LLM_MODEL) {
    pi.registerProvider("bcc-gateway", {
      name: "BCC AI gateway",
      baseUrl: process.env.LLM_URL,
      apiKey: "$LLM_VIRTUAL_KEY",
      authHeader: true,
      api: "openai-completions",
      models: [{
        id: process.env.LLM_MODEL,
        name: `${process.env.LLM_MODEL} (BCC gateway)`,
        reasoning: false,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 4096,
        compat: { supportsDeveloperRole: false, supportsStore: false, supportsReasoningEffort: false, maxTokensField: "max_tokens" }
      }]
    } as any);
  }

  const tool = (name: string, description: string, parameters: any, run: (s: Sim, p: any) => Promise<string>) =>
    pi.registerTool({
      name,
      label: name,
      description,
      parameters,
      async execute(_id: string, params: any) {
        const s = await ensure();
        let result: string;
        try {
          result = await run(s, params || {});
        } catch (e) {
          result = `ОШИБКА: ${String((e as Error).message || e).split("\n")[0]}\n${await describe(s).catch(() => "")}`;
        }
        await record(s, name, params, result);
        return { content: [{ type: "text" as const, text: result }], details: {} };
      }
    } as any);

  tool("sim_screen", "Показать, что сейчас на экране мини-приложения: текст, поля ввода, системное окно.", obj({}), (s) => describe(s));

  tool(
    "sim_tap",
    "Нажать на элемент экрана по его видимому тексту. Вернёт экран после нажатия. Если таких элементов несколько — укажи nth (0 — первый сверху). times: 2 — быстрое двойное нажатие.",
    obj({ text: str("Видимый текст элемента, как на экране"), nth: { type: "integer", description: "Номер совпадения сверху, с нуля" }, times: { type: "integer", description: "Сколько раз нажать подряд, по умолчанию 1" } }, ["text"]),
    async (s, p) => {
      const { frame } = await top(s);
      const inNative = overlay(s).getByText(p.text, { exact: true });
      if (await inNative.first().isVisible().catch(() => false)) {
        await inNative.first().click();
        return describe(s);
      }
      let found = frame.getByText(p.text, { exact: true });
      if (!(await found.count())) found = frame.getByText(p.text);
      const count = await found.count();
      if (!count) return `На экране нет текста «${p.text}».\n${await describe(s)}`;
      const target = found.nth(p.nth ?? 0);
      const times = Math.min(Math.max(p.times ?? 1, 1), 3);
      if (times > 1) {
        // Двойное нажатие без ожидания между касаниями: так проверяется защита от повторной оплаты.
        await Promise.all(Array.from({ length: times }, () => target.click({ noWaitAfter: true, force: true }).catch(() => {})));
      } else {
        await target.click();
      }
      return `${count > 1 ? `Совпадений: ${count}, нажато №${p.nth ?? 0}. ` : ""}${await describe(s)}`;
    }
  );

  tool(
    "sim_type",
    "Ввести значение в поле ввода. field — номер поля из sim_screen (#0, #1, …). Прежнее значение стирается. Пустая строка очищает поле.",
    obj({ field: { type: "integer", description: "Номер поля ввода с нуля" }, value: str("Что ввести") }, ["field", "value"]),
    async (s, p) => {
      const { frame } = await top(s);
      const input = frame.locator("input, textarea").nth(p.field);
      await input.fill(String(p.value));
      await input.blur().catch(() => {});
      return describe(s);
    }
  );

  tool("sim_back", "Нажать стрелку «Назад» в шапке приложения.", obj({}), async (s) => {
    await h.tapBack(s.sim);
    return describe(s);
  });

  tool(
    "sim_open",
    `Открыть страницу приложения напрямую — для подготовки сценария. Страницы: ${PAGES.join(", ")}. К адресу можно добавить ?id=… (например tools/pages/tool/index?id=payment).`,
    obj({ page: str("Путь страницы из списка") }, ["page"]),
    async (s, p) => {
      const path = String(p.page).replace(/^\//, "");
      if (!PAGES.includes(path.split("?")[0])) return `Такой страницы нет в app.json: ${path}`;
      await h.openPage(s.app, s.sim, path);
      return describe(s);
    }
  );

  tool(
    "sim_host",
    "Задать, как суперапп ответит на вызовы приложения. Можно менять по ходу сценария. payment: held — оплата прошла, declined — банк отказал, cancelled — клиент закрыл шторку, timeout — нет ответа. auth: ok или refused — вход. share: sent, cancelled, unavailable. geo: granted, denied, unavailable.",
    obj({ payment: str("Исход оплаты", ["held", "declined", "cancelled", "timeout"]), auth: str("Исход входа", ["ok", "refused"]), share: str("Исход «Поделиться»", ["sent", "cancelled", "unavailable"]), geo: str("Геопозиция", ["granted", "denied", "unavailable"]) }),
    async (s, p) => {
      host = { ...host, ...p };
      await h.installFakeHost(s.app, s.sim, host);
      return `Суперапп ответит так: ${JSON.stringify(host)}`;
    }
  );

  tool("sim_host_log", "Показать, какие вызовы приложение отправило супераппу (вход, оплата, «Поделиться», геопозиция) и что получило в ответ.", obj({}), async (s) => {
    const log = await h.hostLog(s.app, s.sim);
    return log.length ? JSON.stringify(log.map((c: any) => ({ name: c.name, type: c.type, params: c.params, reply: c.reply }))) : "Вызовов супераппа не было";
  });

  tool("sim_wait", "Подождать и показать экран. Нужно, когда приложение ждёт ответа супераппа (таймаут оплаты — 120 секунд).", obj({ seconds: { type: "integer", description: "От 1 до 130" } }, ["seconds"]), async (s, p) => {
    await s.sim.waitForTimeout(Math.min(Math.max(p.seconds, 1), 130) * 1000);
    return describe(s);
  });

  tool("sim_restart", "Перезапустить мини-приложение, как будто клиент закрыл и открыл его снова. Сохранённые данные остаются.", obj({}), async (s) => {
    await h.reloadApp(s.app, s.sim);
    await h.installFakeHost(s.app, s.sim, host);
    return describe(s);
  });

  tool(
    "sim_verdict",
    "Записать итог сценария. Вызови один раз в конце. pass — все ожидаемые результаты видны на экране или в журнале супераппа; fail — хотя бы одного нет; blocked — сценарий не удалось выполнить из-за инструментов, а не приложения.",
    obj({ verdict: str("Итог", ["pass", "fail", "blocked"]), reason: str("Коротко: что именно увидел и чего не хватило"), observed: { type: "array", items: { type: "string" }, description: "Что было на экране по каждому ожидаемому результату" } }, ["verdict", "reason"]),
    async (s, p) => {
      writeFileSync(join(OUT, "verdict.json"), JSON.stringify({ ...p, profile: PROFILE, videoSeconds: Math.round((Date.now() - s.started) / 1000) }, null, 1));
      return "Итог записан. Больше ничего делать не нужно — ответь одним словом «готово».";
    }
  );

  pi.on("session_shutdown", async () => {
    if (!session) return;
    const s = await session.catch(() => undefined);
    session = undefined;
    if (!s) return;
    writeFileSync(join(OUT, "host-log.json"), JSON.stringify(await h.hostLog(s.app, s.sim).catch(() => []), null, 1));
    writeFileSync(join(OUT, "console.json"), JSON.stringify(s.console, null, 1));
    await h.resetStorage(s.app, s.sim).catch(() => {});
    await h.closeSim(s.app);
  });
}
