const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../db');
const sms = require('../sms');

const JWT_SECRET = process.env.JWT_SECRET || 'zerno-jwt-secret-2024';

const router = express.Router();
const codes = new Map();

router.post('/otp/send', async (req, res) => {
  const phone = String(req.body.phone || '');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  codes.set(phone, code);
  await sms.send(phone, 'Код входа в Зерно: ' + code);
  res.json({ ok: true, debugCode: code });
});

router.post('/otp/verify', async (req, res) => {
  const phone = String(req.body.phone || '');
  if (codes.get(phone) !== String(req.body.code)) {
    return res.status(401).json({ error: 'Неверный код' });
  }

  const { rows } = await db.query('SELECT id, is_vip FROM users WHERE phone = $1', [phone]);
  const user = rows[0];
  const token = jwt.sign({ uid: user.id, phone }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, userId: user.id, isVip: user.is_vip });
});

// Вход в один тап через BCC: мини-апп берёт клиента из супераппа (identityBridge) и присылает сюда.
// Клиент банка уже вошёл в суперапп, второй раз СМС не нужна.
router.post('/bcc', async (req, res) => {
  const { bankUserId, phoneNumber, firstName } = req.body || {};
  if (!bankUserId || !phoneNumber) return res.status(400).json({ error: 'нет данных клиента' });
  let { rows } = await db.query('SELECT id, is_vip FROM users WHERE bank_user_id = $1 OR phone = $2', [String(bankUserId), String(phoneNumber)]);
  if (!rows[0]) {
    ({ rows } = await db.query('INSERT INTO users (phone, name, bank_user_id) VALUES ($1, $2, $3) RETURNING id, is_vip', [String(phoneNumber), String(firstName || ''), String(bankUserId)]));
  }
  const user = rows[0];
  const token = jwt.sign({ uid: user.id, phone: phoneNumber }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, userId: user.id, isVip: user.is_vip });
});

function requireUser(req, res, next) {
  try {
    const raw = String(req.headers.authorization || '').replace('Bearer ', '');
    req.user = jwt.verify(raw, JWT_SECRET);
    next();
  } catch (e) {
    res.status(401).json({ error: 'unauthorized' });
  }
}

module.exports = { router, requireUser };
