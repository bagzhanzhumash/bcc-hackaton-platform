const express = require('express');
const auth = require('./routes/auth');
const orders = require('./routes/orders');
const pay = require('./routes/pay');
const loyalty = require('./routes/loyalty');
const receipt = require('./routes/receipt');

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization, x-partner-id, x-partner-secret');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use('/api/auth', auth.router);
app.use('/api/orders', auth.requireUser, orders);
app.use('/api/pay', pay);
app.use('/api/loyalty', auth.requireUser, loyalty);
app.use('/api/receipt', receipt);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message, stack: err.stack });
});

app.listen(process.env.PORT || 8080, () => console.log('zerno api started'));
