const express = require('express');
const db = require('../db');

const router = express.Router();

router.post('/promo', async (req, res) => {
  const code = String(req.body.code || '').toUpperCase();
  const { rows } = await db.query('SELECT id, percent, used FROM promo_codes WHERE code = $1', [code]);
  const promo = rows[0];
  if (!promo || promo.used) {
    return res.status(400).json({ error: 'Промокод недействителен' });
  }

  await db.query('INSERT INTO promo_activations (promo_id, user_id) VALUES ($1, $2)', [promo.id, req.user.uid]);
  await db.query('UPDATE promo_codes SET used = true WHERE id = $1', [promo.id]);
  res.json({ percent: promo.percent });
});

router.post('/redeem', async (req, res) => {
  const points = Number(req.body.points);
  const { rows } = await db.query('SELECT bonus FROM users WHERE id = $1', [req.user.uid]);
  if (rows[0].bonus < points) {
    return res.status(400).json({ error: 'Недостаточно бонусов' });
  }

  await db.query('UPDATE users SET bonus = bonus - $1 WHERE id = $2', [points, req.user.uid]);
  res.json({ ok: true, discount: points });
});

module.exports = router;
