import type { HTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../utils/cn';

export const tagVariants = cva(
  'inline-flex max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm font-semibold leading-none [&_svg]:shrink-0',
  {
    variants: {
      tone: {
        neutral: '',
        cobalt: '',
        critical: '',
        high: '',
        medium: '',
        low: '',
        ok: '',
        board: '',
      },
      variant: { soft: '', solid: '', outline: 'border bg-transparent' },
      size: { xs: 'h-5 px-1.5 text-2xs', sm: 'h-6 px-2 text-xs', md: 'h-7 px-2.5 text-sm' },
    },
    compoundVariants: [
      { tone: 'neutral', variant: 'soft', className: 'bg-ink/[0.06] text-ink-2' },
      { tone: 'neutral', variant: 'solid', className: 'bg-ink-2 text-white' },
      { tone: 'neutral', variant: 'outline', className: 'border-line-strong text-ink-2' },
      { tone: 'cobalt', variant: 'soft', className: 'bg-cobalt-soft text-cobalt-ink' },
      { tone: 'cobalt', variant: 'solid', className: 'bg-cobalt text-white' },
      { tone: 'cobalt', variant: 'outline', className: 'border-cobalt/40 text-cobalt-ink' },
      { tone: 'critical', variant: 'soft', className: 'bg-critical-soft text-critical-ink' },
      { tone: 'critical', variant: 'solid', className: 'bg-critical text-white' },
      { tone: 'critical', variant: 'outline', className: 'border-critical/40 text-critical-ink' },
      { tone: 'high', variant: 'soft', className: 'bg-high-soft text-high-ink' },
      { tone: 'high', variant: 'solid', className: 'bg-high text-white' },
      { tone: 'high', variant: 'outline', className: 'border-high/40 text-high-ink' },
      { tone: 'medium', variant: 'soft', className: 'bg-medium-soft text-medium-ink' },
      { tone: 'medium', variant: 'solid', className: 'bg-medium text-ink' },
      { tone: 'medium', variant: 'outline', className: 'border-medium/50 text-medium-ink' },
      { tone: 'low', variant: 'soft', className: 'bg-low-soft text-low-ink' },
      { tone: 'low', variant: 'solid', className: 'bg-low text-white' },
      { tone: 'low', variant: 'outline', className: 'border-line-strong text-low-ink' },
      { tone: 'ok', variant: 'soft', className: 'bg-ok-soft text-ok-ink' },
      { tone: 'ok', variant: 'solid', className: 'bg-ok text-white' },
      { tone: 'ok', variant: 'outline', className: 'border-ok/40 text-ok-ink' },
      { tone: 'board', variant: 'soft', className: 'bg-board/[0.08] text-board' },
      { tone: 'board', variant: 'solid', className: 'bg-board text-board-ink' },
      { tone: 'board', variant: 'outline', className: 'border-board/30 text-board' },
    ],
    defaultVariants: { tone: 'neutral', variant: 'soft', size: 'sm' },
  },
);

export type TagTone = NonNullable<VariantProps<typeof tagVariants>['tone']>;

export interface TagProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'color'>, VariantProps<typeof tagVariants> {
  icon?: ReactNode;
  'data-pw'?: string;
}

/**
 * Тег-плашка (прямоугольная, не «пилюля»). Тона: neutral | cobalt | critical | high | medium | low | ok | board;
 * варианты soft | solid | outline; размеры xs | sm | md.
 */
export function Tag({ tone, variant, size, icon, className, children, ...props }: TagProps) {
  return (
    <span className={cn(tagVariants({ tone, variant, size }), className)} {...props}>
      {icon}
      {children}
    </span>
  );
}
