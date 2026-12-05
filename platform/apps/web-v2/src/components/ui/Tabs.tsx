import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../../utils/cn';

/** Вкладки (Radix Tabs) — подчёркивание активной вкладки. Tabs / TabsList / TabsTrigger / TabsContent. */
export const Tabs = TabsPrimitive.Root;

export const TabsList = forwardRef<ElementRef<typeof TabsPrimitive.List>, ComponentPropsWithoutRef<typeof TabsPrimitive.List>>(
  function TabsList({ className, ...props }, ref) {
    return <TabsPrimitive.List ref={ref} className={cn('scroll-thin flex gap-1 overflow-x-auto border-b border-line', className)} {...props} />;
  },
);

export const TabsTrigger = forwardRef<ElementRef<typeof TabsPrimitive.Trigger>, ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & { count?: number; tone?: 'critical' | 'neutral' }>(
  function TabsTrigger({ className, children, count, tone = 'neutral', ...props }, ref) {
    return (
      <TabsPrimitive.Trigger
        ref={ref}
        className={cn(
          'relative -mb-px inline-flex h-11 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-base font-semibold text-ink-3 transition-colors hover:text-ink data-[state=active]:border-cobalt data-[state=active]:text-ink',
          className,
        )}
        {...props}
      >
        {children}
        {count !== undefined && (
          <span className={cn('tabular min-w-[20px] rounded-xs px-1.5 py-0.5 text-center text-2xs font-bold', tone === 'critical' && count > 0 ? 'bg-critical text-white' : 'bg-ink/[0.08] text-ink-2')}>
            {count}
          </span>
        )}
      </TabsPrimitive.Trigger>
    );
  },
);

export const TabsContent = forwardRef<ElementRef<typeof TabsPrimitive.Content>, ComponentPropsWithoutRef<typeof TabsPrimitive.Content>>(
  function TabsContent({ className, ...props }, ref) {
    return <TabsPrimitive.Content ref={ref} className={cn('pt-5 focus-visible:outline-none', className)} {...props} />;
  },
);
