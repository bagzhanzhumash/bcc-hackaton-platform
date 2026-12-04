import type { AppCategory, Permission, SourceType, StatusEvent } from '@preflight/shared';

export const CATEGORY_LABEL: Record<AppCategory, string> = {
  food: 'Еда и напитки',
  shopping: 'Покупки',
  travel: 'Путешествия',
  services: 'Услуги',
  entertainment: 'Развлечения',
  finance: 'Финансы',
  other: 'Другое',
};

export const SOURCE_LABEL: Record<SourceType, string> = { h5: 'H5', mpaas: 'mPaaS' };

/** Что даёт каждое разрешение — языком партнёра. */
export const PERMISSION_HINT: Record<Permission, string> = {
  payment: 'Оплата через банк. Проверим все исходы: успех, отказ, таймаут и отмену.',
  auth: 'Имя и телефон клиента после его согласия, без повторного ввода.',
  geo: 'Текущее местоположение, например для поиска ближайшей точки.',
  files: 'Выбор и загрузка файлов и документов с устройства.',
  share: 'Отправка ссылки через системное меню «Поделиться».',
  camera: 'Съёмка фото или сканирование QR-кодов.',
  notifications: 'Push-уведомления клиенту от имени мини-приложения.',
};

export const ACTOR_LABEL: Record<StatusEvent['actor'], string> = {
  partner: 'Вы',
  reviewer: 'Проверяющий банка',
  system: 'Платформа',
};

/** Контакт поддержки партнёров (демонстрационный). */
export const PARTNER_SUPPORT_EMAIL = 'partners@preflight.demo.bcc.kz';
