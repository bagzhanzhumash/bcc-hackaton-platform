import { Toaster as SonnerToaster, toast } from 'sonner';

/** Тосты (sonner). Подключены в Layout. Вызов: toast.success('Заявка отправлена'), toast.error('…'). */
export function Toaster() {
  return (
    <SonnerToaster
      position="top-right"
      offset={{ top: 76, right: 24 }}
      mobileOffset={{ top: 72, right: 16, left: 16 }}
      duration={4000}
      closeButton
      toastOptions={{
        classNames: {
          toast: '!rounded-lg !border !border-line !bg-surface !font-sans !text-ink !shadow-raised',
          title: '!text-base !font-semibold',
          description: '!text-sm !text-ink-2',
          success: '[&_[data-icon]]:!text-ok',
          error: '[&_[data-icon]]:!text-critical',
          warning: '[&_[data-icon]]:!text-medium-ink',
          info: '[&_[data-icon]]:!text-cobalt',
        },
      }}
    />
  );
}

export { toast };
