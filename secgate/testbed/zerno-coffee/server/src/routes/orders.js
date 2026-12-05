const express = require('express');
const crypto = require('crypto');
const db = require('../db');

const router = express.Router();

router.post('/', async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  const amount = Number(req.body.amount);
  const cashbackRate = req.body.isVip ? 0.1 : 0.03;
  const tradeNo = 'ZRN' + crypto.randomBytes(6).toString('hex');

  const { rows } = await db.query(
    'INSERT INTO orders (user_id, items, amount, cashback, trade_no, status) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [req.user.uid, JSON.stringify(items), amount, Math.round(amount * cashbackRate), tradeNo, 'new']
  );
  res.json({ orderId: rows[0].id, tradeNo });
});

// Поиск заказов по телефону для операторов кофейни
router.get('/search', async (req, res) => {
  const phone = req.query.phone;
  const { rows } = await db.query(
    "SELECT o.* FROM orders o JOIN users u ON u.id = o.user_id WHERE u.phone = '" + phone + "'"
  );
  res.json(rows);
});

// Мини-апп сообщает, что my.tradePay прошёл успешно, — отдаём заказ и начисляем кешбэк
router.post('/:id/confirm', async (req, res) => {
  if (req.body.paid !== true) return res.status(400).json({ error: 'оплата не прошла' });
  const { rows } = await db.query(
    "UPDATE orders SET status = 'paid' WHERE id = $1 AND user_id = $2 RETURNING cashback",
    [req.params.id, req.user.uid]
  );
  if (!rows[0]) return res.status(404).json({ error: 'not found' });
  await db.query('UPDATE users SET bonus = bonus + $1 WHERE id = $2', [rows[0].cashback, req.user.uid]);
  res.json({ ok: true, status: 'paid' });
});

router.get('/:id', async (req, res) => {
  const { rows } = await db.query('SELECT * FROM orders WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'not found' });
  res.json(rows[0]);
});

module.exports = router;
