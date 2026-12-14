'use strict';
const crypto = require('node:crypto');
const { verifyMessage } = require('ethers');

/** Short-lived, single-use challenges. Mongo-backed when configured; memory is dev only. */
function createWalletAuth({ origins, secret, production }) {
  if (production && (!secret || secret.length < 32)) throw new Error('AUTH_SECRET must contain at least 32 characters in production');
  const key = secret || crypto.randomBytes(32).toString('hex');
  const challenges = new Map();
  let Challenge = null;
  const b64 = value => Buffer.from(value).toString('base64url');
  function mac(payload) { return crypto.createHmac('sha256', key).update(payload).digest('base64url'); }
  function token(address) {
    const payload = b64(JSON.stringify({ address, exp: Date.now() + 12 * 60 * 60 * 1000 }));
    return `${payload}.${mac(payload)}`;
  }
  // A separate, domain-separated token can only read Telegram link status.
  // It cannot authenticate any wallet write or access saved squads.
  function issueTelegramStatusToken(address) {
    if (!/^0x[a-f0-9]{40}$/.test(address)) throw Error('Invalid wallet address');
    const payload = b64(JSON.stringify({ address, scope: 'telegram-status', exp: Date.now() + 12 * 60 * 60 * 1000 }));
    return `${payload}.${mac(`telegram-status:${payload}`)}`;
  }
  function authenticateTelegramStatus(req, res, next) {
    try {
      const value = (req.get('authorization') || '').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
      if (!value) throw Error('missing token');
      const [payload, sig] = value.split('.');
      const a = Buffer.from(sig), b = Buffer.from(mac(`telegram-status:${payload}`));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw Error('bad token');
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (parsed.scope !== 'telegram-status' || !/^0x[a-f0-9]{40}$/.test(parsed.address) || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) throw Error('expired token');
      req.walletAddress = parsed.address;
      next();
    } catch { res.status(401).json({ error: 'Telegram status authorization required or expired' }); }
  }
  function authenticate(req, res, next) {
    try {
      const value = (req.get('authorization') || '').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
      if (!value) throw Error('missing token');
      const [payload, sig] = value.split('.');
      const a = Buffer.from(sig), b = Buffer.from(mac(payload));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw Error('bad token');
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (!/^0x[a-f0-9]{40}$/.test(parsed.address) || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) throw Error('expired token');
      req.walletAddress = parsed.address;
      next();
    } catch { res.status(401).json({ error: 'Wallet authentication required or expired' }); }
  }
  async function challenge(req, res) {
    try {
      const address = String(req.body?.address || '').toLowerCase();
      const origin = req.get('origin');
      if (!/^0x[a-f0-9]{40}$/.test(address) || !origin || !origins.includes(origin)) return res.status(400).json({ error: 'Invalid wallet or origin' });
      const nonce = crypto.randomBytes(24).toString('hex');
      const expires = Date.now() + 5 * 60 * 1000;
      const message = `VEILBORN wallet authentication\n\nOrigin: ${origin}\nWallet: ${address}\nChain ID: 11155111\nNonce: ${nonce}\nExpires: ${new Date(expires).toISOString()}\n\nThis signature does not authorize a transaction.`;
      const record = { nonce, address, origin, message, expires, expiresAt: new Date(expires) };
      if (Challenge) await Challenge.create(record); else { for (const [k, v] of challenges) if (v.expires <= Date.now()) challenges.delete(k); challenges.set(nonce, record); }
      res.json({ nonce, message, expires });
    } catch { res.status(500).json({ error: 'Could not issue authentication challenge' }); }
  }
  async function verify(req, res) {
    try {
      const { nonce, signature } = req.body || {};
      const origin = req.get('origin');
      if (typeof nonce !== 'string' || !/^[a-f0-9]{48}$/.test(nonce) || typeof signature !== 'string' || !origin || !origins.includes(origin)) return res.status(400).json({ error: 'Invalid authentication request' });
      const record = Challenge ? await Challenge.findOne({ nonce }).lean() : challenges.get(nonce);
      if (!record || record.expires <= Date.now() || record.origin !== origin) return res.status(401).json({ error: 'Challenge expired or invalid' });
      if (verifyMessage(record.message, signature).toLowerCase() !== record.address) return res.status(401).json({ error: 'Invalid signature' });
      if (Challenge) {
        const consumed = await Challenge.findOneAndDelete({ nonce, expires: { $gt: Date.now() } });
        if (!consumed) return res.status(401).json({ error: 'Challenge already used' });
      } else {
        if (!challenges.delete(nonce)) return res.status(401).json({ error: 'Challenge already used' });
      }
      res.json({ token: token(record.address), address: record.address, expiresIn: 43200 });
    } catch { res.status(401).json({ error: 'Invalid signature or challenge' }); }
  }
  return { challenge, verify, authenticate, issueTelegramStatusToken, authenticateTelegramStatus, setModel(model) { Challenge = model; } };
}
module.exports = { createWalletAuth };
