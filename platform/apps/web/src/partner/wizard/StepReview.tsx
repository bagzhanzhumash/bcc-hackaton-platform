import type { ReactNode } from 'react';
import { Button, Checkbox } from 'bcc-design';
import { DEMO_PARTNER, PERMISSION_LABEL } from '@preflight/shared';
import { PLATFORM_LABEL } from '../../components';
import { CATEGORY_LABEL } from '../labels';
import { domainOf, type FieldErrors, type StepId, type WizardForm } from './form';
import { StepIntro } from './ui';

function Section({ title, step, onEdit, children }: { title: string; step: StepId; onEdit: (s: StepId) => void; children: ReactNode }) {
  return (
    <section className="pp-summary">
      <div className="pp-summary__head">
        <h3 className="pp-summary__title">{title}</h3>
        <Button view="link" size="s" onClick={() => onEdit(step)} data-pw={`edit-${step}`}>Изменить</Button>
      </div>
      <dl className="pp-dl">{children}</dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children || '—'}</dd>
    </>
  );
}

export function StepReview({
  form,
  set,
  errors,
  goTo,
}: {
  form: WizardForm;
  set: (patch: Partial<WizardForm>) => void;
  errors: FieldErrors;
  goTo: (s: StepId) => void;
}) {
  return (
    <div className="pp-step">
      <StepIntro title="Проверьте и отправьте" text="После отправки сразу начнётся автопроверка. Её ход можно смотреть вживую на странице заявки." />

      <Section title="Мини-приложение" step="app" onEdit={goTo}>
        <Row label="Название">{form.appName}</Row>
        <Row label="Партнёр">{DEMO_PARTNER}</Row>
        <Row label="Категория">{form.category ? CATEGORY_LABEL[form.category] : ''}</Row>
        <Row label="Версия">{form.version}</Row>
        <Row label="Ответственный">{form.contact}</Row>
        <Row label="Описание"><span className="pp-pre">{form.description}</span></Row>
        {form.changelog && <Row label="Что изменилось"><span className="pp-pre">{form.changelog}</span></Row>}
      </Section>

      <Section title="Источник" step="source" onEdit={goTo}>
        {form.sourceType === 'h5' ? (
          <>
            <Row label="Тип">H5 — веб-версия</Row>
            <Row label="Тест-стенд"><span className="pf-mono">{form.h5Url}</span></Row>
            <Row label="Владение">
              {form.ownership?.verified && form.ownership.domain === domainOf(form.h5Url)
                ? <span className="pp-ok">Подтверждено ({form.ownership.method === 'dns' ? 'DNS' : 'файл'})</span>
                : <span className="pp-bad">Не подтверждено</span>}
            </Row>
          </>
        ) : (
          <>
            <Row label="Тип">mPaaS — пакет</Row>
            <Row label="ID приложения"><span className="pf-mono">{form.mpaasAppId}</span></Row>
            <Row label="Пакет">{form.mpaasPackageFound ? '2,8 МБ из 4 МБ' : <span className="pp-bad">Не найден</span>}</Row>
          </>
        )}
      </Section>

      <Section title="Окружение" step="env" onEdit={goTo}>
        <Row label="Профили">{form.platforms.map((p) => `${PLATFORM_LABEL[p]} ${p === 'ios' ? '390×844' : '360×800'}`).join(', ')}</Row>
        <Row label="Разрешения">{form.permissions.length ? form.permissions.map((p) => PERMISSION_LABEL[p]).join(', ') : 'Не запрашиваются'}</Row>
        <Row label="Клиент A">{form.clientA.login && <>{form.clientA.login} · пароль {form.clientA.password ? 'указан' : <span className="pp-bad">не указан</span>}</>}</Row>
        <Row label="Клиент B">{form.clientB.login && <>{form.clientB.login} · пароль {form.clientB.password ? 'указан' : <span className="pp-bad">не указан</span>}</>}</Row>
      </Section>

      <Section title="Сценарии" step="scenarios" onEdit={goTo}>
        <Row label="Сценарии"><span className="pp-pre">{form.scenarios}</span></Row>
      </Section>

      <div className={`pp-agree ${errors.agree ? 'pp-agree--error' : ''}`} id="agree">
        <Checkbox
          checked={form.agree}
          onChange={(_, { checked }) => set({ agree: checked })}
          label="Согласен с правилами размещения мини-приложений в супераппе BCC"
          hint="Подтверждаю, что тест-стенд и тестовые клиенты не содержат реальных данных клиентов, а проверку можно запускать против указанного адреса."
          error={errors.agree}
          data-pw="field-agree"
        />
      </div>
    </div>
  );
}
