// Explicit opt-in: spends test ETH/cSHARD and burns two test-wallet fighters on success.
import { ZamaSDK, createConfig, memoryStorage } from '@zama-fhe/sdk';
import { ViemProvider, ViemSigner } from '@zama-fhe/sdk/viem';
import { node as nodeRelayer } from '@zama-fhe/sdk/node';
import { sepolia as zamaSepolia } from '@zama-fhe/sdk/chains';
import {createPublicClient,createWalletClient,http,parseAbi} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';import {sepolia} from 'viem/chains';import fs from 'node:fs';
if(process.env.CONFIRM_SEPOLIA_FORGE_SMOKE!=='yes')throw Error('Set CONFIRM_SEPOLIA_FORGE_SMOKE=yes to run this state-changing test.');
let key=process.env.DEPLOYER_PRIVATE_KEY?.trim();if(!key)throw Error('Missing DEPLOYER_PRIVATE_KEY');if(!key.startsWith('0x'))key='0x'+key;
const account=privateKeyToAccount(key),rpc=process.env.SEPOLIA_RPC_URL||'https://ethereum-sepolia-rpc.publicnode.com';
const pc=createPublicClient({chain:sepolia,transport:http(rpc)}),wallet=createWalletClient({account,chain:sepolia,transport:http(rpc)});
const deployments=JSON.parse(fs.readFileSync('src/contracts/deployments.json','utf8')).byChainId['11155111'].contracts;
const arena=deployments.VeilbornArena.address,shard=deployments.VeilShard.address;
const abi=parseAbi(['function getPendingForge(address) view returns (uint256 idA,uint256 idB,bytes32 eligibilityHandle,bool exists)','function startForge(uint256,uint256)','function cancelForge()','function settleForge(bool,bytes)','function fighterInForge(uint256) view returns (bool)','function getFighterCiphertext(uint256) view returns(address owner,bool burned,bytes32 handle)','function getPlayerFighters(address) view returns(uint256[])','function startSummon()','function getPendingSummon(address) view returns(bytes32,bool)','function settleSummon(bool,bytes)']);
const token=parseAbi(['function claimFaucet(bool)','function confidentialBalanceOf(address) view returns(bytes32)','function lastFaucetClaim(address) view returns(uint256)']);
const sdk=new ZamaSDK(createConfig({chains:[zamaSepolia],provider:new ViemProvider({publicClient:pc}),signer:new ViemSigner({walletClient:wallet}),storage:memoryStorage,permitStorage:memoryStorage,relayers:{[zamaSepolia.id]:nodeRelayer()},runtime:{singleThread:true}}));
const read=(address,abi,functionName,args,blockNumber)=>pc.readContract({address,abi,functionName,args,blockNumber});
async function send(address,abi,functionName,args){const hash=await wallet.writeContract({address,abi,functionName,args,maxFeePerGas:1_000_000n,maxPriorityFeePerGas:500_000n});console.log(functionName,'submitted',hash);const receipt=await pc.waitForTransactionReceipt({hash});if(receipt.status!=='success')throw Error(`${functionName} reverted (${hash})`);console.log(functionName,'confirmed at block',receipt.blockNumber.toString());return receipt;}
async function userValues(inputs){const values=await sdk.decryption.decryptValues(inputs);return Object.fromEntries(Object.entries(values).map(([k,v])=>[k.toLowerCase(),BigInt(String(v))]));}
async function balance(block){const h=await read(shard,token,'confidentialBalanceOf',[account.address],block);if(/^0x0+$/.test(h))return 0n;const v=await userValues([{encryptedValue:h,contractAddress:shard}]);if(v[h.toLowerCase()]===undefined)throw Error('Balance decryption missing');return v[h.toLowerCase()];}
async function proof(handle){let last;for(let i=0;i<10;i++){try{const d=await sdk.decryption.decryptPublicValues([handle]);const v=d.clearValues[handle]??d.clearValues[handle.toLowerCase()];if(v!==true&&v!==false&&v!==1n&&v!==0n)throw Error(`Unexpected proof value: ${String(v)}`);return {ok:v===true||v===1n,proof:d.decryptionProof};}catch(e){last=e;console.log('Waiting for KMS public proof:',e.message);await new Promise(r=>setTimeout(r,10000));}}throw last;}
let pending=await read(arena,abi,'getPendingForge',[account.address]);if(pending[3])throw Error(`Existing pending forge ${pending[0]}/${pending[1]}: resolve or cancel it before this smoke test.`);
let ids=await read(arena,abi,'getPlayerFighters',[account.address]);if(ids.length!==0)throw Error('Smoke requires a fresh test account in the new deployment; refusing to spend existing player assets.');
if(await read(shard,token,'lastFaucetClaim',[account.address])!==0n)throw Error('Faucet already used for this account.');
let receipt=await send(shard,token,'claimFaucet',[true]);let pair, mismatch, seen=new Map(), first;
for(let i=0;i<4&&!pair;i++){
 receipt=await send(arena,abi,'startSummon',[]);const summon=await read(arena,abi,'getPendingSummon',[account.address],receipt.blockNumber);if(!summon[1])throw Error('Pending summon not found');const summonProof=await proof(summon[0]);if(!summonProof.ok)throw Error('Summon payment insufficient; pending request can be cancelled.');receipt=await send(arena,abi,'settleSummon',[true,summonProof.proof]);ids=await read(arena,abi,'getPlayerFighters',[account.address],receipt.blockNumber);const fresh=ids.slice(-3);
 const metas=await Promise.all(fresh.map(id=>read(arena,abi,'getFighterCiphertext',[id],receipt.blockNumber)));
 const values=await userValues(metas.map(m=>({encryptedValue:m[2],contractAddress:arena})));
 for(let j=0;j<fresh.length;j++){const word=values[metas[j][2].toLowerCase()];if(word===undefined)throw Error('Fighter decryption missing');const k=`${word&7n}:${(word>>3n)&7n}`;console.log('summoned fighter',String(fresh[j]),'archetype:rarity',k);if(seen.has(k)&&!pair)pair=[seen.get(k),fresh[j]];if(first&&first.key!==k&&!mismatch)mismatch=[first.id,fresh[j]];if(!first)first={id:fresh[j],key:k};if(!seen.has(k))seen.set(k,fresh[j]);}
}
if(!pair)throw Error('No matching pair in four packs; stopped with fighters intact and enough cSHARD for a later attempt.');
console.log('matching pair:',pair.map(String).join(', '));
if(mismatch){
 const prior=await balance(receipt.blockNumber);receipt=await send(arena,abi,'startForge',mismatch);pending=await read(arena,abi,'getPendingForge',[account.address],receipt.blockNumber);let verdict=await proof(pending[2]);if(verdict.ok)throw Error('Mismatch unexpectedly eligible; do not settle; cancel pending forge.');
 receipt=await send(arena,abi,'settleForge',[false,verdict.proof]);const after=await balance(receipt.blockNumber);if(after!==prior)throw Error('Mismatch changed balance');for(const id of mismatch){const meta=await read(arena,abi,'getFighterCiphertext',[id],receipt.blockNumber);if(meta[1])throw Error('Mismatch burned fighter');}console.log('LIVE CHECK: mismatch rejected, no fee and both fighters intact.');
}
let before=await balance(receipt.blockNumber);if(before<75_000_000n)throw Error('Not enough cSHARD to safely test matching forge.');
receipt=await send(arena,abi,'startForge',pair);pending=await read(arena,abi,'getPendingForge',[account.address],receipt.blockNumber);if(!pending[3])throw Error('Pending forge not found');const paid=await balance(receipt.blockNumber);if(paid!==before-75_000_000n)throw Error('Unexpected escrow balance');
for(const id of pair){if(!(await read(arena,abi,'fighterInForge',[id],receipt.blockNumber)))throw Error('Fighter not reserved');}
receipt=await send(arena,abi,'cancelForge',[]);let refunded=await balance(receipt.blockNumber);if(refunded!==before)throw Error('Escrow refund differs from starting balance');for(const id of pair){if((await read(arena,abi,'getFighterCiphertext',[id],receipt.blockNumber))[1])throw Error('Cancel burned fighter');}console.log('LIVE CHECK: cancellation refunded escrow and preserved both fighters.');
receipt=await send(arena,abi,'startForge',pair);pending=await read(arena,abi,'getPendingForge',[account.address],receipt.blockNumber);let verdict=await proof(pending[2]);if(!verdict.ok)throw Error('Matching pair not eligible; pending forge can be cancelled.');
receipt=await send(arena,abi,'settleForge',[true,verdict.proof]);const post=await read(arena,abi,'getPendingForge',[account.address],receipt.blockNumber);if(post[3])throw Error('Forge still pending after settlement');for(const id of pair){if(!(await read(arena,abi,'getFighterCiphertext',[id],receipt.blockNumber))[1])throw Error('Successful settlement did not burn a fighter');}
ids=await read(arena,abi,'getPlayerFighters',[account.address],receipt.blockNumber);const newId=ids[ids.length-1];const [,burned,handle]=await read(arena,abi,'getFighterCiphertext',[newId],receipt.blockNumber);if(burned)throw Error('Forged fighter is burned');const val=await userValues([{encryptedValue:handle,contractAddress:arena}]);const word=val[handle.toLowerCase()];if(word===undefined||((word>>56n)&255n)!==1n)throw Error('Forged fighter did not have generation one');console.log('LIVE SUCCESS: verified forge settled; new fighter',String(newId),'generation 1; settlement tx',receipt.transactionHash);
