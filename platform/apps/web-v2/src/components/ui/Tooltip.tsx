import type { ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

/** Провайдер подсказок — уже подключён в main.tsx. */
export const TooltipProvider = TooltipPrimitive.Provider;

/** Подсказка при наведении/фокусе. Не кладите туда единственный способ узнать важное. */
export function Tooltip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded bg-board px-2.5 py-1.5 text-sm text-board-ink shadow-raised animate-fade-in">
          {content}
          <TooltipPrimitive.Arrow className="fill-board" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
