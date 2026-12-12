import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {Simulate} from 'react-dom/test-utils';
import {createServer} from 'vite';
const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://veilborn.test'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.navigator=dom.window.navigator;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
const root=createRoot(document.getElementById('root'));const flush=()=>new Promise(r=>setTimeout(r,0));
try{
  const {BattleRecovery}=await server.ssrLoadModule('/src/components/BattleRecovery.tsx');const {sepoliaPublicClient:client}=await server.ssrLoadModule('/src/lib/zama.ts');
  const old={read:client.readContract,receipt:client.waitForTransactionReceipt};
  const account='0x0000000000000000000000000000000000000001',defender='0x0000000000000000000000000000000000000002',arena='0x0000000000000000000000000000000000000003',handle='0x'+'1'.repeat(64),hash='0x'+'2'.repeat(64);
  let battle=[account,defender,0,1,true,false,0,handle],writes=[],refreshes=0;
  client.readContract=async()=>battle;client.waitForTransactionReceipt=async()=>({status:'success',logs:[]});
  const props={arena,account,wallet:{writeContract:async args=>{writes.push(args);return hash;}},sdk:{decryption:{decryptPublicValues:async()=>({clearValues:{[handle]:24n},decryptionProof:'0x12'})}},enabled:true,refresh:async()=>{refreshes++;}};
  await act(async()=>{root.render(React.createElement(BattleRecovery,props));await flush();});
  const input=document.querySelector('input');
  await act(async()=>{input.value='23';Simulate.change(input,{target:{value:'23'}});await flush();});
  const click=async()=>act(async()=>{document.querySelector('button').dispatchEvent(new window.MouseEvent('click',{bubbles:true}));await flush();});
  await click();assert.equal(writes.length,1);assert.equal(writes[0].functionName,'verifyBattleResult');assert.match(document.body.textContent,/You won/);assert.match(document.body.textContent,/processed during the fight/);assert.equal(refreshes,1);
  battle=[account,defender,0,1,true,true,16,handle];await click();assert.equal(writes.length,1);assert.match(document.body.textContent,/You lost/);assert.equal(refreshes,2);
  battle=[account,defender,0,1,true,true,0,handle];await click();assert.match(document.body.textContent,/unfunded/);assert.equal(writes.length,1);
  client.readContract=old.read;client.waitForTransactionReceipt=old.receipt;console.log('Battle recovery verifies once, reports wins, losses, and unfunded battles without claiming the pot twice.');
}finally{await act(async()=>root.unmount());await server.close();dom.window.close();}
