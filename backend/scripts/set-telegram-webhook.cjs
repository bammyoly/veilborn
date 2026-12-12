'use strict';
// Set variables in your shell, not on the command line. Never log the token.
(async () => {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_WEBHOOK_URL: url } = process.env;
  if (!token || !secret || !url) throw Error('Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and TELEGRAM_WEBHOOK_URL in the environment.');
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) throw Error('Webhook secret must be 1-256 letters, digits, underscores or hyphens.');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/api/telegram/webhook') throw Error('Webhook URL must be https and end in /api/telegram/webhook.');
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({url,secret_token:secret,allowed_updates:['message']}) });
  const body = await response.json();
  if (!response.ok || !body.ok) throw Error(`Telegram rejected webhook (HTTP ${response.status}); check bot settings.`);
  console.log('Telegram webhook registered.');
})().catch(err => { console.error(err.message); process.exitCode=1; });
