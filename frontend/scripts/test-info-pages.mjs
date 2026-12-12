import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { InfoPage } = await server.ssrLoadModule('/src/components/InfoPages.tsx');
  const render = page => renderToStaticMarkup(React.createElement(InfoPage, { page }));
  const guide = render('guide');
  assert.match(guide, /TOURNAMENTS &amp; PRIZES/);
  assert.match(guide, /100 cSHARD stake per player/);
  assert.match(guide, /Registration closes at the registration deadline/);
  assert.match(guide, /back up your private reveal secret/);
  assert.match(guide, /originals burn only on verified success/i);
  assert.match(guide, /IN FORGE/);
  assert.match(guide, /VERIFY EVERY FIGHT ON-CHAIN/);
  assert.match(guide, /Decrypt &amp; verify result/);
  assert.match(guide, /Find a Fight/);
  assert.match(guide, /pot transfers are computed during the fight/i);
  const protocol = render('protocol');
  assert.match(protocol, /HOW PRIZES ARE PROTECTED/);
  assert.match(protocol, /VERIFYING EVERY FIGHT/);
  assert.match(protocol, /verifyBattleResult/);
  assert.match(protocol, /reveals the result, not fighter stats/);
  assert.match(protocol, /do not provide anonymous matchmaking|does not provide anonymous matchmaking/i);
  const { getContractsForChain } = await server.ssrLoadModule('/src/contracts/index.ts');
  assert.ok(protocol.includes(getContractsForChain().veilPrizeTournamentV3Address));
  assert.match(protocol, /winner payouts have not yet been verified/i);
  const combatants = render('combatants');
  assert.equal((combatants.match(/<article /g) || []).length, 10);
  for (const page of [guide, protocol, combatants]) assert.match(page, /favicon\.svg/);
  assert.match(combatants, /not separate on-chain combat effects/);
  console.log('Guide, protocol and combatant information pages passed.');
} finally {
  await server.close();
}
