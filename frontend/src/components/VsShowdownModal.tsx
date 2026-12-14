import React, {useEffect, useState} from 'react';
import { Swords, X, Sparkles } from 'lucide-react';
import { EncryptedOpponentCard, type FighterItem } from './FighterCard';
import { FighterShelf, SquadSlots, useSquadSlots } from './SquadPicker';
import { SquadSelect } from './SavedSquads';
import type { SquadStore } from '../lib/squads';
import { LobbyHostIdentity } from './LobbyHostIdentity';

export interface ShowdownOpponentInfo {
  mode: 'challenge-lobby' | 'host-lobby' | 'shadow-raid'; lobbyId?:number;
  opponentAddress?:`0x${string}`; opponentIsBot?:boolean; opponentName:string; opponentDivisionTitle:string;
  opponentDivisionColor:string; opponentXp:number; opponentWins:number;
  fighterIds:[number,number,number]; fighterHandles:[string,string,string];
  boutTierTitle:string; winnerTotalXp:number; loserEngageXp:number; decryptedScoutLabel?:string;
}
interface Props {
  open:boolean; onClose:()=>void; showdown:ShowdownOpponentInfo|null; playerHandle:string;
  playerDivisionTitle:string; playerDivisionColor:string; playerXp:number; allFighters:FighterItem[];
  selectedSquadIds:number[]; onChangeSquadIds:(ids:number[])=>void; onConfirmFight:()=>void;
  onRunScoutProbe?:(clueType:0|1|2)=>void; onUnlockVeilSight:()=>void; onGoToSummon:()=>void;
  busy?:boolean; status?:string|null; error?:string; submitted?:boolean; squads:SquadStore;
}
export function VsShowdownModal({open,onClose,showdown,playerHandle,playerDivisionTitle,playerXp,allFighters,selectedSquadIds,onChangeSquadIds,onConfirmFight,onUnlockVeilSight,onGoToSummon,busy=false,status,error,submitted=false,squads}:Props){
  const draft=useSquadSlots(selectedSquadIds,onChangeSquadIds);
  const [pickerOpen,setPickerOpen]=useState(false);
  useEffect(()=>{if(open)setPickerOpen(false);},[open]);
  if(!open||!showdown)return null;
  const eligible=(f:FighterItem)=>!f.burned;
  const ready=draft.slots.every(id=>id!==null&&allFighters.some(f=>f.id===id&&eligible(f)));
  const label=showdown.mode==='host-lobby'?'OPEN A FIGHT LOBBY':showdown.mode==='shadow-raid'?'ENTER THE SHADOW RAID':'THE CHALLENGE REALM';
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-2 sm:p-4" role="dialog" aria-modal="true" aria-label="Fighting realm squad selection">
    <div className="fight-realm-scene relative w-full max-w-7xl max-h-[96vh] overflow-y-auto rounded-3xl border border-amber-600/50 shadow-[0_0_80px_rgba(127,29,29,.6)]">
      <div className="relative z-10 p-4 sm:p-6 space-y-5">
        <header className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.24em] text-amber-400">Veil fight lobby · {showdown.mode==='challenge-lobby'?`Lobby #${showdown.lobbyId}`:'Squad preparation'}</p><h2 className="font-veil text-2xl sm:text-3xl font-black text-white">{label}</h2><p className="mt-1 text-xs text-stone-300">Drag your fighters into the lanes, or select a lane and tap a fighter.</p></div><button disabled={busy} onClick={onClose} aria-label="Close fighting realm" className="rounded-xl border border-stone-600 bg-black/80 p-2 text-white disabled:opacity-40"><X className="h-5 w-5"/></button></header>
        <section className="rounded-2xl border border-amber-500/35 bg-black/75 p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-widest text-amber-400">Your barracks · {selectedSquadIds.length}/3 selected</p><h3 className="font-veil text-sm font-bold text-white">SQUAD SELECTION</h3></div><button type="button" aria-expanded={pickerOpen} aria-controls="fight-roster-picker" disabled={busy||submitted} onClick={()=>setPickerOpen(!pickerOpen)} className="rounded-lg border border-amber-600 bg-amber-950/40 px-4 py-2 text-xs font-bold text-amber-100 disabled:opacity-40">{pickerOpen?'Hide fighters':selectedSquadIds.length?'Edit squad':'Choose squad'}</button></div>
          {pickerOpen&&<div id="fight-roster-picker" className="mt-3 space-y-3 border-t border-stone-700 pt-3"><button disabled={busy||submitted} data-sound="unmask" onClick={onUnlockVeilSight} className="rounded-lg border border-stone-600 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50">Unmask fighters</button>
          <SquadSelect store={squads} fighters={allFighters} unavailable={[]} onSelect={onChangeSquadIds} disabled={busy||submitted}/>
          <FighterShelf fighters={allFighters} eligible={eligible} draft={draft} disabled={busy||submitted}/>
          {allFighters.length<3&&<button onClick={()=>{onClose();onGoToSummon();}} className="text-xs font-bold text-amber-300 underline">Summon more fighters</button>}</div>}
        </section>
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-center gap-3">
          <section className="rounded-2xl border border-emerald-500/35 bg-black/80 p-3"><div className="mb-3 flex items-center justify-between gap-2"><div><p className="text-[10px] font-black uppercase tracking-widest text-emerald-300">Your squad</p><h3 className="font-veil text-sm font-black text-white truncate">{playerHandle}</h3></div><span className="text-[10px] text-emerald-200">{playerDivisionTitle} · {playerXp} XP</span></div><SquadSlots fighters={allFighters} eligible={eligible} draft={draft} disabled={busy||submitted}/></section>
          <div className="flex justify-center"><div className="flex h-14 w-14 items-center justify-center rounded-full border border-amber-400 bg-gradient-to-br from-red-700 to-amber-600 font-veil text-xl font-black text-white shadow-[0_0_35px_rgba(239,68,68,.65)]">VS</div></div>
          <section className="rounded-2xl border border-red-500/40 bg-black/80 p-3"><div className="mb-3 flex items-center justify-between"><div><p className="text-[10px] font-black uppercase tracking-widest text-red-300">Opponent squad</p>{showdown.mode==='challenge-lobby'&&showdown.opponentAddress ? <LobbyHostIdentity host={showdown.opponentAddress} handle={showdown.opponentName} isBot={!!showdown.opponentIsBot} compact/> : <h3 className="font-veil text-sm font-black text-white">SEALED CHALLENGER</h3>}</div><span className="text-[10px] text-stone-400">Hidden in UI</span></div><div className="grid grid-cols-3 gap-2">{[0,1,2].map(i=><EncryptedOpponentCard key={i} laneIndex={i} compact/>)}</div><p className="mt-2 text-[10px] text-stone-400">Opponent fighters and stats are not displayed. Wallet addresses, fighter IDs and transaction metadata remain public on-chain.</p></section>
        </div>
        {(busy||error||submitted)&&<div role="status" className={`rounded-xl border p-3 text-xs ${error?'border-red-500 bg-red-950/70 text-red-100':'border-amber-500 bg-black/80 text-amber-100'}`}>{error||status||'Waiting for wallet and network…'}{submitted&&!busy&&<span className="block mt-1">Check the transaction or use battle recovery before retrying.</span>}</div>}
        <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-700 bg-black/80 p-3"><p className="text-xs text-stone-300"><Sparkles className="mr-1 inline h-4 w-4 text-amber-400"/>{showdown.mode==='challenge-lobby'?'100 cSHARD each if funded · winner receives the pot.':showdown.mode==='host-lobby'?'100 cSHARD stake requested.':'Encrypted raid.'} XP is subject to verification and daily limits.</p><button disabled={!ready||busy||submitted} data-sound="challenge" onClick={onConfirmFight} className="veil-btn-glow rounded-xl border border-amber-300 bg-gradient-to-r from-red-700 to-amber-600 px-6 py-3 font-veil text-sm font-black text-white disabled:opacity-40"><Swords className="mr-2 inline h-4 w-4"/>{busy?'CLASH IN PROGRESS':submitted?'BATTLE SUBMITTED':showdown.mode==='host-lobby'?'OPEN LOBBY':'BEGIN COMBAT'}</button></footer>
      </div>
    </div>
  </div>;
}
