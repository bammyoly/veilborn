import React, {useEffect, useRef, useState} from 'react';
import {decodeEventLog, parseAbi, type Address, type WalletClient, type Hex} from 'viem';
import type {ZamaSDK} from '@zama-fhe/sdk';
import {sepoliaPublicClient} from '../lib/zama';

const ABI=parseAbi([
 'function battles(uint256 id) view returns(address attacker,address defender,uint40 timestamp,uint8 fightTier,bool isLobbyFight,bool settledOnLeaderboard,uint8 revealedMask,bytes32 encryptedMask)',
 'function verifyBattleResult(uint256 battleId,uint8 clearMask,bytes decryptionProof)',
 'event BattleXpAwarded(uint256 indexed battleId,address indexed player,uint32 amount)',
]);
type Props={arena:Address;account:Address;wallet:WalletClient|null;sdk:ZamaSDK;enabled:boolean;refresh:()=>Promise<unknown>;initialId?:string;lockedId?:boolean;onIdChange?:(id:string)=>void;onVerified?:(id:string)=>void};
type Battle=readonly [Address,Address,number,number,boolean,boolean,number,Hex];
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const zero='0x0000000000000000000000000000000000000000';
const key=(arena:Address,id:string)=>`veilborn:battle-verification:11155111:${arena.toLowerCase()}:${/^\d+$/.test(id)?BigInt(id).toString():id}`;
/** Verification submits a public KMS proof. Encrypted pot transfers happen in the fight, not here. */
export function BattleRecovery({arena,account,wallet,sdk,enabled,refresh,initialId,lockedId=false,onIdChange,onVerified}:Props){
 const [id,setId]=useState(initialId||'');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [pending,setPending]=useState<Hex|null>(null);const [verified,setVerified]=useState(false);const [verifiedTx,setVerifiedTx]=useState<Hex|null>(null);const guard=useRef(false);
 useEffect(()=>{if(initialId!==undefined)setId(initialId);},[initialId]);
 useEffect(()=>{setVerified(false);setVerifiedTx(null);setMessage('');try{const p=window.localStorage.getItem(key(arena,id));setPending(p&&/^0x[0-9a-fA-F]{64}$/.test(p)?p as Hex:null);}catch{setPending(null);}},[arena,id]);
 function describe(b:Battle,mask:number,xp?:number){
  if(!(mask&16))return `Battle #${id} verified as unfunded: no winner or battle XP was awarded. Any eligible stake refund was processed during the fight.`;
  const winner=(mask&8)?b[0]:b[1];const involved=same(account,b[0])||same(account,b[1]);const outcome=involved?(same(winner,account)?'You won.':'You lost.'):`Winner: ${winner}.`;
  const rewards=b[4]?'The lobby pot was processed during the fight, not claimed again here. Unmask your vault to see your updated balance.':'Any raid rewards were processed during the fight.';
  return `Battle #${id} verified on-chain. ${outcome} ${rewards}${xp!==undefined?` Your verified XP award: ${xp}.`:' Eligible XP is subject to daily and repeat-opponent limits.'}`;
 }
 async function verify(){
  if(guard.current)return;if(!enabled||!/^\d+$/.test(id)||BigInt(id)===0n){setMessage('Enter a valid battle ID and connect to the upgraded arena.');return;}
  guard.current=true;setBusy(true);let hash:Hex|null=null;let confirmed=false;const journalKey=key(arena,id);
  try{
   setMessage('Reading on-chain battle status…');const battle=await sepoliaPublicClient.readContract({address:arena,abi:ABI,functionName:'battles',args:[BigInt(id)]}) as Battle;
   if(same(battle[0],zero))throw Error('Battle not found.');
   if(battle[5]){try{const previous=window.localStorage.getItem(journalKey);if(previous&&/^0x[0-9a-fA-F]{64}$/.test(previous)){const receipt=await sepoliaPublicClient.getTransactionReceipt({hash:previous as Hex});if(receipt.status==='success')setVerifiedTx(previous as Hex);} }catch{}try{window.localStorage.removeItem(journalKey);}catch{}setPending(null);setVerified(true);setMessage(describe(battle,battle[6]));onVerified?.(id);await refresh().catch(()=>{});return;}
   let prior:Hex|null=null;try{const raw=window.localStorage.getItem(journalKey);if(raw&&/^0x[0-9a-fA-F]{64}$/.test(raw))prior=raw as Hex;}catch{throw Error('Browser storage is unavailable; enable it to protect against duplicate verification submissions.');}
   if(prior){
    setPending(prior);let receipt;try{receipt=await sepoliaPublicClient.getTransactionReceipt({hash:prior});}catch{setMessage(`Verification transaction ${prior} is pending or unavailable. Check it on Sepolia before retrying.`);return;}
    if(receipt.status==='success'){setMessage(`Verification transaction ${prior} confirmed; the chain status may be updating. Check status again.`);return;}
    window.localStorage.removeItem(journalKey);setPending(null);setMessage('Earlier verification reverted; retry when ready.');return;
   }
   if(!wallet)throw Error('Connect a wallet to submit the verification transaction.');
   // Refuse to submit if a recovery journal cannot be stored.
   try{window.localStorage.setItem(`${journalKey}:test`,'1');window.localStorage.removeItem(`${journalKey}:test`);}catch{throw Error('Browser storage is unavailable; enable it before verifying.');}
   setMessage('Decrypting the public result and requesting its proof…');const result=await sdk.decryption.decryptPublicValues([battle[7]]);const value=result.clearValues[battle[7]]??result.clearValues[battle[7].toLowerCase() as Hex];
   if(value===undefined)throw Error('Proof is not ready. Retry later.');const mask=Number(value);if(!Number.isInteger(mask)||mask<0||mask>255)throw Error('Invalid proof result.');
   setMessage('Confirm the on-chain proof verification in your wallet…');hash=await wallet.writeContract({account,chain:sepoliaPublicClient.chain,address:arena,abi:ABI,functionName:'verifyBattleResult',args:[BigInt(id),mask,result.decryptionProof]});
   window.localStorage.setItem(journalKey,hash);setPending(hash);setMessage(`Submitted ${hash}; check status before retrying.`);const receipt=await sepoliaPublicClient.waitForTransactionReceipt({hash});
   if(receipt.status!=='success'){window.localStorage.removeItem(journalKey);setPending(null);hash=null;throw Error('Verification reverted; check the battle status before retrying.');}
   confirmed=true;window.localStorage.removeItem(journalKey);setPending(null);setVerified(true);setVerifiedTx(hash);let xp:number|undefined;
   for(const log of receipt.logs){if(!same(log.address,arena))continue;try{const event=decodeEventLog({abi:ABI,data:log.data,topics:log.topics});if(event.eventName==='BattleXpAwarded'&&same(event.args.player,account)&&event.args.battleId===BigInt(id))xp=Number(event.args.amount);}catch{/* unrelated event */}}
   setMessage(describe(battle,mask,xp));onVerified?.(id);await refresh().catch(()=>{});
  }catch(e){const error=e as {shortMessage?:string;message?:string};setMessage(confirmed?`Verification confirmed (${hash}). Refresh your profile.`:hash?`Transaction submitted (${hash}). Check status before retrying; ${error.shortMessage||error.message||'status unknown'}`:error.shortMessage||error.message||'Could not verify battle.');}finally{guard.current=false;setBusy(false);}
 }
 return <section className="rounded-xl border border-amber-700/60 bg-black/60 p-4 space-y-2"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold text-white">{initialId?'On-chain battle verification':'Recover or verify a battle'}</h3><span className={`text-[10px] font-black uppercase ${verified?'text-emerald-300':'text-amber-300'}`}>{verified?'Verified':'Check status'}</span></div><p className="text-xs text-stone-400">Decrypt the public battle result and submit its proof on Sepolia. A wallet confirmation and gas are required. Fighter stats remain encrypted; tournament advancement is separate. Lobby pot transfers already occurred during the fight.</p><div className="flex flex-wrap gap-2"><input value={id} onChange={e=>{setId(e.target.value);onIdChange?.(e.target.value);}} readOnly={lockedId} disabled={busy} inputMode="numeric" aria-label="Battle ID" placeholder="Battle ID" className="w-28 rounded border border-stone-700 bg-black px-2 py-2 text-sm text-white"/><button disabled={busy||!enabled} onClick={()=>void verify()} className="rounded border border-amber-600 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50">{busy?'Checking result…':pending?'Check verification status':'Decrypt & verify result'}</button></div>{verifiedTx&&<a className="block break-all text-xs text-emerald-300 underline" href={`https://sepolia.etherscan.io/tx/${verifiedTx}`} target="_blank" rel="noreferrer">View proof verification transaction on Sepolia</a>}<a className="block text-xs text-stone-400 underline" href={`https://sepolia.etherscan.io/address/${arena}#readContract`} target="_blank" rel="noreferrer">Inspect arena contract on Sepolia (battles)</a>{pending&&<a className="break-all text-xs text-amber-300 underline" href={`https://sepolia.etherscan.io/tx/${pending}`} target="_blank" rel="noreferrer">View pending verification on Sepolia</a>}{message&&<p role="status" className="break-words text-xs text-stone-300">{message}</p>}</section>;
}
