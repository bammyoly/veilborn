// Explicit state-changing opt-in: claims test tokens, summons fighters and fights a champion.
// Run only against a staged reset deployment; this consumes test ETH and changes that wallet's new state.
import { ZamaSDK, createConfig, memoryStorage } from '@zama-fhe/sdk';
import { ViemProvider, ViemSigner } from '@zama-fhe/sdk/viem';
import { node as nodeRelayer } from '@zama-fhe/sdk/node';
import { sepolia as zamaSepolia } from '@zama-fhe/sdk/chains';
import { createPublicClient, createWalletClient, http, parseAbi, decodeEventLog } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import fs from 'node:fs';
if(process.env.CONFIRM_UPGRADE_SMOKE!=='yes')throw Error('Set CONFIRM_UPGRADE_SMOKE=yes for this state-changing test.');
let key=process.env.DEPLOYER_PRIVATE_KEY?.trim();if(!key)throw Error('Missing DEPLOYER_PRIVATE_KEY');if(!key.startsWith('0x'))key='0x'+key;
const account=privateKeyToAccount(key),rpc=process.env.SEPOLIA_RPC_URL||'https://ethereum-sepolia-rpc.publicnode.com';
const pc=createPublicClient({chain:sepolia,transport:http(rpc)}),wallet=createWalletClient({account,chain:sepolia,transport:http(rpc)});
const manifest=JSON.parse(fs.readFileSync('../contracts/deployments/sepolia.staged.json','utf8'));
const arena=manifest.contracts.VeilbornArena.address,shard=manifest.contracts.VeilShard.address,tournament=manifest.contracts.VeilTournament.address;
const tokenAbi=parseAbi(['function arenaContract() view returns(address)','function claimFaucet(bool)','function lastFaucetClaim(address) view returns(uint256)','function confidentialBalanceOf(address) view returns(bytes32)']);
const abi=parseAbi(['function getPendingSummon(address) view returns(bytes32,bool)','function startSummon()','function cancelSummon()','function settleSummon(bool,bytes)','function getPlayerFighters(address) view returns(uint256[])','function acceptLobbyFight(uint256,uint256[3]) returns(uint256)','function verifyBattleResult(uint256,uint8,bytes)','function battles(uint256) view returns(address,address,uint40,uint8,bool,bool,uint8,bytes32)','function profiles(address) view returns(string,uint32,uint32,uint32,uint32,bool,bool)','function getAllLobbyIds() view returns(uint256[])','event LobbyFightResolved(uint256 indexed lobbyId,uint256 indexed battleId,address indexed challenger,address host,uint8 fightTier,uint32 engagementXpAwarded,bytes32 resultHandle)']);
const tAbi=parseAbi(['function arena() view returns(address)']);
const sdk=new ZamaSDK(createConfig({chains:[zamaSepolia],provider:new ViemProvider({publicClient:pc}),signer:new ViemSigner({walletClient:wallet}),storage:memoryStorage,permitStorage:memoryStorage,relayers:{[zamaSepolia.id]:nodeRelayer()},runtime:{singleThread:true}}));
const read=(address,abi,functionName,args=[],blockNumber)=>pc.readContract({address,abi,functionName,args,blockNumber});
async function send(address,abi,functionName,args){const hash=await wallet.writeContract({address,abi,functionName,args,maxFeePerGas:1_000_000n,maxPriorityFeePerGas:500_000n});console.log(functionName,'submitted',hash);const receipt=await pc.waitForTransactionReceipt({hash});if(receipt.status!=='success')throw Error(`${functionName} reverted (${hash})`);console.log(functionName,'confirmed',receipt.blockNumber.toString());return receipt;}
async function proof(handle){let last;for(let i=0;i<14;i++){try{const d=await sdk.decryption.decryptPublicValues([handle]);const value=d.clearValues[handle]??d.clearValues[handle.toLowerCase()];if(value===undefined)throw Error('Missing clear value');return {value,proof:d.decryptionProof};}catch(e){last=e;console.log('Waiting for KMS:',e.message);await new Promise(r=>setTimeout(r,10000));}}throw last;}
for(const [name,c] of Object.entries(manifest.contracts)){if(await pc.getBytecode({address:c.address})===undefined)throw Error(`${name}: no bytecode`);console.log(name,c.address,'has code');}
if((await read(shard,tokenAbi,'arenaContract')).toLowerCase()!==arena.toLowerCase())throw Error('Token not linked to staged arena');
if((await read(tournament,tAbi,'arena')).toLowerCase()!==arena.toLowerCase())throw Error('Tournament not linked to staged arena');
if((await read(arena,abi,'getAllLobbyIds')).length!==4)throw Error('Expected four seeded champion lobbies');
if(await read(shard,tokenAbi,'lastFaucetClaim',[account.address])!==0n)throw Error('Smoke requires a fresh account; refusing to spend existing state.');
if((await read(arena,abi,'getPlayerFighters',[account.address])).length!==0)throw Error('Smoke requires a fresh account.');
await send(shard,tokenAbi,'claimFaucet',[true]);
let receipt=await send(arena,abi,'startSummon',[]);let pending=await read(arena,abi,'getPendingSummon',[account.address],receipt.blockNumber);if(!pending[1])throw Error('No pending summon after start');
await send(arena,abi,'cancelSummon',[]);if((await read(arena,abi,'getPendingSummon',[account.address]))[1])throw Error('Cancellation did not clear pending request');
receipt=await send(arena,abi,'startSummon',[]);pending=await read(arena,abi,'getPendingSummon',[account.address],receipt.blockNumber);const payment=await proof(pending[0]);if(payment.value!==true&&payment.value!==1n)throw Error('Summon was not funded; request remains pending.');
receipt=await send(arena,abi,'settleSummon',[true,payment.proof]);const ids=await read(arena,abi,'getPlayerFighters',[account.address],receipt.blockNumber);if(ids.length!==3)throw Error('Expected exactly three fighters after verified summon');
console.log('Verified summon minted fighter IDs',ids.map(String).join(','),'settlement tx',receipt.transactionHash);
receipt=await send(arena,abi,'acceptLobbyFight',[1n,ids]);let battleId,handle;
for(const log of receipt.logs){if(log.address.toLowerCase()!==arena.toLowerCase())continue;try{const e=decodeEventLog({abi,data:log.data,topics:log.topics});if(e.eventName==='LobbyFightResolved'){battleId=e.args.battleId;handle=e.args.resultHandle;}}catch{}}
if(!battleId||!handle)throw Error('Battle event missing; check the fight transaction before retrying.');
const before=await read(arena,abi,'profiles',[account.address],receipt.blockNumber);if(before[1]!==0)throw Error('XP was awarded before proof');
const result=await proof(handle),mask=Number(result.value);if(!(mask&16))throw Error('Champion fight was not funded');
receipt=await send(arena,abi,'verifyBattleResult',[battleId,mask,result.proof]);const after=await read(arena,abi,'profiles',[account.address],receipt.blockNumber),battle=await read(arena,abi,'battles',[battleId],receipt.blockNumber);
if(!battle[5]||after[1]===0)throw Error('Battle verification or XP failed');
console.log('LIVE SUCCESS: battle',String(battleId),'mask',mask,'XP',String(after[1]),'proof settlement tx',receipt.transactionHash);
