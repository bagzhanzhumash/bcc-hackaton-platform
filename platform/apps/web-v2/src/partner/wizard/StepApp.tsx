import { Building2 } from 'lucide-react';
import { DEMO_PARTNER, type AppCategory } from '@preflight/shared';
import { Field, Input, Select, Textarea } from '../../components';
import { CATEGORY_LABEL } from '../labels';
import type { FieldErrors, WizardForm } from './form';

const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABEL) as AppCategory[]).map((value) => ({ value, label: CATEGORY_LABEL[value] }));

export interface StepProps {
  form: WizardForm;
  set: (patch: Partial<WizardForm>) => void;
  errors: FieldErrors;
}

const counter = (v: string, max: number) => <span className="tabular">{v.length}/{max}</span>;

export function StepApp({ form, set, errors }: StepProps) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-md bg-sunken px-4 py-3">
        <Building2 size={18} className="shrink-0 text-ink-3" />
        <span className="text-sm text-ink-3">Партнёр</span>
        <span className="text-base font-semibold">{DEMO_PARTNER}</span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Название мини-приложения" required error={errors.appName} aside={counter(form.appName, 40)}>
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="appName" maxLength={40}
              value={form.appName} onChange={(e) => set({ appName: e.target.value })} placeholder="Например, Coffee Go" data-pw="field-appName" />
          )}
        </Field>
        <Field label="Категория" required error={errors.category} hint="Раздел каталога, где клиенты найдут приложение">
          {(p) => (
            <Select id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="category" options={CATEGORY_OPTIONS} placeholder="Выберите категорию"
              value={form.category} onChange={(e) => set({ category: e.target.value as AppCategory })} data-pw="field-category" />
          )}
        </Field>
      </div>

      <Field label="Описание" required error={errors.description} hint="Что делает приложение и для кого. 2–3 предложения." aside={counter(form.description, 500)}>
        {(p) => (
          <Textarea id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="description" rows={3} maxLength={500}
            value={form.description} onChange={(e) => set({ description: e.target.value })} data-pw="field-description" />
        )}
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Email ответственного" required error={errors.contact} hint="Сюда придут результаты проверки и решение банка">
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="contact" type="email" autoComplete="email" placeholder="name@company.kz"
              value={form.contact} onChange={(e) => set({ contact: e.target.value })} data-pw="field-contact" />
          )}
        </Field>
        <Field label="Версия" required error={errors.version} hint="Три числа через точку, например 1.0.4">
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="version" maxLength={20} inputMode="decimal" className="font-mono"
              value={form.version} onChange={(e) => set({ version: e.target.value })} placeholder="1.0.0" data-pw="field-version" />
          )}
        </Field>
      </div>

      <Field label="Что изменилось в этой версии" optional hint="Помогает проверяющему сфокусироваться на изменениях." aside={counter(form.changelog, 500)}>
        {(p) => (
          <Textarea id={p.id} aria-describedby={p.describedBy} name="changelog" rows={2} maxLength={500}
            value={form.changelog} onChange={(e) => set({ changelog: e.target.value })} data-pw="field-changelog" />
        )}
      </Field>
    </div>
  );
}
