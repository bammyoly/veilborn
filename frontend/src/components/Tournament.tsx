import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { bytesToHex, decodeEventLog, encodeAbiParameters, keccak256, parseAbi, type Address, type Hex, type WalletClient } from 'viem';
import { sepoliaPublicClient } from '../lib/zama';
import type { FighterItem } from './FighterCard';

const ABI = parseAbi([
  'function nextTournamentId() view returns(uint256)',
  'function createTournament() returns(uint256 id)',
  'function getTournament(uint256 id) view returns(address[4] entrants,address[3] winners,uint256[3] battleIds,uint8 count,uint256 firstBattleId,uint256 finalFirstBattleId)',
  'function squadCommitment(uint256,address) view returns(bytes32)',
  'function revealedSquadHash(uint256,address) view returns(bytes32)',
  'function joinTournament(uint256 id,bytes32 commitment)',
  'function revealSquad(uint256 id,uint256[3] ids,bytes32 salt)',
  'function advanceWithBattle(uint256 id,uint8 matchIndex,uint256 battleId)',
  'function forfeit(uint256 id,uint8 matchIndex)',
  'event TournamentCreated(uint256 indexed tournamentId,address indexed creator)',
]);
type Bracket = { entrants: readonly Address[]; winners: readonly Address[]; battles: readonly bigint[]; count: number };
type Backup = { ids: [number,number,number]; salt: Hex };
type Props = { address?: Address; account: Address; wallet: WalletClient | null; fighters: FighterItem[]; squad: number[]; unavailable: number[]; onChallengeLobby: (id: number) => void };
const ZERO = '0x0000000000000000000000000000000000000000';
const zeroHash = `0x${'0'.repeat(64)}` as Hex;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const hashCommit = (backup: Backup) => keccak256(encodeAbiParameters([{type:'uint256[3]'},{type:'bytes32'}],[backup.ids.map(BigInt) as [bigint,bigint,bigint],backup.salt]));

export function Tournament({address,account,wallet,fighters,squad,unavailable,onChallengeLobby}:Props) {
  const [idText,setIdText]=useState('1'); const [battleText,setBattleText]=useState(''); const [lobbyText,setLobbyText]=useState('');
  const [bracket,setBracket]=useState<Bracket|null>(null); const [commit,setCommit]=useState<Hex>(zeroHash); const [revealed,setRevealed]=useState(false);
  const [backup,setBackup]=useState<Backup|null>(null); const [importText,setImportText]=useState(''); const [busy,setBusy]=useState(''); const [notice,setNotice]=useState('');
  const id=useMemo(()=>/^\d+$/.test(idText)&&BigInt(idText)>0n?BigInt(idText):null,[idText]);
  const storageKey=address&&id?`veilborn:tournament:${address.toLowerCase()}:${account.toLowerCase()}:${id}`:'';
  const load=useCallback(async(blockNumber?:bigint)=>{
    if(!address||!id){setBracket(null);return;}
    const [b,c,r]=await Promise.all([
      sepoliaPublicClient.readContract({address,abi:ABI,functionName:'getTournament',args:[id],blockNumber}),
      sepoliaPublicClient.readContract({address,abi:ABI,functionName:'squadCommitment',args:[id,account],blockNumber}),
      sepoliaPublicClient.readContract({address,abi:ABI,functionName:'revealedSquadHash',args:[id,account],blockNumber}),
    ]);
    setBracket({entrants:b[0],winners:b[1],battles:b[2],count:Number(b[3])});setCommit(c);setRevealed(r!==zeroHash);
  },[address,id,account]);
  useEffect(()=>{setBracket(null);setNotice('');setBackup(null);if(storageKey){try{const saved=localStorage.getItem(storageKey);if(saved)setBackup(JSON.parse(saved));}catch{/* malformed local backup */}}void load().catch(()=>{});},[storageKey,load]);
  const transact=async(fn:'createTournament'|'joinTournament'|'revealSquad'|'advanceWithBattle'|'forfeit',args:readonly unknown[])=>{
    if(!address||!wallet)throw Error('Connect your wallet to the tournament deployment.');
    const hash=await wallet.writeContract({account,chain:sepoliaPublicClient.chain,address,abi:ABI,functionName:fn,args} as Parameters<WalletClient['writeContract']>[0]);
    setNotice(`Transaction submitted: ${hash}. Do not retry until confirmed.`);
    const receipt=await sepoliaPublicClient.waitForTransactionReceipt({hash});if(receipt.status!=='success')throw Error(`Transaction reverted: ${hash}`);return receipt;
  };
  const run=async(label:string,fn:()=>Promise<void>)=>{try{setBusy(label);setNotice('');await fn();}catch(e){const error=e as {shortMessage?:string;message?:string};setNotice(error.shortMessage||error.message||'Tournament action failed.');}finally{setBusy('');}};
  const create=()=>run('Creating on-chain bracket…',async()=>{
    const r=await transact('createTournament',[]);let created:bigint|null=null;
    for(const log of r.logs){if(log.address.toLowerCase()!==address?.toLowerCase())continue;try{const x=decodeEventLog({abi:ABI,data:log.data,topics:log.topics});if(x.eventName==='TournamentCreated')created=x.args.tournamentId;}catch{/* other event */}}
    if(!created)throw Error('Bracket created but ID could not be read; check the transaction.');setIdText(String(created));setNotice(`Tournament #${created} created. Share its ID with four players.`);
  });
  const join=()=>run('Committing your squad…',async()=>{
    if(!id||!storageKey)throw Error('Enter a tournament ID.');
    if(squad.length!==3||new Set(squad).size!==3||squad.some(x=>unavailable.includes(x)||!fighters.some(f=>f.id===x&&!f.burned)))throw Error('Select three available fighters in your Barracks first.');
    let next=backup;
    if(!next){next={ids:[squad[0],squad[1],squad[2]],salt:bytesToHex(crypto.getRandomValues(new Uint8Array(32)))};localStorage.setItem(storageKey,JSON.stringify(next));setBackup(next);}
    const r=await transact('joinTournament',[id,hashCommit(next)]);await load(r.blockNumber);setNotice('Squad committed. Back up your secret before leaving; reveal only when ready.');
  });
  const importBackup=()=>{try{const x=JSON.parse(importText) as Backup;if(!Array.isArray(x.ids)||x.ids.length!==3||x.ids.some(n=>!Number.isSafeInteger(n)||n<=0)||!/^0x[0-9a-fA-F]{64}$/.test(x.salt))throw Error('Invalid backup format');if(commit!==zeroHash&&hashCommit(x).toLowerCase()!==commit.toLowerCase())throw Error('Backup does not match your on-chain commitment.');localStorage.setItem(storageKey,JSON.stringify(x));setBackup(x);setNotice('Backup restored on this device.');}catch(e){setNotice((e as Error).message||'Invalid backup.');}};
  const reveal=()=>run('Revealing your committed squad IDs…',async()=>{if(!id||!backup)throw Error('Restore the original squad backup first.');if(hashCommit(backup).toLowerCase()!==commit.toLowerCase())throw Error('Backup does not match your commitment.');const r=await transact('revealSquad',[id,backup.ids.map(BigInt),backup.salt]);await load(r.blockNumber);setNotice('Squad revealed. IDs are now public; stats remain encrypted.');});
  const advance=(match:number)=>run('Recording the verified arena battle…',async()=>{if(!id||!/^\d+$/.test(battleText)||BigInt(battleText)===0n)throw Error('Enter the verified battle ID.');const r=await transact('advanceWithBattle',[id,match,BigInt(battleText)]);await load(r.blockNumber);setNotice('Bracket advanced using the verified arena result.');});
  const forfeit=(match:number)=>run('Confirming voluntary forfeit…',async()=>{if(!id)throw Error('Enter tournament ID.');const r=await transact('forfeit',[id,match]);await load(r.blockNumber);setNotice('Your match was forfeited.');});
  const slot=bracket?.entrants.findIndex(a=>same(a,account))??-1;
  const matchPlayers=(i:number):Address[]=>!bracket?[]:i===0?[bracket.entrants[0],bracket.entrants[1]]:i===1?[bracket.entrants[2],bracket.entrants[3]]:[bracket.winners[0],bracket.winners[1]];
  return <section className="rounded-2xl border border-amber-600/40 bg-gradient-to-r from-[#170c0c] to-[#09070d] p-5 space-y-4">
    <div><p className="text-[10px] tracking-[.2em] font-black text-amber-400">FOUR-PLAYER · SINGLE ELIMINATION</p><h2 className="font-veil text-xl font-black text-white">SEALED SQUAD TOURNAMENT</h2><p className="text-xs text-stone-300 mt-2">Commit a squad, reveal its IDs, fight via existing lobbies and advance using a paid, proof-verified result. Addresses, revealed IDs and transactions are public; fighter stats remain encrypted. No prizes, seasons or forced timeouts.</p></div>
    {!address?<p className="text-sm text-amber-300">The tournament is not deployed on the current arena yet.</p>:<>
      <div className="flex flex-wrap gap-2 items-end"><button disabled={!!busy} onClick={create} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black disabled:opacity-50">Create tournament</button><label className="text-xs text-stone-400">Tournament ID <input value={idText} onChange={e=>setIdText(e.target.value)} inputMode="numeric" className="w-20 rounded border border-stone-700 bg-black px-2 py-2 text-white" /></label><button disabled={!!busy} onClick={()=>void load().then(()=>setNotice('Bracket refreshed.')).catch(()=>setNotice('Tournament not found or RPC unavailable.'))} className="rounded-lg border border-stone-600 px-3 py-2 text-xs text-white">Refresh</button></div>
      {bracket&&<><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{bracket.entrants.map((entrant,i)=><div key={i} className="rounded-lg border border-stone-700 bg-black/60 p-3 text-xs"><span className="block text-stone-400">SLOT {i+1}</span><strong className="text-white">{same(entrant,ZERO)?'Open':same(entrant,account)?'You':'Sealed entrant'}</strong></div>)}</div><p className="text-xs text-stone-400">{bracket.count}/4 entered. {slot>=0?`You occupy slot ${slot+1}.`:''}</p>
        {slot<0&&bracket.count<4&&<button disabled={!!busy} onClick={join} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Commit current fight squad &amp; join</button>}
        {slot>=0&&!revealed&&<button disabled={!!busy||!backup} onClick={reveal} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-black disabled:opacity-50">Reveal squad IDs</button>}
        {slot>=0&&<p className="text-xs text-amber-200">{revealed?'Squad IDs revealed.':'Your commitment hides IDs only until reveal.'} Fight with the exact same ordered squad in every round.</p>}
        {backup&&<details className="rounded-lg border border-red-800 bg-black/50 p-3 text-xs"><summary className="cursor-pointer font-bold text-amber-200">Back up your private reveal secret</summary><p className="my-2 text-stone-300">Save this private JSON somewhere safe. Losing it before reveal prevents you from proving your squad. Do not share it before reveal.</p><textarea readOnly value={JSON.stringify(backup)} rows={3} className="w-full rounded border border-stone-700 bg-black p-2 font-mono text-stone-300" /></details>}
        {slot>=0&&!revealed&&!backup&&<div className="space-y-2"><textarea value={importText} onChange={e=>setImportText(e.target.value)} placeholder="Paste your private backup JSON" className="w-full rounded border border-stone-700 bg-black p-2 text-xs text-white" /><button onClick={importBackup} className="rounded border border-stone-600 px-3 py-2 text-xs text-white">Restore backup</button></div>}
        {bracket.count===4&&<><div className="grid sm:grid-cols-3 gap-2">{[0,1,2].map(i=>{const ps=matchPlayers(i),winner=bracket.winners[i],ready=ps.length===2&&!same(ps[0],ZERO)&&!same(ps[1],ZERO);const mine=ps.some(p=>same(p,account));return <div key={i} className="rounded-lg border border-stone-700 bg-black/50 p-3 text-xs space-y-2"><div className="font-black text-amber-300">{i===2?'FINAL':`SEMIFINAL ${i+1}`}</div><div className="text-stone-300">{winner&&!same(winner,ZERO)?same(winner,account)?'You advanced':'Winner advanced':ready?'Match ready':'Waiting for earlier results'}</div>{winner&&!same(winner,ZERO)&&bracket.battles[i]>0n&&<div className="text-stone-400">Battle #{String(bracket.battles[i])}</div>}{ready&&same(winner,ZERO)&&<><button disabled={!!busy} onClick={()=>advance(i)} className="block text-amber-300 underline disabled:opacity-50">Advance using battle ID</button>{mine&&<button disabled={!!busy} onClick={()=>forfeit(i)} className="block text-red-300 underline disabled:opacity-50">Voluntarily forfeit</button>}</>}</div>})}</div>
          <label className="text-xs text-stone-400">Verified battle ID <input value={battleText} onChange={e=>setBattleText(e.target.value)} inputMode="numeric" className="w-24 rounded border border-stone-700 bg-black px-2 py-1 text-white" /></label>
          <div className="flex flex-wrap gap-2 items-center"><label className="text-xs text-stone-400">Opponent-shared lobby ID <input value={lobbyText} onChange={e=>setLobbyText(e.target.value)} inputMode="numeric" className="w-24 rounded border border-stone-700 bg-black px-2 py-1 text-white" /></label><button onClick={()=>onChallengeLobby(Number(lobbyText))} className="rounded border border-red-700 px-3 py-2 text-xs font-bold text-white">Prepare anonymous challenge</button></div>
          <p className="text-xs text-stone-400">Coordinate the lobby ID privately. Ordinary lobbies are open to other challengers, so a third party can accept first. The bracket only accepts a verified paid fight between the correct slots and committed squads. No-shows can stall the bracket.</p>
        </>}
      </>}
    </>}{busy&&<p role="status" className="text-xs text-amber-300">{busy}</p>}{notice&&<p role="status" className="break-all text-xs text-stone-200">{notice}</p>}
  </section>;
}
