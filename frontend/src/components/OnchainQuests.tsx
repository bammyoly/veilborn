import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decodeEventLog, parseAbi, type Address, type WalletClient, type Hex } from 'viem';
import type { ZamaSDK } from '@zama-fhe/sdk';
import { sepoliaPublicClient } from '../lib/zama';
import { type FighterItem } from './FighterCard';
import { QUEST_REALMS, QUEST_ART, getStageSpec } from './ShadowQuests';
import { SquadSelect } from './SavedSquads';
import type { SquadStore } from '../lib/squads';
import { strongestQuestMembers } from '../lib/questSelection';
import { FighterShelf, SquadSlots, useSquadSlots } from './SquadPicker';

export const QUEST_ABI = parseAbi([
  'function getQuest(address player) view returns (uint8 realm,uint8 stage,uint40 readyAt,uint256[3] ids,bytes32 resultHandle,bool revealRequested,bool exists)',
  'function nextQuestLevel(address player) view returns (uint8)',
  'function startQuest(uint8 realm,uint8 stage,uint256[3] ids)',
  'function requestQuestReveal()',
  'function settleQuest(bool victory,bytes decryptionProof)',
  'event QuestSettled(address indexed player,uint8 realm,uint8 stage,bool victory,uint64 bountyRaw,uint32 xp)',
]);
type Quest = { realm:number; stage:number; readyAt:number; ids:number[]; handle:`0x${string}`; requested:boolean; exists:boolean };
interface Props { account:Address; arena:Address; wallet:WalletClient | null; sdk:ZamaSDK; fighters:FighterItem[]; reservedIds:number[]; squads:SquadStore; onLockedChange:(ids:number[])=>void; onRefresh:()=>void; }
export function OnchainQuests({account,arena,wallet,sdk,fighters,reservedIds,squads,onLockedChange,onRefresh}:Props) {
  const [level,setLevel]=useState(0); const [quest,setQuest]=useState<Quest|null>(null);
  const [selected,setSelected]=useState<number[]>([]); const [now,setNow]=useState(0);
  const [pickerOpen,setPickerOpen]=useState(false);
  const draft=useSquadSlots(selected,setSelected);
  const [verdict,setVerdict]=useState<{won:boolean;proof:`0x${string}`}|null>(null);
  const [busy,setBusy]=useState(''); const [error,setError]=useState(''); const [notice,setNotice]=useState('');
  const [pending,setPending]=useState<{hash:Hex;fn:string}|null>(null);const [lastTx,setLastTx]=useState<Hex|null>(null);const pendingKey=`veilborn:quest-tx:11155111:${arena.toLowerCase()}:${account.toLowerCase()}`;const txGuard=useRef(false);
  useEffect(()=>{try{const p=JSON.parse(window.localStorage.getItem(pendingKey)||'null');setPending(p&&/^0x[0-9a-fA-F]{64}$/.test(p.hash)?p:null);}catch{setPending(null);}},[pendingKey]);
  const load=useCallback(async(blockNumber?:bigint)=>{
    const [n,q,block]=await Promise.all([
      sepoliaPublicClient.readContract({address:arena,abi:QUEST_ABI,functionName:'nextQuestLevel',args:[account],blockNumber}),
      sepoliaPublicClient.readContract({address:arena,abi:QUEST_ABI,functionName:'getQuest',args:[account],blockNumber}),
      sepoliaPublicClient.getBlock(blockNumber === undefined ? {blockTag:'latest'} : {blockNumber}),
    ]);
    setNow(Number(block.timestamp)*1000);
    setLevel(Number(n));const next:Quest={realm:Number(q[0]),stage:Number(q[1]),readyAt:Number(q[2]),ids:q[3].map(Number),handle:q[4],requested:q[5],exists:q[6]};
    setQuest(next.exists?next:null); onLockedChange(next.exists?next.ids:[]);
  },[arena,account,onLockedChange]);
  useEffect(()=>{ let cancelled=false;load().catch(e=>{if(!cancelled)setError(e.shortMessage||e.message||'Could not load quests');});const t=setInterval(()=>{load().catch(()=>{});},10000);return()=>{cancelled=true;clearInterval(t);};},[load]);
  const available=useMemo(()=>fighters.filter(f=>!f.burned&&f.decrypted&&!reservedIds.includes(f.id)&&!quest?.ids.includes(f.id)),[fighters,reservedIds,quest]);
  const power=selected.reduce((sum,id)=>{const f=fighters.find(f=>f.id===id)?.decrypted;return sum+(f?f.attack+f.defense+f.speed:0);},0);
  const current=Math.min(level,49), realm=Math.floor(current/5), stage=current%5, spec=getStageSpec(realm,stage);
  // Matches integer FHE circuit: floor(percent * 256 / 100) of 256 outcomes.
  const percent=Math.max(5,Math.min(95,Math.floor(power*60/spec.requiredPower)-10));
  const chance=Math.floor(percent*256/100)*100/256;
  const confirmed=async(receipt:{blockNumber:bigint;transactionHash:Hex;logs:readonly {address:Address;data:Hex;topics:readonly Hex[]}[]},fn:string)=>{
    setLastTx(receipt.transactionHash);setPending(null);window.localStorage.removeItem(pendingKey);
    if(fn==='settleQuest'){
      let result:string|undefined;for(const log of receipt.logs){if(log.address.toLowerCase()!==arena.toLowerCase())continue;try{const event=decodeEventLog({abi:QUEST_ABI,data:log.data,topics:log.topics as [Hex,...Hex[]]});if(event.eventName==='QuestSettled'&&event.args.player.toLowerCase()===account.toLowerCase())result=event.args.victory?`Victory verified on-chain. Reward: ${Number(event.args.bountyRaw)/1_000_000} cSHARD and ${event.args.xp} XP.`:'Defeat verified on-chain. Your combatants are released.';}catch{/* unrelated */}}
      setNotice(result||'Quest settlement transaction confirmed. Check its Sepolia receipt for the verified outcome.');setVerdict(null);onRefresh();
    }else setNotice(fn==='startQuest'?'Quest started on Sepolia.':'Quest result is ready for public proof retrieval.');
    try{await load(receipt.blockNumber);}catch{setError('Transaction confirmed, but the quest view could not refresh. Retry shortly.');}
  };
  const send=async(fn:'startQuest'|'requestQuestReveal'|'settleQuest',args:readonly unknown[])=>{
    if(!wallet)throw Error('Connect your wallet first.');if(txGuard.current||pending||window.localStorage.getItem(pendingKey))throw Error('A quest transaction is still pending. Check its status before retrying.');
    try{window.localStorage.setItem(`${pendingKey}:test`,'1');window.localStorage.removeItem(`${pendingKey}:test`);}catch{throw Error('Enable browser storage to track submitted quest transactions.');}
    txGuard.current=true;let hash:Hex|null=null;
    try{hash=await wallet.writeContract({account,chain:sepoliaPublicClient.chain,address:arena,abi:QUEST_ABI,functionName:fn,args} as Parameters<WalletClient['writeContract']>[0]);
      window.localStorage.setItem(pendingKey,JSON.stringify({hash,fn}));setPending({hash,fn});setNotice(`Submitted ${hash}; check status before retrying.`);
      const receipt=await sepoliaPublicClient.waitForTransactionReceipt({hash});if(receipt.status!=='success'){window.localStorage.removeItem(pendingKey);setPending(null);hash=null;throw Error('Quest transaction reverted.');}
      await confirmed(receipt,fn);return receipt.blockNumber;
    }catch(e){if(hash)throw Error(`Quest transaction submitted (${hash}). Check its status before retrying.`);throw e;}finally{txGuard.current=false;}
  };
  const checkPending=async()=>{if(!pending||txGuard.current)return;setBusy('Checking quest transaction…');setError('');try{let receipt;try{receipt=await sepoliaPublicClient.getTransactionReceipt({hash:pending.hash});}catch{setNotice(`Transaction ${pending.hash} is pending or unavailable. Check Sepolia before retrying.`);return;}if(receipt.status!=='success'){window.localStorage.removeItem(pendingKey);setPending(null);setNotice('The earlier quest transaction reverted. Refresh, then retry.');await load(receipt.blockNumber);return;}await confirmed(receipt,pending.fn);}catch(e){setError((e as Error).message||'Could not check quest status');}finally{setBusy('');}};
  const begin=async()=>{setError('');try{setBusy('Sending quest transaction…');await send('startQuest',[realm,stage,selected.map(BigInt)]);setSelected([]);setPickerOpen(false);setVerdict(null);}catch(e){setError((e as Error).message||'Could not start quest');}finally{setBusy('');}};
  const reveal=async()=>{if(!quest)return;setError('');try{setBusy('Requesting quest result on-chain…');if(!quest.requested)await send('requestQuestReveal',[]);setBusy('Decrypting the public outcome and obtaining its proof…');const dec=await sdk.decryption.decryptPublicValues([quest.handle]);const value=dec.clearValues[quest.handle]??dec.clearValues[quest.handle.toLowerCase() as `0x${string}`];if(value!==true&&value!==false&&value!==0n&&value!==1n)throw Error('The quest proof is not ready or has an invalid value. Retry reveal.');setVerdict({won:value===true||value===1n,proof:dec.decryptionProof});}catch(e){setError((e as Error).message||'Could not reveal result');}finally{setBusy('');}};
  const settle=async()=>{if(!verdict)return;setError('');try{setBusy('Submitting the quest result proof on Sepolia…');await send('settleQuest',[verdict.won,verdict.proof]);}catch(e){setError((e as Error).message||'Could not settle quest');}finally{setBusy('');}};
  return <div className="space-y-5">
    <div className="rounded-2xl border border-amber-600/50 bg-stone-950 p-6"><h1 className="font-veil text-3xl font-black text-white">SHADOW QUESTS</h1><p className="mt-2 text-sm text-stone-300">On-chain expeditions · 10 realms × 5 stages. Fighters are reserved until the verified result is settled. Victories grant confidential cSHARD and on-chain leaderboard XP.</p></div>
    <div className="rounded-xl border border-amber-700/50 bg-black/60 p-4 text-xs text-stone-300">Quest outcomes are decrypted publicly after the timer, then verified on-chain by submitting a proof. The displayed result is provisional until settlement confirms; fighter stats remain encrypted. Each transaction requires wallet approval and gas.</div>{pending&&<div className="rounded-xl border border-amber-500 p-4 text-xs text-amber-200">Quest transaction pending. Do not resubmit. <a href={`https://sepolia.etherscan.io/tx/${pending.hash}`} target="_blank" rel="noreferrer" className="break-all underline">View Sepolia transaction</a> <button disabled={!!busy} onClick={()=>void checkPending()} className="ml-2 underline">Check transaction status</button></div>}{lastTx&&<a href={`https://sepolia.etherscan.io/tx/${lastTx}`} target="_blank" rel="noreferrer" className="text-xs text-amber-300 underline">View latest confirmed quest transaction on Sepolia</a>}
    {error&&<p role="alert" className="rounded-xl border border-red-500 p-3 text-red-200">{error}</p>}{notice&&<p role="status" className="rounded-xl border border-emerald-500 p-3 text-emerald-200">{notice}</p>}
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">{QUEST_REALMS.map((r,i)=><div key={r.name} style={{backgroundImage:`linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,.9)),url(${QUEST_ART[i]})`,backgroundSize:'cover',backgroundPosition:'center'}} className={`rounded-xl border p-3 ${i<=realm?'border-amber-500/60 text-white':'border-stone-800 text-stone-500'}`}><div className="text-xs">REALM {i+1} {i>realm?'· LOCKED':''}</div><strong>{r.name}</strong><div className="text-xs mt-2">{Math.min(5,Math.max(0,level-i*5))} / 5 completed</div></div>)}</div>
    {level>=50&&!quest?<p className="text-amber-300 font-bold">All 50 stages completed.</p>:<div className="grid lg:grid-cols-2 gap-4">
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-5 space-y-3"><h2 className="font-bold text-white">{QUEST_REALMS[realm].name} · Stage {stage+1} · {spec.title}</h2><p className="text-sm text-stone-300">Target power {spec.requiredPower} · {spec.durationSec}s · Victory: {spec.bountyShards} cSHARD + {spec.bountyXp} XP</p><p className="text-xs text-stone-400">Each stage unlocks in sequence. Only victories pay. On-chain encrypted randomness determines the result; the KMS proof is checked on settlement.</p>
        {quest&&<div className="rounded-lg border border-amber-500 p-4 text-amber-100 space-y-3"><p>Quest fighters: {quest.ids.map(id=>`#${id}`).join(', ')}</p><p>{now ? `${Math.max(0,Math.ceil(quest.readyAt-now/1000))}s remaining (based on the latest Sepolia block)` : 'Checking Sepolia time…'}</p>{verdict?<><p className="font-bold">{verdict.won?'VICTORY':'DEFEAT'} · decrypted, not yet verified. Submit the proof to release your fighters.</p><button disabled={!!busy||!!pending} onClick={settle} className="bg-amber-500 text-black font-bold px-4 py-2 rounded-lg">Verify outcome on-chain</button></>:<button disabled={!!busy||!!pending||!now||now/1000<quest.readyAt} onClick={reveal} className="bg-amber-500 text-black font-bold px-4 py-2 rounded-lg disabled:opacity-40">Decrypt quest result</button>}</div>}
        {busy&&<p role="status" className="text-amber-300">{busy}</p>}</div>
      <div className="lg:col-span-2 rounded-xl border border-stone-800 bg-stone-950 p-5 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold text-white">QUEST SQUAD</h2><p className="text-xs text-stone-400">{selected.length === 3 ? selected.map(id=>`#${id}`).join(' · ') : `${selected.length} of 3 selected`}</p></div><button type="button" aria-expanded={pickerOpen} aria-controls="quest-squad-picker" onClick={()=>setPickerOpen(!pickerOpen)} className="rounded-lg border border-amber-600 bg-amber-950/30 px-4 py-2 text-xs font-bold text-amber-200">{pickerOpen?'Hide squad selector':selected.length?'Edit squad':'Choose squad'}</button></div>
        {pickerOpen && <div id="quest-squad-picker" className="space-y-3 border-t border-stone-800 pt-3"><p className="text-xs text-stone-400">Drag a fighter into a slot, or tap a slot and a fighter. Unmask first; lobby, forge and guard fighters are unavailable.</p>
        <div className="flex gap-2"><button disabled={!!quest||!!busy||available.length<3} className="px-3 py-2 border border-amber-700 text-amber-200 rounded-lg disabled:opacity-40" onClick={()=>setSelected(strongestQuestMembers(available.map(f=>({id:f.id,power:f.decrypted!.attack+f.decrypted!.defense+f.decrypted!.speed}))))}>Strongest 3</button><button disabled={!!quest||!!busy} onClick={()=>setSelected([])} className="px-3 py-2 border border-stone-700 text-stone-200 rounded-lg disabled:opacity-40">Clear</button></div>
        <SquadSelect store={squads} fighters={fighters} unavailable={[...reservedIds,...(quest?.ids||[]),...fighters.filter(f=>!f.decrypted).map(f=>f.id)]} onSelect={setSelected} disabled={!!quest||!!busy}/>
        <div className="max-w-2xl mx-auto"><SquadSlots fighters={fighters} eligible={f=>available.some(x=>x.id===f.id)} draft={draft} disabled={!!quest||!!busy} label="Quest squad" /></div>
        <p className="text-xs text-amber-300">Scroll within the roster to see all your fighters.</p>
        <FighterShelf fighters={fighters} eligible={f=>available.some(x=>x.id===f.id)} draft={draft} disabled={!!quest||!!busy} layout="grid" />
        </div>}
        <div className="text-sm text-white">Success estimate: {selected.length===3?`${chance.toFixed(1)}%`:'—'} · Power {power}/{spec.requiredPower}</div><div className="h-3 rounded-full bg-stone-800"><div className="h-3 rounded-full bg-amber-400" style={{width:`${selected.length===3?chance:0}%`}}/></div><button disabled={!!busy||!!pending||!!quest||selected.length!==3||selected.some(id=>!available.some(f=>f.id===id))} onClick={begin} className="w-full rounded-lg bg-red-600 py-3 text-white font-black disabled:opacity-40">BEGIN ON-CHAIN QUEST</button>
      </div></div>}
  </div>;
}
