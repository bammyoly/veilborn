import React, { useEffect } from 'react';
import { Sparkles, Swords } from 'lucide-react';
type Realm = 'roster'|'summon'|'lobby'|'tournaments'|'forge'|'ambush'|'shop'|'leaderboard'|'challenge';
const REALMS:Record<Realm,{title:string;image:string}>={
  roster:{title:'THE COMMANDER BARRACKS',image:'quest-stone-bastion.jpg'},
  summon:{title:'THE SUMMONING REALM',image:'summon-realm.jpg'},
  lobby:{title:'THE VEIL LOBBY',image:'fight-realm.jpg'},
  tournaments:{title:'THE TOURNAMENT REALM',image:'fight-realm.jpg'},
  forge:{title:'THE TWIN FORGE',image:'quest-ember-wastes.jpg'},
  ambush:{title:'THE SHADOW QUESTS',image:'quest-voidfen.jpg'},
  shop:{title:'THE SHARD SANCTUM',image:'quest-frostveil-deep.jpg'},
  leaderboard:{title:'THE HALL OF CHAMPIONS',image:'quest-throne-of-veils.jpg'},
  challenge:{title:'THE CHALLENGE REALM',image:'fight-realm.jpg'},
};
export function RealmEntrance({realm,onDone}:{realm:Realm;onDone:()=>void}){
  useEffect(()=>{const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;const timer=window.setTimeout(onDone,reduced?150:1900);return()=>window.clearTimeout(timer);},[realm,onDone]);
  const scene=REALMS[realm];
  return <div className={`realm-entrance realm-entrance--${realm} fixed inset-0 z-[80] flex items-center justify-center overflow-hidden bg-black`} role="status" aria-label={`Entering ${scene.title}`}>
    <div className="realm-entrance-art absolute inset-0" style={{backgroundImage:`linear-gradient(180deg,rgba(0,0,0,.55),rgba(0,0,0,.25),rgba(0,0,0,.9)),url(/art/${scene.image})`}}/>
    <div className="realm-entrance-ring absolute h-72 w-72 rounded-full border border-amber-300/60 shadow-[0_0_80px_#dc262688,inset_0_0_80px_#f59e0b44]"/>
    <div className="relative z-10 text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-amber-300/60 bg-black/70 text-amber-300">{realm==='summon'?<Sparkles/>:<Swords/>}</div><p className="text-xs font-black uppercase tracking-[.32em] text-amber-300">Crossing the veil</p><h2 className="mt-2 font-veil text-3xl sm:text-5xl font-black text-white">{scene.title}</h2></div>
    <button onClick={onDone} className="absolute right-5 top-5 z-20 rounded-lg border border-stone-500 bg-black/80 px-3 py-2 text-xs font-bold text-white">Skip</button>
  </div>;
}
