/**
 * Мок-провайдеры ИБ и QA. Мок ИБ остался только для SECURITY_PROVIDER=mock (по умолчанию — SecGate).
 * «Живут» по времени: прогон длится PREFLIGHT_RUN_SECONDS (по умолчанию 75).
 * Состояние вычисляется из детерминированного плана (plan.ts) по прошедшему времени.
 */
import type { Submission } from '@preflight/shared';
import type { ProviderRunHandle, ProviderStartContext, ProviderStatus, QaTestProvider, SecurityScanProvider } from '../types.js';
import { buildQaPlan, buildQaPlanWith, buildSecurityPlan, simulate, type ServicePlan } from './plan.js';
import type { FindingProfile } from './profiles.js';

export function runDurationMs(): number {
  const s = Number(process.env.PREFLIGHT_RUN_SECONDS);
  return (Number.isFinite(s) && s > 0 ? s : 75) * 1000;
}

abstract class MockProvider {
  private runs = new Map<string, { plan: ServicePlan; startedAtMs: number }>();
  readonly name = 'mock';
  protected abstract build(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number): ServicePlan;
  protected abstract prefix: string;

  async start(submission: Submission, version: string, ctx: ProviderStartContext): Promise<ProviderRunHandle> {
    const plan = this.build(submission, version, ctx, runDurationMs());
    const externalId = `${this.prefix}-${ctx.runId}-${ctx.startedAt.getTime()}`;
    this.runs.set(externalId, { plan, startedAtMs: ctx.startedAt.getTime() });
    return { externalId };
  }

  async getStatus(handle: ProviderRunHandle): Promise<ProviderStatus> {
    const r = this.runs.get(handle.externalId);
    if (!r) throw new Error(`Мок-прогон ${handle.externalId} не найден (сервер перезапускался?)`);
    return simulate(r.plan, Date.now() - r.startedAtMs, r.startedAtMs);
  }
}

export class MockSecurityProvider extends MockProvider implements SecurityScanProvider {
  readonly service = 'security' as const;
  protected prefix = 'mock-sec';
  protected build(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number) {
    return buildSecurityPlan(sub, version, ctx, runMs);
  }
}

export class MockQaProvider extends MockProvider implements QaTestProvider {
  readonly service = 'qa' as const;
  protected prefix = 'mock-qa';
  protected build(sub: Submission, version: string, ctx: ProviderStartContext, runMs: number) {
    return buildQaPlan(sub, version, ctx, runMs);
  }
}

/** Для сида: мгновенно получить завершённый прогон мок-QA (с историческими датами). ИБ в сиде — SecGate. */
export function simulateQaCompleted(sub: Submission, version: string, ctx: ProviderStartContext, profile: FindingProfile, runMs = 75_000) {
  const qa = buildQaPlanWith(sub, version, ctx, runMs, profile);
  return { qa: simulate(qa, Infinity, ctx.startedAt.getTime()), totalMs: qa.totalMs };
}
