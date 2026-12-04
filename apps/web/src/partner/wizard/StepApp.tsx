import { Input, Select, Textarea } from 'bcc-design';
import { DEMO_PARTNER, type AppCategory } from '@preflight/shared';
import { CATEGORY_LABEL } from '../labels';
import type { FieldErrors, WizardForm } from './form';
import { StepIntro } from './ui';

const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABEL) as AppCategory[]).map((value) => ({ value, label: CATEGORY_LABEL[value] }));

export function StepApp({ form, set, errors }: { form: WizardForm; set: (patch: Partial<WizardForm>) => void; errors: FieldErrors }) {
  return (
    <div className="pp-step">
      <StepIntro
        title="О мини-приложении"
        text="Эти данные увидит проверяющий банка, а после публикации — клиенты в каталоге супераппа."
      />
      <div className="pp-partner-line">
        <span className="pf-muted">Партнёр</span>
        <strong>{DEMO_PARTNER}</strong>
      </div>
      <div className="pp-grid-2">
        <Input
          label="Название мини-приложения"
          name="appName"
          value={form.appName}
          onChange={(_, { value }) => set({ appName: value })}
          error={errors.appName}
          maxLength={40}
          showLettersLimit
          preserveCaptionSpace
          fullWidth
          data-pw="field-appName"
        />
        <Select
          label="Категория"
          name="category"
          options={CATEGORY_OPTIONS}
          value={form.category || undefined}
          onChange={({ value }) => set({ category: value as AppCategory })}
          error={errors.category}
          preserveCaptionSpace
          fullWidth
          data-pw="field-category"
        />
      </div>
      <Textarea
        label="Описание"
        labelType="outer"
        name="description"
        value={form.description}
        onChange={(_, { value }) => set({ description: value })}
        error={errors.description}
        hint="Что делает приложение и для кого. 2–3 предложения."
        rows={3}
        maxLength={500}
        showLettersLimit
        fullWidth
        data-pw="field-description"
      />
      <div className="pp-grid-2">
        <Input
          label="Email ответственного"
          name="contact"
          type="email"
          value={form.contact}
          onChange={(_, { value }) => set({ contact: value })}
          error={errors.contact}
          hint={errors.contact ? undefined : 'Сюда придут результаты проверки и решение банка'}
          preserveCaptionSpace
          fullWidth
          data-pw="field-contact"
        />
        <Input
          label="Версия"
          name="version"
          value={form.version}
          onChange={(_, { value }) => set({ version: value })}
          error={errors.version}
          hint={errors.version ? undefined : 'Например, 1.0.4'}
          maxLength={20}
          preserveCaptionSpace
          fullWidth
          data-pw="field-version"
        />
      </div>
      <Textarea
        label="Что изменилось в этой версии"
        labelType="outer"
        name="changelog"
        value={form.changelog}
        onChange={(_, { value }) => set({ changelog: value })}
        hint="Необязательно для первой подачи. Помогает проверяющему сфокусироваться на изменениях."
        rows={2}
        maxLength={500}
        fullWidth
        data-pw="field-changelog"
      />
    </div>
  );
}
