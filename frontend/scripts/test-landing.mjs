import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
try {
 const {LandingExperience}=await server.ssrLoadModule('/src/components/LandingExperience.tsx');
 const {starterFaucetStatus}=await server.ssrLoadModule('/src/lib/faucet.ts');
 assert.equal(starterFaucetStatus('one-per-wallet',null,0).disabled,true);
 assert.equal(starterFaucetStatus('one-per-wallet',0,0).disabled,false);
 assert.equal(starterFaucetStatus('one-per-wallet',123,0).claimed,true);
 assert.equal(starterFaucetStatus('one-per-wallet',123,0).disabled,true);
 assert.equal(starterFaucetStatus(undefined,123,1800).disabled,true);
 assert.equal(starterFaucetStatus(undefined,123,0).disabled,false);
 const html=renderToStaticMarkup(React.createElement(LandingExperience,{onConnect(){},onPreview(){}}));
 for(const term of ['From whisper to war','Sealed by default','Illustration only; no decryption request is sent','Meet the combatants','Tournaments','Connect wallet','HOW TO PLAY','Ronin-9','Spark','Valkyrie','Kai']) assert.ok(html.includes(term),term);
 assert.match(html,/href="\/guide"/);assert.match(html,/href="\/protocol"/);assert.match(html,/href="\/combatants"/);
 assert.doesNotMatch(html,/Next open bracket|0x8f|Season I|No real assets/);
 console.log('Landing sections render real roster and clearly labeled privacy illustration without fake live data.');
} finally { await server.close(); }
