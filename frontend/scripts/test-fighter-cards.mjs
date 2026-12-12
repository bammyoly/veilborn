// Lightweight server-render regression: presentation only; no wallet or chain calls.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { FighterCard } = await server.ssrLoadModule('/src/components/FighterCard.tsx');
  const { unpackFighter, FIGHTER_ROSTER } = await server.ssrLoadModule('/src/contracts/index.ts');
  assert.deepEqual(FIGHTER_ROSTER.map(f => f.name), ['Ronin-9', 'Ember', 'Goliath', 'Spark', 'Shadow', 'Valkyrie', 'Orion', 'Nightshade', 'Ironclad', 'Kai']);
  assert.match(FIGHTER_ROSTER[2].image, /new-2-goliath\.jpg$/);
  assert.match(FIGHTER_ROSTER[5].image, /new-5-valkyrie\.jpg$/);
  assert.equal(unpackFighter(1n << 6n).name, 'Ironclad');
  assert.equal(unpackFighter((1n << 6n) | 1n).name, 'Kai');
  for (const fighter of FIGHTER_ROSTER) { assert.doesNotMatch(fighter.abilityTrigger + fighter.abilityDescription, /\+25%|\+12\.5%|unbreakable guard/i); }
  for (const rarity of [1, 2, 3, 4]) {
    const fighter = { id: 123, owner: '0x0', burned: false, handle: `0x${'1'.repeat(64)}`, decrypted: unpackFighter(6n | (BigInt(rarity) << 3n) | (40n << 8n) | (42n << 24n) | (44n << 40n)) };
    const html = renderToStaticMarkup(React.createElement(FighterCard, { fighter, compact: true }));
    assert.match(html, /fighter-card-frame/); assert.match(html, /fighter-card-portrait/);
    assert.match(html, />Orion<\/h3>/); assert.doesNotMatch(html, /Ironbreaker/);
    assert.match(html, new RegExp(['','card-tier-bronze','card-tier-silver','card-tier-gold','card-tier-diamond'][rarity]));
  }
  const fused = { id: 11, owner: '0x0', burned: false, handle: `0x${'1'.repeat(64)}`, decrypted: unpackFighter(6n | (1n << 3n) | (40n << 8n) | (42n << 24n) | (44n << 40n) | (3n << 56n)) };
  const fusedHtml=renderToStaticMarkup(React.createElement(FighterCard,{fighter:fused,compact:true}));
  assert.match(fusedHtml,/3 original fighters combined/);assert.match(fusedHtml,/card-tier-bronze/);
  const sealed = renderToStaticMarkup(React.createElement(FighterCard, { fighter: { id: 2, owner: '0x0', burned: false, handle: `0x${'1'.repeat(64)}` } }));
  assert.match(sealed, /VEIL-BOUND WARRIOR/); assert.doesNotMatch(sealed, /new-2-goliath|fighter-card-portrait/);
  console.log('Fighter card render tests passed for all rarities and sealed cards.');
} finally { await server.close(); }
