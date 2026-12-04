import { DEMO_PARTNER, type AppCategory, type CreateSubmissionInput, type Permission, type Platform, type SourceType } from '@preflight/shared';

export interface OwnershipState {
  domain: string;
  token: string;
  fileUrl: string;
  dnsRecord: string;
  verified: boolean;
  method?: 'file' | 'dns';
  checkedAt?: string;
}

export interface ClientState {
  login: string;
  password: string;
}

export interface WizardForm {
  appName: string;
  category: AppCategory | '';
  description: string;
  contact: string;
  version: string;
  changelog: string;

  sourceType: SourceType;
  h5Url: string;
  ownership: OwnershipState | null;
  mpaasAppId: string;
  /** mPaaS: пакет найден в консоли (мок). */
  mpaasPackageFound: boolean;

  platforms: Platform[];
  permissions: Permission[];
  clientA: ClientState;
  clientB: ClientState;

  scenarios: string;
  agree: boolean;
}

export const EMPTY_FORM: WizardForm = {
  appName: '',
  category: '',
  description: '',
  contact: '',
  version: '',
  changelog: '',
  sourceType: 'h5',
  h5Url: '',
  ownership: null,
  mpaasAppId: '',
  mpaasPackageFound: false,
  platforms: ['ios', 'android'],
  permissions: [],
  clientA: { login: '', password: '' },
  clientB: { login: '', password: '' },
  scenarios: '',
  agree: false,
};

export const DEMO_SCENARIO = 'Заказать капучино и круассан, оплатить. Открыть историю заказов. Отменить заказ до готовности.';

/** Демо-данные для презентации (Coffee Go 1.0.4). Все значения демонстрационные. */
export const DEMO_FORM: WizardForm = {
  appName: 'Coffee Go',
  category: 'food',
  description: 'Демо-приложение: заказ кофе и выпечки с самовывозом из кофеен Coffee Go. Меню, корзина, оплата через банк и история заказов.',
  contact: 'partner@coffee-go.demo',
  version: '1.0.4',
  changelog: 'Зимнее меню, ускорили оформление заказа, обновили дизайн корзины.',
  sourceType: 'h5',
  h5Url: 'https://coffee-go.demo.bcc.kz',
  ownership: null,
  mpaasAppId: '',
  mpaasPackageFound: false,
  platforms: ['ios', 'android'],
  permissions: ['payment', 'auth', 'geo'],
  clientA: { login: 'demo-a', password: 'demo-a-sandbox' },
  clientB: { login: 'demo-b', password: 'demo-b-sandbox' },
  scenarios: DEMO_SCENARIO,
  agree: false,
};

export type StepId = 'app' | 'source' | 'env' | 'scenarios' | 'review';
export const STEPS: { id: StepId; title: string; description: string }[] = [
  { id: 'app', title: 'Мини-приложение', description: 'Название, версия, контакт' },
  { id: 'source', title: 'Источник', description: 'H5 или mPaaS' },
  { id: 'env', title: 'Окружение', description: 'Профили и тест-клиенты' },
  { id: 'scenarios', title: 'Сценарии', description: 'Что должен сделать клиент' },
  { id: 'review', title: 'Проверка и отправка', description: 'Сводка и согласие' },
];

export type FieldErrors = Partial<Record<string, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Домен из ссылки H5 или null, если ссылка некорректна. */
export function domainOf(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.hostname || null;
  } catch {
    return null;
  }
}

export function validateStep(step: StepId, f: WizardForm): FieldErrors {
  const e: FieldErrors = {};
  if (step === 'app') {
    if (!f.appName.trim()) e.appName = 'Укажите название мини-приложения';
    else if (f.appName.trim().length < 2) e.appName = 'Название слишком короткое';
    if (!f.category) e.category = 'Выберите категорию';
    if (!f.description.trim()) e.description = 'Опишите, что делает мини-приложение';
    else if (f.description.trim().length < 20) e.description = 'Добавьте пару предложений: минимум 20 символов';
    if (!f.contact.trim()) e.contact = 'Укажите email ответственного';
    else if (!EMAIL_RE.test(f.contact.trim())) e.contact = 'Проверьте email: например, name@company.kz';
    if (!f.version.trim()) e.version = 'Укажите версию';
    else if (!VERSION_RE.test(f.version.trim())) e.version = 'Формат версии: 1.0.4';
  }
  if (step === 'source') {
    if (f.sourceType === 'h5') {
      if (!f.h5Url.trim()) e.h5Url = 'Укажите ссылку на тест-стенд';
      else if (!domainOf(f.h5Url)) e.h5Url = 'Ссылка должна начинаться с https:// и содержать домен';
      else if (!f.ownership?.verified) e.ownership = 'Подтвердите владение доменом, чтобы продолжить';
    } else {
      if (!f.mpaasAppId.trim()) e.mpaasAppId = 'Укажите ID мини-приложения из консоли mPaaS';
      else if (!/^[A-Za-z0-9_-]{6,}$/.test(f.mpaasAppId.trim())) e.mpaasAppId = 'ID — латиница и цифры, не короче 6 символов';
      else if (!f.mpaasPackageFound) e.mpaasPackage = 'Найдите пакет в консоли mPaaS, чтобы продолжить';
    }
  }
  if (step === 'env') {
    if (!f.platforms.length) e.platforms = 'Выберите хотя бы один профиль';
    if (!f.clientA.login.trim()) e.clientALogin = 'Укажите логин клиента A';
    if (!f.clientA.password) e.clientAPassword = 'Укажите пароль клиента A';
    if (!f.clientB.login.trim()) e.clientBLogin = 'Укажите логин клиента B';
    if (!f.clientB.password) e.clientBPassword = 'Укажите пароль клиента B';
    if (f.clientA.login.trim() && f.clientA.login.trim() === f.clientB.login.trim()) {
      e.clientBLogin = 'Клиенты должны быть разными: иначе изоляцию не проверить';
    }
  }
  if (step === 'scenarios') {
    if (!f.scenarios.trim()) e.scenarios = 'Опишите хотя бы один сценарий';
    else if (f.scenarios.trim().length < 20) e.scenarios = 'Опишите подробнее: что клиент делает и чем это заканчивается';
  }
  if (step === 'review') {
    if (!f.agree) e.agree = 'Нужно согласие с правилами размещения';
  }
  return e;
}

export function toCreateInput(f: WizardForm): CreateSubmissionInput {
  return {
    appName: f.appName.trim(),
    partnerName: DEMO_PARTNER,
    partnerContact: f.contact.trim(),
    category: (f.category || 'other') as AppCategory,
    description: f.description.trim(),
    sourceType: f.sourceType,
    h5Url: f.sourceType === 'h5' ? f.h5Url.trim() : undefined,
    ownershipToken: f.sourceType === 'h5' ? f.ownership?.token : undefined,
    mpaasAppId: f.sourceType === 'mpaas' ? f.mpaasAppId.trim() : undefined,
    version: f.version.trim(),
    changelog: f.changelog.trim() || undefined,
    platforms: f.platforms,
    permissions: f.permissions,
    testClients: [
      { label: 'A', login: f.clientA.login.trim(), password: f.clientA.password },
      { label: 'B', login: f.clientB.login.trim(), password: f.clientB.password },
    ],
    scenarios: f.scenarios.trim(),
  };
}

/** Черновик без паролей: пароли не пишем в браузер, они уходят только на бэкенд. */
export function toDraft(f: WizardForm): WizardForm {
  return { ...f, clientA: { ...f.clientA, password: '' }, clientB: { ...f.clientB, password: '' }, agree: false };
}

export function hasMeaningfulInput(f: WizardForm): boolean {
  return Boolean(f.appName || f.description || f.contact || f.h5Url || f.mpaasAppId || f.scenarios || f.clientA.login);
}
