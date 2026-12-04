import { test, expect } from './fixtures.mjs';
import { P, payments, signIns, paidSum, historyRows, doubleTap } from './steps.mjs';

test('bill-02: Отмечаю блюда и меняю чаевые — сумма пересчитывается', async ({ mini }) => {
  await mini.host({ payment: 'held' });
  const page = await mini.open(P.bill);
  // Сумма «Ваша часть» и сумма на кнопке должны совпадать на каждом шаге.
  const expectTotal = async (text) => {
    await expect(page.getByText(new RegExp(`^\\s*${text} ₸\\s*$`))).toBeVisible();
    await expect(page.getByText(new RegExp(`Оплатить ${text} ₸`))).toBeVisible();
  };
  await expectTotal('7\\s370');

  await page.getByText('Салат «Алматы»', { exact: true }).click();
  await expectTotal('10\\s230');
  await mini.shot('with-salad');

  await page.getByText('15%', { exact: true }).click();
  await expect(page.getByText('Ваша часть с чаевыми 15%')).toBeVisible();
  await expectTotal('10\\s695');

  await page.getByText('0%', { exact: true }).click();
  await expectTotal('9\\s300');
  await mini.shot('no-tips');

  for (const dish of ['Бешбармак', 'Салат «Алматы»', 'Чай с чак-чаком']) await page.getByText(dish, { exact: true }).click();
  await expectTotal('0');
  await mini.shot('nothing-selected');

  // Кнопка неактивна: нажатие ничего не отправляет и результата нет.
  await page.getByText(/Оплатить 0 ₸/).click({ force: true, timeout: 5000 }).catch(() => {});
  await mini.sim.waitForTimeout(2000); // убеждаемся, что запрос так и не ушёл
  expect(await payments(mini)).toHaveLength(0);
  await expect(page.getByText(/Оплачено|Не оплачено/)).toHaveCount(0);
});
