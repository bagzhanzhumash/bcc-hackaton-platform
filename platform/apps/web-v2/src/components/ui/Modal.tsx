import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Иконка-индикатор слева от заголовка (например, тон решения). */
  icon?: ReactNode;
  children?: ReactNode;
  /** Нижняя панель с кнопками (выровнена вправо). */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Запретить закрытие по клику мимо/Esc (например, пока идёт отправка). */
  dismissible?: boolean;
  className?: string;
  'data-pw'?: string;
}

const SIZE = { sm: 'max-w-[440px]', md: 'max-w-[560px]', lg: 'max-w-[720px]', xl: 'max-w-[960px]' };

/**
 * Модальное окно (Radix Dialog): фокус-ловушка, Esc, возврат фокуса. data-pw — на контейнере окна,
 * при закрытии окно размонтируется (toBeHidden в e2e).
 */
export function Modal({ open, onOpenChange, title, description, icon, children, footer, size = 'md', dismissible = true, className, ...rest }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (o || dismissible) onOpenChange(o); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          data-pw={rest['data-pw']}
          onEscapeKeyDown={(e) => { if (!dismissible) e.preventDefault(); }}
          onPointerDownOutside={(e) => { if (!dismissible) e.preventDefault(); }}
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 z-50 flex max-h-[min(92vh,880px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-surface shadow-overlay focus:outline-none',
            SIZE[size],
            className,
          )}
        >
          <div className="flex items-start gap-3 border-b border-line px-6 pb-4 pt-5">
            {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-base text-ink-2">{description}</Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">Диалоговое окно</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Закрыть"
              disabled={!dismissible}
              className="-mr-2 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded text-ink-3 transition-colors hover:bg-ink/[0.06] hover:text-ink disabled:opacity-40"
            >
              <X size={18} />
            </Dialog.Close>
          </div>
          {children && <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>}
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-sunken px-6 py-3.5">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
