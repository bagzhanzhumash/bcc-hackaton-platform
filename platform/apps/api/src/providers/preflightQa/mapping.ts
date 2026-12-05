/**
 * Маппинг прогона QA-сервиса Диаса (report.json + extra.json + media) → контракт packages/shared.
 * Разбор формата — комментарий в issue #13.
 *
 *  results[] (сценарий × профиль)  → CheckResult { id: `${id}-${profile}`, service 'qa', category по префиксу id,
 *                                     status pass→passed / fail→failed, platform, durationMs = runs[-1].seconds }
 *  bugs[]                           → Finding { description = actual, impact = extra.impact, reproSteps = steps,
 *                                     platforms = profiles, codeLocation из cause, recommendation из expected,
 *                                     guidelineRef «QA Preflight · сценарий <id>», internalNote = host-конфиг,
 *                                     evidence = скриншоты шагов + видео из artifact/site/media по каждому профилю }
 *  observations[]                   → Finding severity 'low' «Наблюдение QA»
 *  notCovered[]                     → строки timeline уровня warn «Не покрыто QA: …»
 *
 * Серьёзность: баг с темой «Деньги» (extra.json) и severity high → critical (прямой вред клиенту/банку:
 * двойное списание, неверная сумма); остальные — как у Диаса. См. apps/api/README.md.
 */
import type { CheckResult, CheckStatus, CodeLocation, Evidence, Finding, Platform, Severity } from '@preflight/shared';
import { PLATFORM_LABEL } from '../../lib/util.js';
import type { QaBug, QaRunData } from './source.js';

/** Человекочитаемые категории по префиксу id сценария. */
export const QA_CATEGORY: Record<string, string> = {
  nav: 'Навигация и «Назад»',
  pay: 'Мосты: оплата',
  payconfirm: 'Подтверждение оплаты',
  bill: 'Счёт в ресторане',
  cart: 'Корзина и заказ',
  catalog: 'Каталог партнёров',
  ai: 'AI-помощник',
  bridges: 'Мосты платформы',
  consent: 'Согласия и вход',
  auth: 'Вход',
  tools: 'Инструменты платформы',
  states: 'Состояния экранов',
  form: 'Формы и ввод',
  nearby: 'Геопозиция: рядом',
  booking: 'Бронирование',
  loan: 'Кредитный калькулятор',
  theme: 'Темы оформления',
};

export function categoryOf(scenarioId: string): string {
  const prefix = scenarioId.split('-')[0] ?? scenarioId;
  return QA_CATEGORY[prefix] ?? `Сценарии «${prefix}»`;
}

const PLATFORMS: Platform[] = ['ios', 'android'];
const asPlatform = (p: string): Platform | undefined => (PLATFORMS.includes(p as Platform) ? (p as Platform) : undefined);
const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

/** Серьёзность находки по багу QA (решение по «Деньгам» — см. шапку файла). */
export function mapSeverity(bug: QaBug, theme?: string): Severity {
  const s = String(bug.severity).toLowerCase() as Severity;
  const base: Severity = SEVERITIES.includes(s) ? s : 'medium';
  if (base === 'high' && theme?.trim().toLowerCase() === 'деньги') return 'critical';
  return base;
}

const FILE_RE = /([A-Za-z0-9_.\-]+(?:\/[A-Za-z0-9_.\-]+)+\.(?:ts|tsx|js|mjs|cjs|jsx|axml|acss|sjs|json|less|css|html|vue))/;
const LINE_RE = /строк[аи]?\s+(\d+)/i;

/** Место в коде из cause: первый файл и первая строка после него (snippet — текст cause). */
export function parseCodeLocation(cause?: string): CodeLocation | undefined {
  if (!cause) return undefined;
  const m = FILE_RE.exec(cause);
  if (!m) return undefined;
  const after = cause.slice(m.index + m[1].length);
  const line = Number(LINE_RE.exec(after)?.[1] ?? LINE_RE.exec(cause)?.[1] ?? 1);
  return { file: m[1], line: Number.isFinite(line) && line > 0 ? line : 1, snippet: cause.trim() };
}

export const mediaUrl = (runId: string, file: string) => `/api/qa-media/${encodeURIComponent(runId)}/${encodeURIComponent(file)}`;

/** Порядок кадров: 1, 2, 3 …, затем final. */
function frameOrder(name: string): number {
  const m = /-(\d+|final)\.(?:png|jpe?g)$/i.exec(name);
  if (!m) return 999;
  return m[1].toLowerCase() === 'final' ? 900 : Number(m[1]);
}

/** Доказательства бага: скриншоты шагов и видео для каждого сценария × профиля из media. */
function bugEvidence(bug: QaBug, run: QaRunData): Evidence[] {
  const look = run.extra[bug.id]?.look ?? [];
  const out: Evidence[] = [];
  for (const profile of bug.profiles) {
    const platform = asPlatform(profile);
    const label = platform ? PLATFORM_LABEL[platform] : profile;
    for (const scenario of bug.scenarios) {
      const prefix = `${scenario}-${profile}`;
      const frames = run.media
        .filter((f) => f.startsWith(`${prefix}-`) && /\.(png|jpe?g)$/i.test(f) && /^-(\d+|final)\./i.test(f.slice(prefix.length)))
        .sort((a, b) => frameOrder(a) - frameOrder(b));
      frames.forEach((file, i) => {
        const n = frameOrder(file);
        const step = n === 900 ? 'итоговый экран' : `шаг ${n}`;
        // Подписи «что видно» из extra.json: у бага с одним сценарием — по шагам, с несколькими — «<сценарий>: …» к последнему кадру.
        const raw = bug.scenarios.length === 1 ? look[i] : i === frames.length - 1 ? look.find((l) => l.startsWith(`${scenario}:`)) : undefined;
        const hint = raw?.replace(/^Шаг \d+:\s*/i, '').replace(`${scenario}:`, '').trim();
        out.push({
          kind: 'screenshot',
          url: mediaUrl(run.runId, file),
          caption: `Сценарий ${scenario} · ${label}, ${step}${hint ? `. ${hint.charAt(0).toUpperCase()}${hint.slice(1)}` : ''}`,
          platform,
          deviceFramed: true,
        });
      });
      const video = run.media.find((f) => f === `${prefix}.webm`);
      if (video) {
        const sec = bug.evidence?.find((e) => e.scenario === scenario && e.profile === profile)?.videoSecond;
        out.push({
          kind: 'video',
          url: mediaUrl(run.runId, video),
          caption: `Видео прохождения сценария ${scenario} · ${label}${sec ? ` — баг виден примерно на ${sec}-й секунде` : ''}`,
          platform,
          deviceFramed: true,
        });
      }
    }
  }
  return out;
}

function hostNote(bug: QaBug, run: QaRunData, severity: Severity, theme?: string): string {
  const raised = severity === 'critical' && String(bug.severity).toLowerCase() === 'high';
  const parts = [
    `Конфигурация фальшивого хоста: ${bug.host?.trim() || 'не указана'}.`,
    `Прогон QA ${run.runId} (${run.report.target}), баг ${bug.id}${theme ? `, тема «${theme}»` : ''}.`,
    `Серьёзность у QA: ${bug.severity}${raised ? ' → повышена до критичной: тема «Деньги» (прямой вред клиенту/банку)' : ''}.`,
  ];
  if (run.extra[bug.id]?.device) parts.push('QA рекомендует перепроверить на реальном телефоне (зависит от отрисовки/клавиатуры устройства).');
  return parts.join(' ');
}

export interface ImportStep {
  /** Итоговый результат проверки (status — passed/failed/skipped). */
  check: CheckResult;
  /** Реальная длительность в QA-сервисе (мс) — вес при проигрывании. */
  weightMs: number;
  activity: string;
}

/** Готовый к проигрыванию импорт прогона. */
export interface QaImport {
  qaRunId: string;
  target: string;
  steps: ImportStep[];
  /** Находки по багам (раскрываются, когда завершается первая проваленная проверка). */
  findings: Map<string, Finding>;
  /** Наблюдения QA (severity low) — раскрываются в конце прогона. */
  observations: Finding[];
  notCovered: string[];
  /** Вывод Диаса (markdown убран). */
  verdictText?: string;
  realTotalMs: number;
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const firstSentence = (s: string) => (/^(.+?[.!?])(\s|$)/.exec(s)?.[1] ?? s).trim();
const stripMd = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/[*_`]/g, '').trim();

function checkStatus(verdict: string): CheckStatus {
  const v = verdict.toLowerCase();
  if (v === 'pass' || v === 'passed') return 'passed';
  if (v === 'fail' || v === 'failed') return 'failed';
  return 'skipped';
}

/**
 * Построить импорт. findingPrefix — префикс id находок (id прогона Preflight), чтобы находки разных прогонов
 * не совпадали: «RUN-1008-1-BUG-01».
 */
export function buildQaImport(run: QaRunData, findingPrefix: string): QaImport {
  const { report } = run;
  const findings = new Map<string, Finding>();
  const bugFindingId = new Map<string, string>();

  for (const bug of report.bugs) {
    const extra = run.extra[bug.id];
    const severity = mapSeverity(bug, extra?.theme);
    const platforms = bug.profiles.map(asPlatform).filter((p): p is Platform => !!p);
    const firstScenario = bug.scenarios[0] ?? 'qa';
    const firstProfile = bug.profiles[0] ?? 'ios';
    const id = `${findingPrefix}-${bug.id}`;
    const recommendation = [
      `Добейтесь ожидаемого поведения. Ожидалось: ${bug.expected.trim()}`,
      extra?.device ? 'После исправления перепроверьте на реальном телефоне.' : '',
    ].filter(Boolean).join(' ');
    findings.set(id, {
      id,
      checkId: `${firstScenario}-${firstProfile}`,
      service: 'qa',
      severity,
      title: bug.title,
      description: bug.actual.trim(),
      impact: extra?.impact?.trim() || `Сценарий партнёра не проходит: ${bug.scenarios.join(', ')}.`,
      platforms: platforms.length ? platforms : PLATFORMS,
      evidence: bugEvidence(bug, run),
      reproSteps: [...bug.steps],
      codeLocation: parseCodeLocation(bug.cause),
      recommendation,
      guidelineRef: `QA Preflight · ${bug.scenarios.length > 1 ? 'сценарии' : 'сценарий'} ${bug.scenarios.join(', ')}`,
      internalNote: hostNote(bug, run, severity, extra?.theme),
    });
    for (const scenario of bug.scenarios) {
      for (const profile of bug.profiles) {
        const key = `${scenario}-${profile}`;
        if (!bugFindingId.has(key)) bugFindingId.set(key, id);
      }
    }
  }

  const steps: ImportStep[] = report.results.map((r) => {
    const resultId = `${r.id}-${r.profile}`;
    const status = checkStatus(r.verdict);
    const platform = asPlatform(r.profile);
    const seconds = r.runs?.at(-1)?.seconds;
    const durationMs = typeof seconds === 'number' && seconds > 0 ? seconds * 1000 : undefined;
    const findingId = status === 'failed' ? bugFindingId.get(resultId) : undefined;
    return {
      check: {
        id: resultId,
        service: 'qa',
        category: categoryOf(r.id),
        title: r.title,
        status,
        durationMs,
        platform,
        ...(findingId ? { findingId } : {}),
      },
      weightMs: durationMs ?? 15_000,
      activity: `Сценарий ${r.id} · ${platform ? PLATFORM_LABEL[platform] : r.profile}: ${truncate(r.title, 60)}`,
    };
  });

  const knownScenarios = new Set(report.results.map((r) => r.id));
  const observations: Finding[] = (report.observations ?? []).map((text, i) => {
    const mentioned = [...text.matchAll(/\b([a-z]+-\d{2})\b/g)].map((m) => m[1]).find((id) => knownScenarios.has(id));
    const firstProfile = report.results.find((r) => r.id === mentioned)?.profile ?? 'ios';
    const id = `${findingPrefix}-OBS-${String(i + 1).padStart(2, '0')}`;
    return {
      id,
      checkId: mentioned ? `${mentioned}-${firstProfile}` : 'qa-observation',
      service: 'qa',
      severity: 'low',
      title: `Наблюдение QA: ${truncate(firstSentence(text), 110)}`,
      description: text.trim(),
      impact: 'На сценарии не влияет, но заметно клиенту или мешает поддержке. Не блокирует публикацию.',
      platforms: PLATFORMS,
      evidence: [],
      reproSteps: [],
      codeLocation: parseCodeLocation(text),
      recommendation: 'Учесть в следующей версии.',
      guidelineRef: mentioned ? `QA Preflight · наблюдение, сценарий ${mentioned}` : 'QA Preflight · наблюдение',
      internalNote: `Наблюдение QA-сервиса, прогон ${run.runId}: не баг, в вердикт QA не входит.`,
    };
  });

  return {
    qaRunId: run.runId,
    target: report.target,
    steps,
    findings,
    observations,
    notCovered: report.notCovered ?? [],
    verdictText: report.verdict ? stripMd(report.verdict) : undefined,
    realTotalMs: steps.reduce((s, x) => s + x.weightMs, 0),
  };
}
