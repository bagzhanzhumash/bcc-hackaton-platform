import { useMemo, useState, type ReactNode } from 'react';
import { FileText, RotateCcw, Send, ShieldCheck } from 'lucide-react';
import { SEVERITY_ORDER, type SubmissionStatus } from '@preflight/shared';
import {
  Button,
  Callout,
  Checkbox,
  CodeBlock,
  CountsInline,
  DataList,
  EmptyState,
  EvidenceViewer,
  Field,
  FindingCard,
  FindingsBySeverity,
  Input,
  LiveRun,
  Modal,
  PageHeader,
  PageSkeleton,
  Panel,
  RadioCards,
  Segmented,
  Select,
  ServiceProgress,
  SeverityBadge,
  StatusBadge,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tag,
  Textarea,
  VerdictHero,
  formatDate,
  toast,
} from '../components';
import { createRunSimulator, demoFindings, demoPartnerFindings, demoRun, demoRunAt } from '../fixtures/demoRun';

const STATUSES: SubmissionStatus[] = ['draft', 'auto_check', 'in_review', 'changes_requested', 'approved', 'rejected', 'published'];

const SWATCHES: { name: string; token: string; hex: string; note: string }[] = [
  { name: 'Борт', token: 'board', hex: '#0E2238', note: 'Корпус табло, боковая панель, код' },
  { name: 'Туман', token: 'canvas', hex: '#ECF1F6', note: 'Фон рабочей области' },
  { name: 'Кобальт', token: 'cobalt', hex: '#1E4DD8', note: 'Действие, ссылки, фокус' },
  { name: 'Маяк', token: 'beacon', hex: '#F2B705', note: 'Знак и активный пункт меню' },
  { name: 'Критичная', token: 'critical', hex: '#C8102E', note: 'Warning — блокер' },
  { name: 'Высокая', token: 'high', hex: '#C8410C', note: 'Caution — принятие риска' },
  { name: 'Средняя', token: 'medium', hex: '#D69800', note: 'Advisory — следующая версия' },
  { name: 'Норма', token: 'ok', hex: '#12805C', note: 'Пройдено, одобрено' },
];

function Section({ id, title, children, note }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line pt-8">
      <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-2xl font-bold">{title}</h2>
        {note && <p className="text-base text-ink-3">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** Витрина общих компонентов v2 на фикстурах. Маршрут: /dev/components (в навигации нет). */
export default function ComponentsShowcase() {
  const [liveKey, setLiveKey] = useState(0);
  const [liveDone, setLiveDone] = useState<string | null>(null);
  const simulator = useMemo(() => createRunSimulator(14_000), [liveKey]);
  const midRun = useMemo(() => demoRunAt(0.45), []);
  const [modal, setModal] = useState(false);
  const [source, setSource] = useState<'h5' | 'mpaas'>('h5');
  const [agree, setAgree] = useState(false);
  const [filter, setFilter] = useState<'all' | 'mine'>('all');

  return (
    <div className="space-y-12">
      <PageHeader
        breadcrumbs={[{ title: 'Разработка', link: '/dev/components' }, { title: 'Витрина компонентов' }]}
        title="Витрина компонентов"
        subtitle="Общие компоненты v2 на демо-данных Coffee Go 1.0.3 (fixtures/demoRun.ts). Отсюда их берут портал партнёра и консоль проверяющего."
        titleAddon={<StatusBadge status="in_review" size="md" />}
        actions={<Button variant="secondary" iconLeft={<RotateCcw size={16} />} onClick={() => { setLiveDone(null); setLiveKey((k) => k + 1); }}>Перезапустить живой прогон</Button>}
        meta={<><span>Прогон №{demoRun.number}</span><span>Старт {formatDate(demoRun.startedAt)}</span></>}
      />

      <Section id="tokens" title="Токены" note="Палитра «Табло»: корпус, туман, кобальт и сигнальные цвета авиационных табло.">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {SWATCHES.map((s) => (
            <div key={s.token} className="panel overflow-hidden">
              <div className="h-16" style={{ background: `rgb(var(--c-${s.token}))` }} />
              <div className="p-3">
                <p className="text-base font-semibold">{s.name}</p>
                <p className="font-mono text-xs text-ink-3">{s.token} · {s.hex}</p>
                <p className="mt-1 text-sm text-ink-2">{s.note}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="badges" title="Статусы и серьёзность" note="Цвет, иконка и подпись — смысл не передаётся только цветом.">
        <Panel>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">{STATUSES.map((s) => <StatusBadge key={s} status={s} />)}</div>
            <div className="flex flex-wrap gap-2">{SEVERITY_ORDER.map((s) => <SeverityBadge key={s} severity={s} />)}</div>
            <div className="flex flex-wrap gap-2">{SEVERITY_ORDER.map((s, i) => <SeverityBadge key={s} severity={s} size="md" count={3 - i} pluralLabel />)}</div>
            <div className="flex flex-wrap items-center gap-6">
              <CountsInline counts={demoRun.counts} showPassed />
              <CountsInline counts={{ critical: 0, high: 1, medium: 2, low: 0, passed: 27, total: 30 }} showPassed />
              <div className="flex flex-wrap gap-2">
                <Tag tone="cobalt">H5</Tag>
                <Tag tone="board" variant="outline">mPaaS</Tag>
                <Tag>iOS</Tag>
                <Tag tone="ok" variant="outline">Пароль сохранён</Tag>
              </div>
            </div>
          </div>
        </Panel>
      </Section>

      <Section id="verdict" title="VerdictHero" note="Главный элемент: табло вердикта. Ненулевые ячейки загораются по очереди.">
        <div className="space-y-5">
          <VerdictHero
            verdict="blocked"
            counts={demoRun.counts}
            eyebrow="Прогон №3, версия 1.0.3"
            actions={<Button variant="primary" iconLeft={<FileText size={16} />}>Открыть отчёт</Button>}
          />
          <VerdictHero verdict="ready_with_warnings" counts={{ critical: 0, high: 1, medium: 2, low: 1, passed: 26, total: 30 }} eyebrow="Прогон №4, версия 1.0.4" />
          <div className="grid gap-4 md:grid-cols-2">
            <VerdictHero verdict="ready" counts={{ critical: 0, high: 0, medium: 0, low: 0, passed: 30, total: 30 }} eyebrow="Прогон №5" />
            <div className="space-y-4">
              <VerdictHero compact eyebrow="Прогон №4" />
              <VerdictHero compact verdict="blocked" eyebrow="Прогон №3, версия 1.0.3" />
              <VerdictHero compact verdict="ready_with_warnings" eyebrow="Прогон №4, версия 1.0.4" />
            </div>
          </div>
        </div>
      </Section>

      <Section id="progress" title="ServiceProgress" note="Линейка: сегмент на каждую проверку.">
        <div className="grid gap-5 md:grid-cols-2">
          {midRun.progress.map((p) => <ServiceProgress key={p.service} progress={p} />)}
          <ServiceProgress progress={{ service: 'qa', state: 'queued', total: 17, completed: 0, passed: 0, failed: 0 }} />
          <ServiceProgress progress={demoRun.progress[0]} />
        </div>
      </Section>

      <Section id="live" title="LiveRun" note="Симулятор вместо api.getRun, 14 секунд. Клик по проваленной проверке ведёт к находке ниже.">
        {liveDone && <Callout tone="ok" title="onDone вызван" className="mb-4">{liveDone}</Callout>}
        <LiveRun
          key={liveKey}
          runId="RUN-DEMO-3"
          fetchRun={simulator}
          onDone={(r) => setLiveDone(`Прогон №${r.number} завершён, вердикт: ${r.verdict}`)}
          onCheckClick={(c) => document.getElementById(`finding-${c.findingId}`)?.scrollIntoView({ behavior: 'smooth' })}
          verdictActions={<Button variant="primary" iconLeft={<FileText size={16} />}>Открыть отчёт</Button>}
        />
      </Section>

      <Section id="finding" title="FindingCard" note="Критичная глазами проверяющего (с внутренней заметкой) и средняя глазами партнёра.">
        <div className="space-y-5">
          <FindingCard finding={demoFindings[0]} audience="reviewer" actions={<Button size="sm" variant="secondary">Скопировать ссылку</Button>} />
          <FindingCard finding={demoPartnerFindings[6]} audience="partner" collapsible defaultExpanded={false} />
        </div>
      </Section>

      <Section id="evidence" title="EvidenceViewer" note="Скриншоты в рамке телефона, широкие кадры и кадры с рамкой устройства — без второй рамки. Нет файла — заглушка.">
        <Panel>
          <EvidenceViewer
            evidence={[
              ...demoFindings[0].evidence,
              { kind: 'screenshot', url: '/evidence/coffee-go/menu-android.png', caption: 'Меню на Android 360×800', platform: 'android' },
              { kind: 'screenshot', url: '/evidence/coffee-go/happy-path-ios.png', caption: 'Кадр QA-сервиса уже с рамкой устройства (deviceFramed)', platform: 'ios', deviceFramed: true },
              { kind: 'screenshot', url: '/evidence/coffee-go/missing.png', caption: 'Файл ещё не записан', platform: 'ios' },
              ...demoFindings[5].evidence,
              ...demoFindings[1].evidence.slice(1),
            ]}
          />
        </Panel>
      </Section>

      <Section id="groups" title="FindingsBySeverity" note="Критичные и высокие раскрыты, средние и низкие свёрнуты.">
        <Tabs defaultValue="reviewer">
          <TabsList>
            <TabsTrigger value="reviewer" count={demoFindings.length} tone="critical">Проверяющий</TabsTrigger>
            <TabsTrigger value="partner" count={demoPartnerFindings.length}>Партнёр</TabsTrigger>
          </TabsList>
          <TabsContent value="reviewer">
            <FindingsBySeverity
              findings={demoFindings}
              audience="reviewer"
              collapsibleCards
              renderActions={(f) => (f.severity === 'high' ? <Button size="sm" variant="secondary" iconLeft={<ShieldCheck size={15} />}>Принять риск</Button> : null)}
            />
          </TabsContent>
          <TabsContent value="partner">
            <FindingsBySeverity findings={demoPartnerFindings} audience="partner" collapsibleCards />
          </TabsContent>
        </Tabs>
      </Section>

      <Section id="forms" title="Формы и действия" note="Видимые подписи, подсказки и ошибки рядом с полем.">
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Поля" description="Field + Input / Textarea / Select">
            <div className="space-y-4">
              <Field label="Название мини-приложения" required hint="Как его увидят клиенты в супераппе">
                {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} defaultValue="Coffee Go" data-pw="demo-appName" />}
              </Field>
              <Field label="Версия" required error="Укажите версию в формате 1.0.4">
                {(p) => <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} placeholder="1.0.4" />}
              </Field>
              <Field label="Категория">
                {(p) => <Select id={p.id} defaultValue="food" options={[{ value: 'food', label: 'Еда и напитки' }, { value: 'shopping', label: 'Покупки' }]} />}
              </Field>
              <Field label="Что изменилось" optional>
                {(p) => <Textarea id={p.id} rows={3} placeholder="Зимнее меню, исправлена оплата" />}
              </Field>
            </div>
          </Panel>
          <Panel title="Выбор и кнопки" description="RadioCards, Segmented, Checkbox, Button">
            <div className="space-y-5">
              <RadioCards
                value={source}
                onValueChange={setSource}
                aria-label="Источник"
                options={[
                  { value: 'h5', label: 'H5 — ссылка', description: 'Веб-версия на тест-стенде, нужна проверка домена' },
                  { value: 'mpaas', label: 'mPaaS — ID', description: 'Пакет платформа заберёт из консоли сама' },
                ]}
              />
              <Segmented value={filter} onValueChange={setFilter} options={[{ value: 'all', label: 'Все', count: 6 }, { value: 'mine', label: 'Требуют решения', count: 2 }]} />
              <Checkbox checked={agree} onCheckedChange={setAgree} label="Согласен с правилами размещения мини-приложений в супераппе BCC" />
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" iconLeft={<Send size={16} />} onClick={() => toast.success('Заявка отправлена на проверку', { description: 'Автопроверка займёт около минуты.' })}>Отправить на проверку</Button>
                <Button variant="secondary" onClick={() => setModal(true)}>Открыть окно</Button>
                <Button variant="board">Вернуть на доработку</Button>
                <Button variant="danger-outline">Отклонить</Button>
                <Button variant="ghost">Отмена</Button>
                <Button variant="primary" loading>Сохраняем</Button>
              </div>
              <Callout tone="ok" title="Владение доменом coffee-go.demo.bcc.kz подтверждено">Файл найден, можно продолжать.</Callout>
              <Callout tone="danger" title="Одобрение недоступно">Есть 3 критичные находки. Верните заявку на доработку.</Callout>
            </div>
          </Panel>
        </div>
      </Section>

      <Section id="misc" title="Код, данные, пустые состояния, загрузка">
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <CodeBlock code={demoFindings[0].codeLocation!.snippet} file={demoFindings[0].codeLocation!.file} startLine={demoFindings[0].codeLocation!.line} />
            <Panel title="Паспорт заявки">
              <DataList
                items={[
                  { label: 'Партнёр', value: 'ТОО «Coffee Go Kazakhstan»' },
                  { label: 'Источник', value: 'H5, coffee-go.demo.bcc.kz' },
                  { label: 'Профили', value: 'iOS, Android' },
                  { label: 'Подана', value: formatDate(demoRun.startedAt) },
                ]}
              />
            </Panel>
          </div>
          <div className="space-y-5">
            <div className="panel"><EmptyState title="Заявок пока нет" description="Подайте первое мини-приложение на проверку — платформа проверит его за пару минут." actionLabel="Новая заявка" onAction={() => {}} /></div>
            <div className="panel"><EmptyState type="nothing-found" size="sm" title="Ничего не найдено" description="Измените фильтры очереди." /></div>
          </div>
        </div>
        <div className="mt-5 panel p-5">
          <PageSkeleton panels={1} />
        </div>
      </Section>

      <Modal
        open={modal}
        onOpenChange={setModal}
        title="Вернуть на доработку"
        description="Партнёр получит отчёт: блокеры с доказательствами, рекомендации и ваш комментарий."
        footer={<><Button variant="secondary" onClick={() => setModal(false)}>Отмена</Button><Button variant="primary" onClick={() => { setModal(false); toast.success('Заявка возвращена на доработку'); }}>Вернуть на доработку</Button></>}
      >
        <Field label="Комментарий партнёру" required hint="Его увидит партнёр">
          {(p) => <Textarea id={p.id} aria-describedby={p.describedBy} rows={4} placeholder="Устраните критичные находки ИБ и подайте новую версию." />}
        </Field>
      </Modal>
    </div>
  );
}
