import { test, expect } from './fixtures.mjs';
import { P, backTo, expectNoSideScroll, tapInList } from './steps.mjs';

const TOOLS = [
  'Платёжная шторка', 'Профиль клиента', 'Поделиться', 'Настройки доступа',
  'Ответ модели', 'Голосовой ввод', 'Звук и озвучка', 'Ответ по кусочкам',
  'QR-сканер', 'Камера и галерея', 'Видео', 'Документ с телефона', 'Открыть PDF', 'Просмотр картинок',
  'Картинка из проекта', 'Картинка по ссылке', 'Фото → превью → отправка',
  'Контакт из книги', 'Звонок', 'Геопозиция',
  'Буфер обмена', 'Вибрация', 'Выбор даты', 'Меню действий', 'Не гасить экран',
  'Хранилище', 'Общее состояние', 'Свой бэкенд', 'Загрузка файла', 'Скачивание файла', 'Состояние сети',
  'Диагностика'
];

test('nav-05: В «Инструментах» открываю карточку каждого инструмента и возвращаюсь', async ({ mini }) => {
  const home = await mini.page(P.home);
  await home.getByText('Платформа, AI и телефон').click();
  const list = await mini.page(P.tools);
  await expectNoSideScroll(mini, P.tools);
  await mini.shot('tools');

  for (const title of TOOLS) {
    await tapInList(list.getByText(title, { exact: true }));
    const card = await mini.page(P.tool);
    for (const section of ['Для каких задач', 'Как вызвать', 'Где в коде']) await expect(card.getByText(section, { exact: true })).toBeVisible();
    await expectNoSideScroll(mini, P.tool);
    if (title === 'Платёжная шторка' || title === 'Диагностика') await mini.shot(title === 'Диагностика' ? 'card-last' : 'card-first');
    await backTo(mini, P.tools);
  }
  await expect(list.getByText('Диагностика', { exact: true })).toBeVisible();
});
