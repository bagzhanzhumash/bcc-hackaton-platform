// Отправка СМС через шлюз провайдера

async function send(phone, text) {
  const res = await fetch(process.env.SMS_GATEWAY_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.SMS_GATEWAY_TOKEN },
    body: JSON.stringify({ to: phone, text })
  });
  if (!res.ok) throw new Error('sms gateway ' + res.status);
}

module.exports = { send };
