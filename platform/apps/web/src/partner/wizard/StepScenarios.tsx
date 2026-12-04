import { Chip, Textarea } from 'bcc-design';
import { PERMISSION_LABEL, type Permission } from '@preflight/shared';
import { IconChecklist, IconCheckCircle, IconShield } from '../../components';
import type { FieldErrors, WizardForm } from './form';
import { StepIntro } from './ui';

const EXAMPLES: { chip: string; text: string }[] = [
  { chip: 'Заказ и оплата', text: 'Выбрать товар, добавить в корзину и оплатить.' },
  { chip: 'Отмена заказа', text: 'Отменить заказ до готовности и проверить возврат денег.' },
  { chip: 'История заказов', text: 'Открыть историю заказов и повторить прошлый заказ.' },
  { chip: 'Вход через банк', text: 'Войти через BCC и проверить, что имя и телефон подставились.' },
  { chip: 'Ближайшая точка', text: 'Найти ближайшую точку на карте и построить маршрут.' },
  { chip: 'Поделиться', text: 'Поделиться ссылкой на товар с другом.' },
];

const BRIDGE_PERMS: Permission[] = ['payment', 'auth', 'geo', 'files', 'share', 'camera'];

export function StepScenarios({ form, set, errors }: { form: WizardForm; set: (patch: Partial<WizardForm>) => void; errors: FieldErrors }) {
  const insert = (text: string) => {
    if (form.scenarios.includes(text)) return;
    const base = form.scenarios.trimEnd();
    set({ scenarios: base ? `${base}\n${text}` : text });
  };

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
    <div className="pp-step">
      <StepIntro
        title="Сценарии проверки"
        text="Опишите словами, что должен сделать клиент. Агенты-персоны пройдут эти сценарии на каждом профиле — так, как сделал бы живой человек."
      />
      <Textarea
        label="Сценарии словами"
        labelType="outer"
        name="scenarios"
        value={form.scenarios}
        onChange={(_, { value }) => set({ scenarios: value })}
        error={errors.scenarios}
        hint={errors.scenarios ? undefined : 'Каждый сценарий — с новой строки. Пишите так, как объяснили бы тестировщику.'}
        placeholder="Например: заказать капучино и круассан, оплатить. Открыть историю заказов."
        rows={6}
        maxLength={2000}
        showLettersLimit
        fullWidth
        data-pw="field-scenarios"
      />
      <div>
        <p className="pf-section-label">Добавить пример</p>
        <div className="pp-chips">
          {EXAMPLES.map((ex) => (
            <Chip
              key={ex.chip}
              size="s"
              clickable
              variant={form.scenarios.includes(ex.text) ? 'active' : 'inactive'}
              onClick={() => insert(ex.text)}
              data-pw={`example-${ex.chip}`}
            >
              {ex.chip}
            </Chip>
          ))}
        </div>
      </div>

      <section className="pp-will-check" aria-label="Что будет проверено">
        <h3 className="pp-will-check__title">Что будет проверено</h3>
        <div className="pp-grid-2 pp-grid-2--top">
          <div>
            <p className="pp-will-check__svc"><IconShield size={18} />Безопасность (ИБ)</p>
            <ul className="pp-checklist">
              {security.map((t) => <li key={t}><IconCheckCircle size={16} />{t}</li>)}
            </ul>
          </div>
          <div>
            <p className="pp-will-check__svc"><IconChecklist size={18} />Работоспособность (QA)</p>
            <ul className="pp-checklist">
              {qa.map((t) => <li key={t}><IconCheckCircle size={16} />{t}</li>)}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
