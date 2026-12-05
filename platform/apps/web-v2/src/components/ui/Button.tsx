import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';
import { Spinner } from './Spinner';

export const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        /** Основное действие экрана (одно на экран). */
        primary: 'bg-cobalt text-white shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_1px_2px_rgb(14_34_56/0.2)] hover:bg-cobalt-hover',
        /** Вторичное действие. */
        secondary: 'border border-line-strong bg-surface text-ink hover:border-ink-3 hover:bg-sunken',
        /** Тихое действие в строке/шапке. */
        ghost: 'text-ink-2 hover:bg-ink/[0.06] hover:text-ink',
        /** Разрушительное/окончательное действие (отказ, сброс). */
        danger: 'bg-critical text-white hover:bg-critical-ink',
        /** Окантовка опасного действия — для вторичных опасных кнопок. */
        'danger-outline': 'border border-critical/40 bg-surface text-critical-ink hover:border-critical hover:bg-critical-soft',
        /** Тёмная кнопка «борта» (на светлом фоне — для решений проверяющего). */
        board: 'bg-board text-board-ink hover:bg-board-2',
        /** Ссылка-кнопка. */
        link: 'h-auto px-0 text-cobalt underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-base',
        lg: 'h-12 px-5 text-md',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-8 w-8 p-0',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0' }],
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Отрисовать как дочерний элемент (например, <Link>), сохранив стили. */
  asChild?: boolean;
  /** Показывает спиннер и блокирует кнопку. */
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  'data-pw'?: string;
}

/**
 * Кнопка. Варианты: primary | secondary | ghost | danger | danger-outline | board | link; размеры sm | md | lg | icon | icon-sm.
 * <Button variant="primary" loading={saving} iconLeft={<Send size={16} />}>Отправить на проверку</Button>
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild, loading, iconLeft, iconRight, children, disabled, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  if (asChild) {
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props}>{children}</Comp>;
  }
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      className={cn(buttonVariants({ variant, size }), loading && 'disabled:opacity-80', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner size={16} /> : iconLeft}
      {children}
      {iconRight}
    </button>
  );
});
