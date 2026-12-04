import type { ReactNode } from 'react';
import { Button, useSnackbar } from 'bcc-design';

/** Группа полей с видимой подписью и ошибкой рядом (для чекбоксов/карточек, где у bcc-design нет общего лейбла). */
export function FieldGroup({
  label,
  hint,
  error,
  children,
  id,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <fieldset className="pp-fieldgroup" id={id} aria-invalid={error ? true : undefined}>
      <legend className="pp-fieldgroup__label">{label}</legend>
      {hint && <p className="pp-fieldgroup__hint">{hint}</p>}
      {children}
      {error && <p className="pp-field-error" role="alert">{error}</p>}
    </fieldset>
  );
}

/** Значение моноширинным шрифтом с кнопкой «Копировать». */
export function CopyValue({ value, label, pw }: { value: string; label: string; pw?: string }) {
  const snackbar = useSnackbar();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      snackbar?.default({ title: 'Скопировано', description: label });
    } catch {
      snackbar?.destructive({ title: 'Не удалось скопировать', description: 'Выделите текст и скопируйте вручную' });
    }
  };
  return (
    <div className="pp-copy" data-pw={pw}>
      <code className="pp-copy__value">{value}</code>
      <Button view="neutralFilledSecondary" size="s" onClick={copy} aria-label={`Копировать: ${label}`}>
        Копировать
      </Button>
    </div>
  );
}

/** Карточка выбора (радио или чекбокс) с заголовком и описанием. */
export function ChoiceCard({
  selected,
  control,
  title,
  description,
  addon,
  onSelect,
  pw,
}: {
  selected: boolean;
  control: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  addon?: ReactNode;
  onSelect?: () => void;
  pw?: string;
}) {
  return (
    <div
      className={`pp-choice ${selected ? 'pp-choice--selected' : ''}`}
      onClick={(e) => {
        // Клик по самому контролу обрабатывает контрол; по остальной карточке — onSelect.
        if ((e.target as HTMLElement).closest('label, input')) return;
        onSelect?.();
      }}
      data-pw={pw}
    >
      <div className="pp-choice__control">{control}</div>
      <div className="pp-choice__body">
        <p className="pp-choice__title">{title}</p>
        {description && <p className="pp-choice__desc">{description}</p>}
      </div>
      {addon && <div className="pp-choice__addon">{addon}</div>}
    </div>
  );
}

export function StepIntro({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div className="pp-step-intro">
      <h2 className="pp-step-intro__title">{title}</h2>
      <p className="pp-step-intro__text">{text}</p>
    </div>
  );
}
