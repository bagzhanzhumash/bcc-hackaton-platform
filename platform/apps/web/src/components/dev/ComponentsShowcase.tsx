import { useMemo, useState } from 'react';
import { Alert, Button, Tabs } from 'bcc-design';
import { SEVERITY_ORDER, type SubmissionStatus } from '@preflight/shared';
import {
  EmptyState,
  EvidenceViewer,
  FindingCard,
  FindingsBySeverity,
  PageHeader,
  RunLiveView,
  ServiceProgressCard,
  SeverityTag,
  StatusTag,
  VerdictBanner,
  formatDate,
} from '..';
import { createRunSimulator, demoFindings, demoPartnerFindings, demoRun, demoRunAt } from '../../fixtures/demoRun';

const STATUSES: SubmissionStatus[] = ['draft', 'auto_check', 'in_review', 'changes_requested', 'approved', 'rejected', 'published'];

/** Временная витрина общих компонентов на фикстурах. Маршрут: /dev/components. */
export default function ComponentsShowcase() {
  const [tab, setTab] = useState<string>('reviewer');
  const [liveKey, setLiveKey] = useState(0);
  const [liveDone, setLiveDone] = useState<string | null>(null);
  const simulator = useMemo(() => createRunSimulator(14_000), [liveKey]);
  const midRun = useMemo(() => demoRunAt(0.45), []);

  return (
    <div>
      <PageHeader
        breadcrumbs={[{ title: 'Разработка', link: '/dev/components' }, { title: 'Витрина компонентов' }]}
        title="Витрина общих компонентов"
        subtitle="Демо-данные Coffee Go 1.0.3 из fixtures/demoRun.ts. Страница для разработки, в навигации её нет."
        titleAddon={<StatusTag status="in_review" size="md" />}
        actions={<Button size="m" view="accentSecondary" onClick={() => setLiveKey((k) => k + 1)}>Перезапустить живой прогон</Button>}
      />

      <section className="pf-dev-section">
        <h2>StatusTag и SeverityTag</h2>
        <p>Статусы заявки и серьёзность находок. Критичная — ярко-красная заливка.</p>
        <div className="pf-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="pf-dev-tags">{STATUSES.map((s) => <StatusTag key={s} status={s} />)}</div>
          <div className="pf-dev-tags">{SEVERITY_ORDER.map((s) => <SeverityTag key={s} severity={s} />)}</div>
          <div className="pf-dev-tags">{SEVERITY_ORDER.map((s, i) => <SeverityTag key={s} severity={s} size="md" count={3 - i} />)}</div>
          <div className="pf-muted" style={{ fontSize: 13 }}>formatDate: {formatDate(demoRun.startedAt)} · {formatDate(demoRun.startedAt, { time: false })}</div>
        </div>
      </section>

      <section className="pf-dev-section">
        <h2>VerdictBanner</h2>
        <p>Вердикт платформы и счётчики. Варианты: blocked, ready_with_warnings, ready, идёт проверка, compact.</p>
        <div className="pf-stack">
          <VerdictBanner verdict="blocked" counts={demoRun.counts} eyebrow="Прогон №3 · версия 1.0.3" actions={<Button size="m" view="accentPrimary">Открыть отчёт</Button>} />
          <VerdictBanner verdict="ready_with_warnings" counts={{ critical: 0, high: 1, medium: 2, low: 1, passed: 26, total: 30 }} />
          <VerdictBanner verdict="ready" counts={{ critical: 0, high: 0, medium: 0, low: 0, passed: 30, total: 30 }} />
          <div className="pf-dev-grid">
            <VerdictBanner compact eyebrow="Прогон №4" />
            <VerdictBanner compact verdict="blocked" eyebrow="Прогон №3 · версия 1.0.3" />
          </div>
        </div>
      </section>

      <section className="pf-dev-section">
        <h2>ServiceProgressCard</h2>
        <p>Прогресс сервиса: идёт проверка, в очереди, завершено.</p>
        <div className="pf-dev-grid">
          {midRun.progress.map((p) => <ServiceProgressCard key={p.service} progress={p} />)}
          <ServiceProgressCard progress={{ service: 'qa', state: 'queued', total: 17, completed: 0, passed: 0, failed: 0 }} />
          <ServiceProgressCard progress={demoRun.progress[0]} />
        </div>
      </section>

      <section className="pf-dev-section">
        <h2>RunLiveView</h2>
        <p>Живой экран прогона (симулятор вместо api.getRun, 14 с). Клик по проваленной проверке прокручивает к находке ниже.</p>
        {liveDone && <Alert autoCloseDelay={null} variant="success" title="onDone вызван" fullWidth styles={{ marginBottom: 16 }}>{liveDone}</Alert>}
        <RunLiveView
          key={liveKey}
          runId="RUN-DEMO-3"
          fetchRun={simulator}
          onDone={(r) => setLiveDone(`Прогон №${r.number} завершён, вердикт: ${r.verdict}`)}
          onCheckClick={(c) => document.getElementById(`finding-${c.findingId}`)?.scrollIntoView({ behavior: 'smooth' })}
          verdictActions={<Button size="m" view="accentPrimary">Открыть отчёт</Button>}
        />
      </section>

      <section className="pf-dev-section">
        <h2>FindingCard</h2>
        <p>Критичная находка глазами проверяющего (видна внутренняя заметка) и средняя глазами партнёра, сворачиваемая.</p>
        <div className="pf-stack">
          <FindingCard
            finding={demoFindings[0]}
            audience="reviewer"
            actions={<Button size="s" view="accentSecondary">Скопировать ссылку</Button>}
          />
          <FindingCard finding={demoPartnerFindings[6]} audience="partner" collapsible defaultExpanded={false} />
        </div>
      </section>

      <section className="pf-dev-section">
        <h2>EvidenceViewer</h2>
        <p>Скриншоты в рамке телефона (клик — полноэкранный просмотр), видео, журналы. Пока файлов нет — заглушка «Доказательство генерируется».</p>
        <div className="pf-panel" style={{ padding: 20 }}>
          <EvidenceViewer evidence={[...demoFindings[0].evidence, ...demoFindings[5].evidence, ...demoFindings[1].evidence.slice(1)]} />
        </div>
      </section>

      <section className="pf-dev-section">
        <h2>FindingsBySeverity</h2>
        <p>Группировка по серьёзности: критичные и высокие раскрыты, средние и низкие свёрнуты.</p>
        <div style={{ marginBottom: 16 }}>
          <Tabs
            tabs={[{ id: 'reviewer', title: 'Проверяющий', counter: demoFindings.length }, { id: 'partner', title: 'Партнёр' }]}
            selectedId={tab}
            onChange={(id: string | number) => setTab(String(id))}
          />
        </div>
        {tab === 'reviewer' ? (
          <FindingsBySeverity
            findings={demoFindings}
            audience="reviewer"
            renderActions={(f) => (f.severity === 'high' ? <Button size="s" view="accentSecondary">Принять риск</Button> : null)}
          />
        ) : (
          <FindingsBySeverity findings={demoPartnerFindings} audience="partner" />
        )}
      </section>

      <section className="pf-dev-section">
        <h2>EmptyState</h2>
        <div className="pf-dev-grid">
          <div className="pf-panel"><EmptyState title="Заявок пока нет" description="Подайте первое мини-приложение на проверку." actionLabel="Новая заявка" onAction={() => {}} /></div>
          <div className="pf-panel"><EmptyState type="nothing-found" title="Ничего не найдено" description="Измените фильтры очереди." /></div>
        </div>
      </section>
    </div>
  );
}
