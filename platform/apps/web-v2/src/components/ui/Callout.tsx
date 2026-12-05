import type { HTMLAttributes, ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, OctagonAlert, ShieldAlert } from 'lucide-react';
import { cn } from '../../utils/cn';

export type CalloutTone = 'info' | 'ok' | 'warning' | 'danger' | 'neutral' | 'internal';

const TONE: Record<CalloutTone, { box: string; icon: ReactNode; title: string }> = {
  info: { box: 'border-cobalt/25 bg-cobalt-soft', icon: <Info size={18} className="text-cobalt" />, title: 'text-cobalt-ink' },
  ok: { box: 'border-ok/25 bg-ok-soft', icon: <CheckCircle2 size={18} className="text-ok" />, title: 'text-ok-ink' },
  warning: { box: 'border-medium/40 bg-medium-soft', icon: <AlertTriangle size={18} className="text-medium-ink" />, title: 'text-medium-ink' },
  danger: { box: 'border-critical/25 bg-critical-soft', icon: <OctagonAlert size={18} className="text-critical" />, title: 'text-critical-ink' },
  neutral: { box: 'border-line bg-sunken', icon: <Info size={18} className="text-ink-3" />, title: 'text-ink' },
  internal: { box: 'border-dashed border-high/50 bg-high-soft/60', icon: <ShieldAlert size={18} className="text-high-ink" />, title: 'text-high-ink' },
};

export interface CalloutProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: CalloutTone;
  title?: ReactNode;
  icon?: ReactNode | false;
  actions?: ReactNode;
  'data-pw'?: string;
}

/**
 * Встроенное сообщение. Никогда не исчезает само (в отличие от тостов).
 * Тона: info | ok | warning | danger | neutral | internal (пунктир — «только для банка»).
 */
export function Callout({ tone = 'info', title, icon, actions, className, children, ...props }: CalloutProps) {
  const t = TONE[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex items-start gap-3 rounded-md border px-4 py-3 text-base', t.box, className)}
      {...props}
    >
      {icon !== false && <span className="mt-px shrink-0">{icon ?? t.icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <p className={cn('font-semibold', t.title)}>{title}</p>}
        {children && <div className={cn('text-ink-2', title && 'mt-0.5')}>{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 self-center">{actions}</div>}
    </div>
  );
}
