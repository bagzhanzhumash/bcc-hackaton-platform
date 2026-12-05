import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';

const control =
  'w-full rounded border border-line-strong bg-surface px-3 text-md text-ink placeholder:text-ink-3/80 transition-[border-color,box-shadow] duration-150 hover:border-ink-3 focus:border-cobalt focus:outline-none focus:ring-[3px] focus:ring-cobalt/20 disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-3 aria-[invalid=true]:border-critical aria-[invalid=true]:focus:ring-critical/20';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  /** Слот слева внутри поля (иконка, префикс). */
  leading?: ReactNode;
  /** Слот справа внутри поля (кнопка «показать», суффикс). */
  trailing?: ReactNode;
  'data-pw'?: string;
}

/** Текстовое поле. data-pw кладётся прямо на <input> — e2e helper field() его находит. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, invalid, leading, trailing, ...props }, ref) {
  const input = (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(control, 'h-10', leading && 'pl-9', trailing && 'pr-10', className)}
      {...props}
    />
  );
  if (!leading && !trailing) return input;
  return (
    <div className="relative">
      {leading && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">{leading}</span>}
      {input}
      {trailing && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  'data-pw'?: string;
}

/** Многострочное поле. data-pw — прямо на <textarea>. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, invalid, rows = 4, ...props }, ref) {
  return <textarea ref={ref} rows={rows} aria-invalid={invalid || undefined} className={cn(control, 'resize-y py-2.5 leading-6', className)} {...props} />;
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options: { value: string; label: string }[];
  placeholder?: string;
  'data-pw'?: string;
}

/** Нативный выпадающий список в стиле полей (доступен с клавиатуры и на мобильных). */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ className, invalid, options, placeholder, ...props }, ref) {
  return (
    <div className="relative">
      <select ref={ref} aria-invalid={invalid || undefined} className={cn(control, 'h-10 cursor-pointer appearance-none pr-9', className)} {...props}>
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
    </div>
  );
});

export interface FieldProps {
  label: ReactNode;
  /** Подсказка под полем (видна всегда). */
  hint?: ReactNode;
  /** Ошибка под полем (заменяет подсказку, красная, role=alert). */
  error?: ReactNode;
  required?: boolean;
  /** Необязательное поле — помечается «необязательно». */
  optional?: boolean;
  /** Справа от подписи (счётчик символов, ссылка). */
  aside?: ReactNode;
  className?: string;
  /** Рендер-функция получает id для связи label↔control и aria-describedby. */
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
}

/**
 * Поле формы: видимая подпись, подсказка, ошибка рядом с полем.
 * <Field label="Название" error={errors.appName}>{(p) => <Input {...p} data-pw="field-appName" />}</Field>
 * Передайте в контрол: id, aria-describedby={describedBy}, invalid.
 */
export function Field({ label, hint, error, required, optional, aside, className, children }: FieldProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  const hasMsg = Boolean(error || hint);
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-base font-semibold text-ink">
          {label}
          {required && <span className="ml-0.5 text-critical" aria-hidden>*</span>}
          {optional && <span className="ml-1.5 text-sm font-normal text-ink-3">необязательно</span>}
        </label>
        {aside && <span className="text-sm text-ink-3">{aside}</span>}
      </div>
      {children({ id, describedBy: hasMsg ? msgId : undefined, invalid: Boolean(error) })}
      {error ? (
        <p id={msgId} role="alert" className="text-sm font-medium text-critical-ink">{error}</p>
      ) : hint ? (
        <p id={msgId} className="text-sm text-ink-3">{hint}</p>
      ) : null}
    </div>
  );
}
