import { Check, Plus } from 'lucide-react';
import { PERMISSION_LABEL, SERVICE_LABEL, type Permission } from '@preflight/shared';
import { Field, SERVICE_ICON, Textarea, cn, countLabel } from '../../components';
import type { StepProps } from './StepApp';

const EXAMPLES: { chip: string; text: string }[] = [
  { chip: 'Заказ и оплата', text: 'Выбрать товар, добавить в корзину и оплатить.' },
  { chip: 'Отмена заказа', text: 'Отменить заказ до готовности и проверить возврат денег.' },
  { chip: 'История заказов', text: 'Открыть историю заказов и повторить прошлый заказ.' },
  { chip: 'Вход через банк', text: 'Войти через BCC и проверить, что имя и телефон подставились.' },
  { chip: 'Ближайшая точка', text: 'Найти ближайшую точку на карте и построить маршрут.' },
  { chip: 'Поделиться', text: 'Поделиться ссылкой на товар с другом.' },
];

const BRIDGE_PERMS: Permission[] = ['payment', 'auth', 'geo', 'files', 'share', 'camera'];

export function StepScenarios({ form, set, errors }: StepProps) {
  const insert = (text: string) => {
    if (form.scenarios.includes(text)) return;
    const base = form.scenarios.trimEnd();
    set({ scenarios: base ? `${base}\n${text}` : text });
  };

  const lines = form.scenarios.split('\n').map((l) => l.trim()).filter(Boolean).length;
  const bridges = form.permissions.filter((p) => BRIDGE_PERMS.includes(p)).map((p) => PERMISSION_LABEL[p].toLowerCase());
  const profiles = [
    form.platforms.includes('ios') && 'iOS 390×844',
    form.platforms.includes('android') && 'Android 360×800',
  ].filter(Boolean).join(' и ');

  const security = [
    'Секреты и персональные данные в бандле и журналах',
    'Сетевой трафик: куда и какие данные уходят',
    'Изоляция клиентов: клиент B не видит данные клиента A',
    form.permissions.length
      ? `Разрешения: нужны ли ${form.permissions.map((p) => PERMISSION_LABEL[p].toLowerCase()).join(', ')}`
      : 'Разрешения: приложение не просит лишнего',
  ];
  const qa = [
    bridges.length ? `Мосты (${bridges.join(', ')}) со всеми исходами: успех, отказ, таймаут` : 'Мосты супераппа со всеми исходами: успех, отказ, таймаут',
    'Рой из 5 агентов-персон проходит ваши сценарии',
    profiles ? `Профили: ${profiles}` : 'Профили устройств — выберите на прошлом шаге',
    'Тёмная тема и читаемость',
    'Кнопка «назад» не теряет данные',
  ];

  return (
    <div className="space-y-7">
      <Field
        label="Сценарии словами"
        required
        error={errors.scenarios}
        hint="Каждый сценарий — с новой строки. Пишите так, как объяснили бы тестировщику."
        aside={<span className="tabular">{lines ? `${countLabel(lines, ['сценарий', 'сценария', 'сценариев'])}, ` : ''}{form.scenarios.length}/2000</span>}
      >
        {(p) => (
          <Textarea
            id={p.id} aria-describedby={p.describedBy} invalid={p.invalid} name="scenarios" rows={6} maxLength={2000}
            placeholder="Например: заказать капучино и круассан, оплатить. Открыть историю заказов."
            value={form.scenarios} onChange={(e) => set({ scenarios: e.target.value })} data-pw="field-scenarios"
          />
        )}
      </Field>

      <div>
        <p className="section-label">Добавить пример</p>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => {
            const added = form.scenarios.includes(ex.text);
            return (
              <button
                key={ex.chip}
                type="button"
                onClick={() => insert(ex.text)}
                aria-pressed={added}
                title={ex.text}
                data-pw={`example-${ex.chip}`}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-sm border px-3 text-sm font-medium transition-colors',
                  added ? 'border-ok/40 bg-ok-soft text-ok-ink' : 'border-line-strong bg-surface text-ink-2 hover:border-cobalt hover:text-cobalt-ink',
                )}
              >
                {added ? <Check size={14} strokeWidth={2.5} /> : <Plus size={14} />}
                {ex.chip}
              </button>
            );
          })}
        </div>
      </div>

      <section className="rounded-lg bg-board p-5 text-board-ink" aria-label="Что будет проверено">
        <h3 className="text-lg font-semibold text-white">Что будет проверено</h3>
        <p className="mt-0.5 text-sm text-board-mute">Список собран по вашим ответам: профилям, разрешениям и сценариям.</p>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {([['security', security], ['qa', qa]] as const).map(([svc, items]) => (
            <div key={svc} className="rounded-md bg-board-2 p-4 ring-1 ring-inset ring-white/[0.06]">
              <p className="flex items-center gap-2 text-base font-semibold text-white">
                <span className="text-beacon">{SERVICE_ICON[svc](17)}</span>
                {SERVICE_LABEL[svc]}
              </p>
              <ul className="mt-3 space-y-2">
                {items.map((t) => (
                  <li key={t} className="flex gap-2.5 text-sm text-board-ink">
                    <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
