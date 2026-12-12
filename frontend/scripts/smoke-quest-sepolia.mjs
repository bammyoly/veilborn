// Explicitly opt in; this spends Sepolia test ETH and changes the deployer wallet's game state.
import { ZamaSDK, createConfig, memoryStorage } from '@zama-fhe/sdk';
import { ViemProvider, ViemSigner } from '@zama-fhe/sdk/viem';
import { node as nodeRelayer } from '@zama-fhe/sdk/node';
import { sepolia as zamaSepolia } from '@zama-fhe/sdk/chains';
import { createPublicClient, createWalletClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import fs from 'node:fs';
if (process.env.CONFIRM_SEPOLIA_SMOKE !== 'yes') throw Error('Set CONFIRM_SEPOLIA_SMOKE=yes to run this state-changing test.');
let key=process.env.DEPLOYER_PRIVATE_KEY?.trim();if(!key)throw Error('Missing DEPLOYER_PRIVATE_KEY');if(!key.startsWith('0x'))key='0x'+key;
const account=privateKeyToAccount(key);const rpc=process.env.SEPOLIA_RPC_URL||'https://ethereum-sepolia-rpc.publicnode.com';
const publicClient=createPublicClient({chain:sepolia,transport:http(rpc)});const wallet=createWalletClient({chain:sepolia,transport:http(rpc),account});
const deployments=JSON.parse(fs.readFileSync('src/contracts/deployments.json','utf8')).byChainId['11155111'].contracts;
const arena=deployments.VeilbornArena.address,shard=deployments.VeilShard.address;
const abi=parseAbi(['function nextQuestLevel(address) view returns (uint8)','function getQuest(address) view returns (uint8 realm,uint8 stage,uint40 readyAt,uint256[3] ids,bytes32 resultHandle,bool revealRequested,bool exists)','function startQuest(uint8,uint8,uint256[3])','function requestQuestReveal()','function settleQuest(bool,bytes)','function getPlayerFighters(address) view returns (uint256[])','function startSummon()','function getPendingSummon(address) view returns(bytes32,bool)','function settleSummon(bool,bytes)','function getFighterCiphertext(uint256) view returns(address,bool,bytes32)','function fighterInForge(uint256) view returns(bool)','function profiles(address) view returns (string handle,uint32 xp,uint32 wins,uint32 losses,uint32 successfulDefenses,bool hasDefenseSquad,bool isNpcGuardian)']);
const shardAbi=parseAbi(['function claimFaucet(bool)','function lastFaucetClaim(address) view returns(uint256)']);
const sdk=new ZamaSDK(createConfig({chains:[zamaSepolia],provider:new ViemProvider({publicClient}),signer:new ViemSigner({walletClient:wallet}),storage:memoryStorage,permitStorage:memoryStorage,relayers:{[zamaSepolia.id]:nodeRelayer()},runtime:{singleThread:true}}));
async function send(address,contractAbi,functionName,args){const hash=await wallet.writeContract({address,abi:contractAbi,functionName,args,maxFeePerGas:1_000_000n,maxPriorityFeePerGas:500_000n});console.log(functionName,'tx',hash);const r=await publicClient.waitForTransactionReceipt({hash});if(r.status!=='success')throw Error(`${functionName} reverted`);return hash;}
let q=await publicClient.readContract({address:arena,abi,functionName:'getQuest',args:[account.address]});
if (!q[6]) {
  const level=Number(await publicClient.readContract({address:arena,abi,functionName:'nextQuestLevel',args:[account.address]}));if(level!==0)throw Error('Smoke expects a new player at stage 1.');
  let ids=await publicClient.readContract({address:arena,abi,functionName:'getPlayerFighters',args:[account.address]});
  if(ids.length<3){
    const claimed=await publicClient.readContract({address:shard,abi:shardAbi,functionName:'lastFaucetClaim',args:[account.address]});
    if(claimed===0n)await send(shard,shardAbi,'claimFaucet',[true]);
    await send(arena,abi,'startSummon',[]);
    const pending=await publicClient.readContract({address:arena,abi,functionName:'getPendingSummon',args:[account.address]});
    if(!pending[1])throw Error('Summon not pending; check before retrying.');
    let payment;for(let i=0;i<10;i++){try{payment=await sdk.decryption.decryptPublicValues([pending[0]]);break}catch(e){console.log('Waiting for summon proof:',e.message);await new Promise(r=>setTimeout(r,12000));}}
    if(!payment)throw Error('Summon proof unavailable; request remains pending and can be resumed or cancelled.');
    const raw=payment.clearValues[pending[0]]??payment.clearValues[pending[0].toLowerCase()];
    if(raw!==true&&raw!==1n)throw Error('Summon payment failed or was unavailable; cancel or settle the pending request in the app.');
    await send(arena,abi,'settleSummon',[true,payment.decryptionProof]);
    ids=await publicClient.readContract({address:arena,abi,functionName:'getPlayerFighters',args:[account.address]});
  }
  const available=[];for(const id of ids){const meta=await publicClient.readContract({address:arena,abi,functionName:'getFighterCiphertext',args:[id]});const forging=await publicClient.readContract({address:arena,abi,functionName:'fighterInForge',args:[id]});if(!meta[1]&&!forging)available.push(id);}
  if(available.length<3)throw Error('Fewer than three unburned, non-forging combatants available.');
  await send(arena,abi,'startQuest',[0,0,available.slice(0,3)]);q=await publicClient.readContract({address:arena,abi,functionName:'getQuest',args:[account.address]});
}
console.log('Resuming active quest; on-chain ready timestamp:',String(q[2]));
// The latest mined block timestamp, not the wall clock, decides readiness.
for (;;) {const block=await publicClient.getBlock({blockTag:'latest'});if(block.timestamp>=q[2])break;await new Promise(r=>setTimeout(r,12000));}
await send(arena,abi,'requestQuestReveal',[]);q=await publicClient.readContract({address:arena,abi,functionName:'getQuest',args:[account.address]});
let result;for(let i=0;i<10;i++){try{result=await sdk.decryption.decryptPublicValues([q[4]]);break}catch(e){console.log('Waiting for public decryption:',e.message);await new Promise(r=>setTimeout(r,12000));}}
if(!result)throw Error('Public decryption unavailable after retries; quest remains active and can be settled in the UI later.');
const raw=result.clearValues[q[4]]??result.clearValues[q[4].toLowerCase()];if(raw===undefined)throw Error('Decryption returned no result');const won=Boolean(raw);
await send(arena,abi,'settleQuest',[won,result.decryptionProof]);
await new Promise(r=>setTimeout(r,5000)); // allow RPC heads to catch up
const [after,profile]=await Promise.all([publicClient.readContract({address:arena,abi,functionName:'getQuest',args:[account.address]}),publicClient.readContract({address:arena,abi,functionName:'profiles',args:[account.address]})]);
if(after[6])throw Error('Quest still marked active after settlement');console.log('LIVE SMOKE RESULT:',won?'VICTORY':'DEFEAT','settled; fighter locks released; XP:',profile[1]);
