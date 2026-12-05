import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, PencilLine } from 'lucide-react';
import { DEMO_PARTNER, PERMISSION_LABEL } from '@preflight/shared';
import { Button, Checkbox, PLATFORM_LABEL, cn } from '../../components';
import { CATEGORY_LABEL } from '../labels';
import { domainOf, type StepId } from './form';
import type { StepProps } from './StepApp';

function Section({ title, step, onEdit, children }: { title: string; step: StepId; onEdit: (s: StepId) => void; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-sunken px-4 py-2.5">
        <h3 className="text-md font-semibold">{title}</h3>
        <Button variant="ghost" size="sm" iconLeft={<PencilLine size={14} />} onClick={() => onEdit(step)} data-pw={`edit-${step}`}>Изменить</Button>
      </header>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-sm text-ink-3 sm:pt-px">{label}</dt>
      <dd className="min-w-0 break-words text-base text-ink">{children || <span className="text-ink-3">—</span>}</dd>
    </>
  );
}

function Ok({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 font-medium text-ok-ink"><CircleCheck size={15} />{children}</span>;
}
function Bad({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 font-medium text-critical-ink"><CircleAlert size={15} />{children}</span>;
}

export function StepReview({ form, set, errors, goTo }: StepProps & { goTo: (s: StepId) => void }) {
  return (
    <div className="space-y-4">
      <Section title="Мини-приложение" step="app" onEdit={goTo}>
        <Row label="Название">{form.appName}</Row>
        <Row label="Партнёр">{DEMO_PARTNER}</Row>
        <Row label="Категория">{form.category ? CATEGORY_LABEL[form.category] : ''}</Row>
        <Row label="Версия">{form.version && <span className="font-mono text-sm">{form.version}</span>}</Row>
        <Row label="Ответственный">{form.contact}</Row>
        <Row label="Описание"><span className="whitespace-pre-line">{form.description}</span></Row>
        {form.changelog && <Row label="Что изменилось"><span className="whitespace-pre-line">{form.changelog}</span></Row>}
      </Section>

      <Section title="Источник" step="source" onEdit={goTo}>
        {form.sourceType === 'h5' ? (
          <>
            <Row label="Тип">H5 — веб-версия</Row>
            <Row label="Тест-стенд">{form.h5Url && <span className="font-mono text-sm">{form.h5Url}</span>}</Row>
            <Row label="Владение доменом">
              {form.ownership?.verified && form.ownership.domain === domainOf(form.h5Url)
                ? <Ok>Подтверждено ({form.ownership.method === 'dns' ? 'DNS' : 'файл'})</Ok>
                : <Bad>Не подтверждено</Bad>}
            </Row>
          </>
        ) : (
          <>
            <Row label="Тип">mPaaS — пакет</Row>
            <Row label="ID приложения">{form.mpaasAppId && <span className="font-mono text-sm">{form.mpaasAppId}</span>}</Row>
            <Row label="Пакет">{form.mpaasPackageFound ? <Ok>2,8 МБ из 4 МБ</Ok> : <Bad>Не найден</Bad>}</Row>
          </>
        )}
      </Section>

      <Section title="Окружение" step="env" onEdit={goTo}>
        <Row label="Профили">{form.platforms.map((p) => `${PLATFORM_LABEL[p]} ${p === 'ios' ? '390×844' : '360×800'}`).join(', ')}</Row>
        <Row label="Разрешения">{form.permissions.length ? form.permissions.map((p) => PERMISSION_LABEL[p]).join(', ') : 'Не запрашиваются'}</Row>
        {(['A', 'B'] as const).map((l) => {
          const c = l === 'A' ? form.clientA : form.clientB;
          return (
            <Row key={l} label={`Клиент ${l}`}>
              {c.login && (
                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-sm">{c.login}</span>
                  {c.password ? <Ok>пароль указан</Ok> : <Bad>пароль не указан</Bad>}
                </span>
              )}
            </Row>
          );
        })}
      </Section>

      <Section title="Сценарии" step="scenarios" onEdit={goTo}>
        <Row label="Сценарии"><span className="whitespace-pre-line">{form.scenarios}</span></Row>
      </Section>

      <div
        id="agree"
        className={cn('rounded-lg border p-4 transition-colors', errors.agree ? 'border-critical/50 bg-critical-soft/40' : form.agree ? 'border-ok/40 bg-ok-soft/40' : 'border-line-strong bg-surface')}
      >
        <Checkbox
          checked={form.agree}
          onCheckedChange={(agree) => set({ agree })}
          invalid={Boolean(errors.agree)}
          label={<span className="font-semibold">Согласен с правилами размещения мини-приложений в супераппе BCC</span>}
          description="Подтверждаю, что тест-стенд и тестовые клиенты не содержат реальных данных клиентов, а проверку можно запускать против указанного адреса."
          data-pw="field-agree"
        />
        {errors.agree && <p role="alert" className="ml-8 mt-2 text-sm font-medium text-critical-ink">{errors.agree}</p>}
      </div>
    </div>
  );
}
