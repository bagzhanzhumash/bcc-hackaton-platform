const express = require('express');

const router = express.Router();

// Превью чека: картинка лежит у фискального оператора
router.get('/preview', async (req, res) => {
  const upstream = await fetch(String(req.query.url));
  res.setHeader('content-type', upstream.headers.get('content-type') || 'application/octet-stream');
  res.send(Buffer.from(await upstream.arrayBuffer()));
});

module.exports = router;
