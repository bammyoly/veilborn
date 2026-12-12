import React,{useEffect,useRef,useState} from 'react';
import {Search, Swords, RefreshCw} from 'lucide-react';
import {parseAbi,type Address,type Hex,type WalletClient} from 'viem';
import type {ZamaSDK} from '@zama-fhe/sdk';
import {sepoliaPublicClient} from '../lib/zama';
import {BattleRecovery} from './BattleRecovery';

const ABI=parseAbi([
 'function nextBattleId() view returns(uint256)',
 'function battles(uint256 id) view returns(address attacker,address defender,uint40 timestamp,uint8 fightTier,bool isLobbyFight,bool settledOnLeaderboard,uint8 revealedMask,bytes32 encryptedMask)',
]);
type Battle=readonly [Address,Address,number,number,boolean,boolean,number,Hex];
type Entry={id:string;battle:Battle};
type Props={arena:Address;account:Address;wallet:WalletClient|null;sdk:ZamaSDK;enabled:boolean;refresh:()=>Promise<unknown>};
const zero='0x0000000000000000000000000000000000000000';
const max=2n**256n-1n;
const short=(value:string)=>`${value.slice(0,6)}…${value.slice(-4)}`;
const parseId=(value:string)=>{const text=value.trim();if(!/^\d{1,78}$/.test(text))return null;const n=BigInt(text);return n>0n&&n<=max?n:null;};
/** Direct public on-chain lookup; no wallet signature or decryption on search. */
export function FightExplorer({arena,account,wallet,sdk,enabled,refresh}:Props){
 const [query,setQuery]=useState('');const [selected,setSelected]=useState<Entry|null>(null);const [error,setError]=useState('');const [loading,setLoading]=useState(false);const [recent,setRecent]=useState<Entry[]|null>(null);const [recentBusy,setRecentBusy]=useState(false);const seq=useRef(0);const arenaRef=useRef(arena);arenaRef.current=arena;
 useEffect(()=>{seq.current++;setSelected(null);setRecent(null);setQuery('');setError('');},[arena]);
 async function search(text=query){
  const n=parseId(text);const serial=++seq.current;setSelected(null);setError('');
  if(!n){setError('Enter a valid positive fight ID.');setLoading(false);return;}
  setQuery(String(n));setLoading(true);
  try{const result=await sepoliaPublicClient.readContract({address:arena,abi:ABI,functionName:'battles',args:[n]});if(serial!==seq.current||arenaRef.current!==arena)return;if(result[0].toLowerCase()===zero){setError(`Fight #${n} was not found in this arena.`);return;}setSelected({id:String(n),battle:result});}
  catch{if(serial===seq.current)setError('Could not read this fight from Sepolia. Check your connection and try again.');}
  finally{if(serial===seq.current)setLoading(false);}
 }
 async function listRecent(){
  if(recentBusy)return;setRecentBusy(true);setError('');
  try{const next=await sepoliaPublicClient.readContract({address:arena,abi:ABI,functionName:'nextBattleId'});const count=Number(next>13n?12n:next-1n);const rows=await Promise.all(Array.from({length:count},async(_,i)=>{const id=next-1n-BigInt(i);return {id:String(id),battle:await sepoliaPublicClient.readContract({address:arena,abi:ABI,functionName:'battles',args:[id]})};}));if(arenaRef.current===arena)setRecent(rows.filter(x=>x.battle[0].toLowerCase()!==zero));}
  catch{setError('Could not load recent fights from Sepolia. You can still search by ID.');}
  finally{setRecentBusy(false);}
 }
 async function refreshSelected(id:string){try{const result=await sepoliaPublicClient.readContract({address:arena,abi:ABI,functionName:'battles',args:[BigInt(id)]});if(arenaRef.current!==arena)return;setSelected(previous=>previous?.id===id?{id,battle:result}:previous);setRecent(previous=>previous?.map(row=>row.id===id?{id,battle:result}:row)||previous);}catch{setError('The proof transaction was confirmed, but this fight record could not refresh. Search again.');}}
 const record=selected?.battle;const mask=record?Number(record[6]):0;const winner=record&&record[5]&&(mask&16)?(mask&8?record[0]:record[1]):null;
 return <section className="space-y-4 rounded-2xl border border-amber-700/50 bg-gradient-to-br from-[#1b1013] to-black p-4 sm:p-6" aria-labelledby="fight-search-heading">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.22em] text-amber-400">Public on-chain records</p><h2 id="fight-search-heading" className="mt-1 font-veil text-xl font-black text-white">FIND A FIGHT</h2><p className="mt-1 text-xs text-stone-300">Search by fight ID to see its Sepolia status, then decrypt and verify its outcome. Tournament matches use their lobby fight ID.</p></div><span className="rounded-full border border-amber-700/50 bg-black/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">Sepolia · current arena</span></div>
  <form onSubmit={e=>{e.preventDefault();void search();}} className="flex flex-wrap gap-2"><label htmlFor="fight-search-id" className="sr-only">Search fight ID</label><input id="fight-search-id" value={query} onChange={e=>setQuery(e.target.value)} inputMode="numeric" placeholder="Enter fight ID, e.g. 42" className="min-w-0 flex-1 rounded-xl border border-stone-700 bg-black px-4 py-3 text-sm text-white focus:border-amber-400"/><button disabled={loading} type="submit" className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-xs font-black uppercase text-black disabled:opacity-50"><Search className="h-4 w-4"/>{loading?'Searching…':'Search fight'}</button><button type="button" disabled={recentBusy} onClick={()=>void listRecent()} className="inline-flex items-center gap-2 rounded-xl border border-stone-600 px-4 py-3 text-xs font-bold text-stone-200 disabled:opacity-50"><RefreshCw className="h-4 w-4"/>{recentBusy?'Loading…':'Recent fights'}</button></form>
  <p className="text-xs text-stone-400">A fight ID is different from a lobby ID or tournament ID. Searching is read-only; verification needs a wallet approval and gas.</p>
  {error&&<p role="alert" className="rounded-lg border border-red-700/50 bg-red-950/30 p-3 text-xs text-red-200">{error}</p>}
  {recent&&<div className="rounded-xl border border-stone-700 bg-black/50 p-3"><p className="text-xs font-bold text-stone-200">Latest fights in this arena</p><p className="mt-1 text-[11px] text-stone-400">Up to 12 across all players, not a complete personal history.</p>{recent.length?<div className="mt-3 flex flex-wrap gap-2">{recent.map(({id,battle:b})=><button type="button" key={id} onClick={()=>void search(id)} className="rounded-lg border border-stone-600 bg-stone-950 px-3 py-2 text-left text-xs text-stone-200 hover:border-amber-500"><strong className="text-amber-300">#{id}</strong> · {b[4]?'Lobby':'Raid'} · {b[5]?'Verified':'Pending'}</button>)}</div>:<p className="mt-2 text-xs text-stone-400">No fights recorded in this arena yet.</p>}</div>}
  {selected&&record&&<div className="space-y-3 rounded-xl border border-stone-700 bg-black/60 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Swords className="h-4 w-4 text-amber-400"/><strong className="font-veil text-white">FIGHT #{selected.id}</strong></div><span className={`rounded-full border px-3 py-1 text-[10px] font-black uppercase ${record[5]?'border-emerald-600 text-emerald-300':'border-amber-600 text-amber-300'}`}>{record[5]?'Verified on-chain':'Not yet verified'}</span></div>
   <div className="grid gap-2 text-xs text-stone-300 sm:grid-cols-2"><p>Type: <strong className="text-white">{record[4]?'Lobby fight':'Shadow raid'}</strong> · Tier {Number(record[3])}</p><p>Recorded: {new Date(Number(record[2])*1000).toLocaleString()}</p><p className="break-all">Attacker: <span title={record[0]}>{short(record[0])}</span></p><p className="break-all">Defender: <span title={record[1]}>{short(record[1])}</span></p></div>
   <p className="text-xs text-stone-300">{!record[5]?'Outcome is not yet verified on-chain.':winner?`Verified winner: ${winner}`:'Verified as unfunded: no winner or battle XP.'}</p>
   <BattleRecovery key={`${arena}:${selected.id}`} arena={arena} account={account} wallet={wallet} sdk={sdk} enabled={enabled} initialId={selected.id} lockedId onVerified={()=>{void refreshSelected(selected.id);}} refresh={refresh}/>
  </div>}
 </section>;
}
