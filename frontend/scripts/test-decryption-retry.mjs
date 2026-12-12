import assert from 'node:assert/strict';import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
try{
 const {decryptWithAclRetry,revealFighterWord}=await server.ssrLoadModule('/src/lib/decryption.ts');
 const account='0x0000000000000000000000000000000000000001',contract='0x0000000000000000000000000000000000000002',handle='0x'+'1'.repeat(64),input={encryptedValue:handle,contractAddress:contract};
 let tries=0,forgot=0,waits=0;const wait=async()=>{waits++};
 let sdk={decryptValues:async()=>({[handle]:++tries===1?0n:8n})};
 const v=await revealFighterWord(sdk,handle,contract,account,{wait,forget:async()=>{forgot++}});assert.equal(v,8n);assert.equal(tries,2);assert.equal(forgot,1);assert.equal(waits,1);
 tries=0;forgot=0;sdk={decryptValues:async()=>{tries++;return {[handle]:0n}}};await assert.rejects(()=>revealFighterWord(sdk,handle,contract,account,{wait,forget:async()=>{forgot++}}),/taking longer/);assert.equal(tries,3);assert.equal(forgot,3);
 const aclError=Object.assign(new Error('not entitled'),{name:'NotEntitledError',account,contractAddress:contract,encryptedValue:handle});tries=0;sdk={decryptValues:async()=>{if(++tries===1)throw aclError;return {[handle]:42n}}};const result=await decryptWithAclRetry(sdk,[input],account,{wait,checkAcl:async()=>true});assert.equal(result[handle],42n);assert.equal(tries,2);
 tries=0;sdk={decryptValues:async()=>{tries++;throw aclError}};await assert.rejects(()=>decryptWithAclRetry(sdk,[input],account,{wait,checkAcl:async()=>false}),/not entitled/);assert.equal(tries,1);
 tries=0;sdk={decryptValues:async()=>{tries++;throw Error('User rejected')}};await assert.rejects(()=>decryptWithAclRetry(sdk,[input],account,{wait,checkAcl:async()=>true}),/User rejected/);assert.equal(tries,1);
 console.log('Bounded malformed-fighter retry and ACL-proven-only retry passed; missing grants and rejected signatures are never retried.');
}finally{await server.close()}
