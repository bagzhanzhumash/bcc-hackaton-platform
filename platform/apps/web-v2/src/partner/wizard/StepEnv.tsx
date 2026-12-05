import { useState, type ReactNode } from 'react';
import { Check, Eye, EyeOff, UserRound } from 'lucide-react';
import { PERMISSION_LABEL, type Permission, type Platform } from '@preflight/shared';
import { Callout, Checkbox, Field, Input, cn } from '../../components';
import { PERMISSION_HINT } from '../labels';
import type { ClientState } from './form';
import type { StepProps } from './StepApp';

const PROFILES: { id: Platform; title: string; size: string; note: string; w: number; h: number }[] = [
  { id: 'ios', title: 'iOS', size: '390×844', note: 'iPhone 14/15, Safari WebView', w: 20, h: 40 },
  { id: 'android', title: 'Android', size: '360×800', note: 'Типичный Android, Chrome WebView', w: 19, h: 40 },
];

const PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function Group({ title, hint, error, children, id }: { title: string; hint: ReactNode; error?: string; children: ReactNode; id?: string }) {
  return (
    <fieldset id={id} className="space-y-3" aria-invalid={error ? true : undefined}>
      <div>
        <legend className="text-lg font-semibold">{title}</legend>
        <p className="mt-0.5 max-w-[68ch] text-sm text-ink-3">{hint}</p>
      </div>
      {children}
      {error && <p role="alert" className="text-sm font-medium text-critical-ink">{error}</p>}
    </fieldset>
  );
}

/** Профиль устройства — переключаемая карточка с силуэтом экрана в пропорциях профиля. */
function ProfileCard({ p, on, onToggle }: { p: (typeof PROFILES)[number]; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onToggle}
      data-pw={`profile-${p.id}`}
      className={cn(
        'flex items-center gap-4 rounded-md border bg-surface p-4 text-left transition-[border-color,background-color,box-shadow] duration-150',
        on ? 'border-cobalt bg-cobalt-soft/40 shadow-[0_0_0_1px_rgb(var(--c-cobalt))]' : 'border-line-strong hover:border-ink-3',
      )}
    >
      <span aria-hidden className={cn('relative shrink-0 rounded-[6px] border-2', on ? 'border-cobalt' : 'border-line-strong')} style={{ width: p.w + 4, height: p.h + 4 }}>
        <span className={cn('absolute left-1/2 top-[3px] h-[2px] w-2 -translate-x-1/2 rounded-full', on ? 'bg-cobalt' : 'bg-line-strong')} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-md font-semibold">
          {p.title}
          <span className="tabular font-mono text-xs font-medium text-ink-3">{p.size}</span>
        </span>
        <span className="mt-0.5 block text-sm text-ink-3">{p.note}</span>
      </span>
      <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border-[1.5px]', on ? 'border-cobalt bg-cobalt text-white' : 'border-line-strong')}>
        {on && <Check size={14} strokeWidth={3} />}
      </span>
    </button>
  );
}

function PasswordInput({ id, describedBy, invalid, value, onChange, pw, name }: {
  id: string; describedBy?: string; invalid: boolean; value: string; onChange: (v: string) => void; pw: string; name: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Input
      id={id}
      aria-describedby={describedBy}
      invalid={invalid}
      name={name}
      type={shown ? 'text' : 'password'}
      autoComplete="new-password"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      data-pw={pw}
      trailing={
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}
          className="grid h-8 w-8 place-items-center rounded text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
        >
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      }
    />
  );
}

function ClientCard({ label, role, value, onChange, loginError, passwordError }: {
  label: 'A' | 'B'; role: string; value: ClientState; onChange: (v: ClientState) => void; loginError?: string; passwordError?: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-sunken/60 p-4" data-pw={`client-${label}`}>
      <p className="flex items-center gap-2.5 text-md font-semibold">
        <span className={cn('grid h-8 w-8 place-items-center rounded-md text-sm font-bold', label === 'A' ? 'bg-board text-board-ink' : 'bg-cobalt text-white')}>{label}</span>
        Клиент {label}
        <UserRound size={15} className="text-ink-3" />
      </p>
      <p className="mt-1.5 text-sm text-ink-2">{role}</p>
      <div className="mt-4 space-y-4">
        <Field label="Логин" required error={loginError}>
          {(p) => (
            <Input id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name={`client${label}Login`} autoComplete="off" className="font-mono text-base"
              value={value.login} onChange={(e) => onChange({ ...value, login: e.target.value })} data-pw={`field-client${label}-login`} />
          )}
        </Field>
        <Field label="Пароль" required error={passwordError}>
          {(p) => (
            <PasswordInput id={p.id} describedBy={p.describedBy} invalid={p.invalid} name={`client${label}Password`}
              value={value.password} onChange={(password) => onChange({ ...value, password })} pw={`field-client${label}-password`} />
          )}
        </Field>
      </div>
    </div>
  );
}

export function StepEnv({ form, set, errors }: StepProps) {
  return (
    <div className="space-y-9">
      <Group title="Профили устройств" hint="Агенты пройдут сценарии на каждом выбранном профиле." error={errors.platforms} id="platforms">
        <div className="grid gap-3 sm:grid-cols-2">
          {PROFILES.map((p) => (
            <ProfileCard key={p.id} p={p} on={form.platforms.includes(p.id)} onToggle={() => set({ platforms: toggle(form.platforms, p.id) })} />
          ))}
        </div>
      </Group>

      <Group
        title="Запрашиваемые разрешения"
        hint="Отметьте только то, что действительно нужно: лишние разрешения — частая причина возврата заявки."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {PERMISSIONS.map((perm) => {
            const on = form.permissions.includes(perm);
            return (
              <div key={perm} className={cn('rounded-md border px-3.5 py-3 transition-colors', on ? 'border-cobalt/50 bg-cobalt-soft/40' : 'border-line hover:border-line-strong')}>
                <Checkbox
                  checked={on}
                  onCheckedChange={() => set({ permissions: toggle(form.permissions, perm) })}
                  label={<span className="font-semibold">{PERMISSION_LABEL[perm]}</span>}
                  description={PERMISSION_HINT[perm]}
                  data-pw={`perm-${perm}`}
                />
              </div>
            );
          })}
        </div>
      </Group>

      <Group
        title="Тестовые клиенты"
        hint="Учётные записи песочницы вашего сервиса. Клиентов два, чтобы проверить изоляцию: клиент B не должен видеть данные клиента A."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <ClientCard label="A" role="Создаёт данные: оформляет заказ, заполняет профиль." value={form.clientA}
            onChange={(clientA) => set({ clientA })} loginError={errors.clientALogin} passwordError={errors.clientAPassword} />
          <ClientCard label="B" role="Пытается открыть данные клиента A по ссылке или номеру." value={form.clientB}
            onChange={(clientB) => set({ clientB })} loginError={errors.clientBLogin} passwordError={errors.clientBPassword} />
        </div>
        <Callout tone="info" title="Как мы храним пароли">
          Пароли передаются только на сервер проверки и стираются сразу после прогона. В черновик браузера они не сохраняются.
          Не используйте реальные учётные записи клиентов.
        </Callout>
      </Group>
    </div>
  );
}
