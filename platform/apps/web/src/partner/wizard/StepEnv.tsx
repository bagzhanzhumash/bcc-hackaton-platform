import { Alert, Checkbox, Input } from 'bcc-design';
import { PERMISSION_LABEL, type Permission, type Platform } from '@preflight/shared';
import { IconPhone, IconUser } from '../../components';
import { PERMISSION_HINT } from '../labels';
import type { ClientState, FieldErrors, WizardForm } from './form';
import { ChoiceCard, FieldGroup, StepIntro } from './ui';

const PROFILES: { id: Platform; title: string; size: string; note: string }[] = [
  { id: 'ios', title: 'iOS', size: '390×844', note: 'iPhone 14/15, Safari WebView' },
  { id: 'android', title: 'Android', size: '360×800', note: 'Типичный Android, Chrome WebView' },
];

const PERMISSIONS = Object.keys(PERMISSION_LABEL) as Permission[];

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function ClientCard({
  label,
  role,
  value,
  onChange,
  loginError,
  passwordError,
}: {
  label: 'A' | 'B';
  role: string;
  value: ClientState;
  onChange: (v: ClientState) => void;
  loginError?: string;
  passwordError?: string;
}) {
  return (
    <div className="pp-client" data-pw={`client-${label}`}>
      <p className="pp-client__title">
        <span className="pp-client__badge"><IconUser size={16} /></span>
        Клиент {label}
      </p>
      <p className="pp-client__role">{role}</p>
      <Input
        label="Логин"
        name={`client${label}Login`}
        value={value.login}
        onChange={(_, { value: login }) => onChange({ ...value, login })}
        error={loginError}
        autoComplete="off"
        preserveCaptionSpace
        fullWidth
        data-pw={`field-client${label}-login`}
      />
      <Input
        label="Пароль"
        name={`client${label}Password`}
        type="password"
        value={value.password}
        onChange={(_, { value: password }) => onChange({ ...value, password })}
        error={passwordError}
        autoComplete="new-password"
        preserveCaptionSpace
        fullWidth
        data-pw={`field-client${label}-password`}
      />
    </div>
  );
}

export function StepEnv({ form, set, errors }: { form: WizardForm; set: (patch: Partial<WizardForm>) => void; errors: FieldErrors }) {
  return (
    <div className="pp-step">
      <StepIntro title="Окружение проверки" text="На каких устройствах проверять, к чему приложению нужен доступ и под какими тестовыми клиентами входить." />

      <FieldGroup label="Профили устройств" hint="Агенты пройдут сценарии на каждом выбранном профиле." error={errors.platforms} id="platforms">
        <div className="pp-grid-2">
          {PROFILES.map((p) => {
            const on = form.platforms.includes(p.id);
            return (
              <ChoiceCard
                key={p.id}
                selected={on}
                onSelect={() => set({ platforms: toggle(form.platforms, p.id) })}
                control={<Checkbox checked={on} onChange={() => set({ platforms: toggle(form.platforms, p.id) })} aria-label={p.title} />}
                title={<><IconPhone size={18} /> {p.title} · {p.size}</>}
                description={p.note}
                pw={`profile-${p.id}`}
              />
            );
          })}
        </div>
      </FieldGroup>

      <FieldGroup
        label="Запрашиваемые разрешения"
        hint="Отметьте только то, что действительно нужно: лишние разрешения — частая причина возврата заявки."
      >
        <div className="pp-perms">
          {PERMISSIONS.map((perm) => (
            <div key={perm} className={`pp-perm ${form.permissions.includes(perm) ? 'pp-perm--on' : ''}`}>
              <Checkbox
                checked={form.permissions.includes(perm)}
                onChange={() => set({ permissions: toggle(form.permissions, perm) })}
                label={PERMISSION_LABEL[perm]}
                hint={PERMISSION_HINT[perm]}
                data-pw={`perm-${perm}`}
              />
            </div>
          ))}
        </div>
      </FieldGroup>

      <FieldGroup
        label="Тестовые клиенты"
        hint="Учётные записи песочницы вашего сервиса. Клиентов два, чтобы проверить изоляцию: клиент B не должен видеть данные клиента A."
      >
        <div className="pp-grid-2 pp-grid-2--top">
          <ClientCard
            label="A"
            role="Создаёт данные: оформляет заказ, заполняет профиль."
            value={form.clientA}
            onChange={(clientA) => set({ clientA })}
            loginError={errors.clientALogin}
            passwordError={errors.clientAPassword}
          />
          <ClientCard
            label="B"
            role="Пытается открыть данные клиента A по ссылке или номеру."
            value={form.clientB}
            onChange={(clientB) => set({ clientB })}
            loginError={errors.clientBLogin}
            passwordError={errors.clientBPassword}
          />
        </div>
        <Alert autoCloseDelay={null} variant="info" title="Как мы храним пароли" fullWidth disableTruncate>
          Пароли передаются только на сервер проверки и стираются сразу после прогона. В черновик браузера они не сохраняются.
          Не используйте реальные учётные записи клиентов.
        </Alert>
      </FieldGroup>
    </div>
  );
}
