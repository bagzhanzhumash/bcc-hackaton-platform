import type { ReactNode } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as RadioGroup from '@radix-ui/react-radio-group';
import * as ToggleGroup from '@radix-ui/react-toggle-group';
import { Check } from 'lucide-react';
import { useId } from 'react';
import { cn } from '../../utils/cn';

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  /** Подпись — кликабельна (связана через htmlFor). */
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  /** Доступное имя, если видимой подписи нет. */
  'aria-label'?: string;
  'data-pw'?: string;
}

/** Флажок с подписью (Radix Checkbox). Клик по подписи переключает флажок. */
export function Checkbox({ checked, onCheckedChange, label, description, disabled, invalid, className, ...rest }: CheckboxProps) {
  const id = useId();
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <CheckboxPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-label={rest['aria-label']}
        className={cn(
          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border-[1.5px] border-line-strong bg-surface transition-colors hover:border-ink-3 data-[state=checked]:border-cobalt data-[state=checked]:bg-cobalt disabled:opacity-50',
          invalid && 'border-critical',
        )}
        data-pw={rest['data-pw']}
      >
        <CheckboxPrimitive.Indicator>
          <Check size={14} strokeWidth={3} className="text-white" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      {(label || description) && (
        <label htmlFor={id} className="cursor-pointer select-none">
          {label && <span className="block text-md text-ink">{label}</span>}
          {description && <span className="mt-0.5 block text-sm text-ink-3">{description}</span>}
        </label>
      )}
    </div>
  );
}

export interface ChoiceOption<V extends string = string> {
  value: V;
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  'data-pw'?: string;
}

export interface RadioCardsProps<V extends string = string> {
  value: V | undefined;
  onValueChange: (v: V) => void;
  options: ChoiceOption<V>[];
  /** Число колонок на десктопе. */
  columns?: 1 | 2 | 3 | 4;
  'aria-label'?: string;
  className?: string;
  invalid?: boolean;
}

/** Выбор одного варианта карточками (Radix RadioGroup): источник H5/mPaaS, код причины отказа, срок. */
export function RadioCards<V extends string>({ value, onValueChange, options, columns = 2, className, invalid, ...rest }: RadioCardsProps<V>) {
  const cols = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4' }[columns];
  return (
    <RadioGroup.Root
      value={value}
      onValueChange={(v) => onValueChange(v as V)}
      aria-label={rest['aria-label']}
      className={cn('grid grid-cols-1 gap-2.5', cols, className)}
    >
      {options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          data-pw={o['data-pw']}
          className={cn(
            'group relative flex items-start gap-3 rounded-md border border-line-strong bg-surface p-3.5 text-left transition-[border-color,background-color,box-shadow] duration-150 hover:border-ink-3 data-[state=checked]:border-cobalt data-[state=checked]:bg-cobalt-soft/50 data-[state=checked]:shadow-[0_0_0_1px_rgb(var(--c-cobalt))] disabled:cursor-not-allowed disabled:opacity-50',
            invalid && 'border-critical/60',
          )}
        >
          <span className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-line-strong bg-surface group-data-[state=checked]:border-cobalt">
            <RadioGroup.Indicator className="h-2 w-2 rounded-full bg-cobalt" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-md font-semibold text-ink">
              {o.icon && <span className="text-ink-2">{o.icon}</span>}
              {o.label}
            </span>
            {o.description && <span className="mt-0.5 block text-sm text-ink-3">{o.description}</span>}
          </span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

export interface SegmentedProps<V extends string = string> {
  value: V;
  onValueChange: (v: V) => void;
  options: { value: V; label: ReactNode; 'data-pw'?: string; count?: number }[];
  size?: 'sm' | 'md';
  /** На тёмном фоне «борта». */
  onBoard?: boolean;
  'aria-label'?: string;
  className?: string;
  'data-pw'?: string;
}

/** Сегментный переключатель (Radix ToggleGroup, всегда один выбран): фильтры, роль в демо. */
export function Segmented<V extends string>({ value, onValueChange, options, size = 'md', onBoard, className, ...rest }: SegmentedProps<V>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onValueChange(v as V)}
      aria-label={rest['aria-label']}
      data-pw={rest['data-pw']}
      className={cn('inline-flex rounded-md p-0.5', onBoard ? 'bg-board-2 ring-1 ring-inset ring-white/10' : 'bg-ink/[0.06]', className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          data-pw={o['data-pw']}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] font-semibold transition-[background-color,color,box-shadow] duration-150',
            size === 'sm' ? 'h-7 px-2.5 text-sm' : 'h-8 px-3 text-base',
            onBoard
              ? 'text-board-mute hover:text-board-ink data-[state=on]:bg-board-ink data-[state=on]:text-board'
              : 'text-ink-2 hover:text-ink data-[state=on]:bg-surface data-[state=on]:text-ink data-[state=on]:shadow-panel',
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="tabular rounded-xs bg-ink/[0.08] px-1 text-2xs font-semibold">{o.count}</span>}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
