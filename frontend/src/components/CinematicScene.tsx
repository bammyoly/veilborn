import React, { useEffect, useState } from 'react';

export type CinematicKind = 'fight' | 'victory' | 'defeat' | 'summon-start' | 'summon-end';
const SCENES: Record<CinematicKind, { file:string; title:string; subtitle:string }> = {
  fight: { file:'into-the-realm.mp4', title:'ENTER THE VEIL', subtitle:'Preparing for battle · follow your wallet prompts' },
  victory: { file:'fightvictory.mp4', title:'VICTORY', subtitle:'Result revealed · submit the proof to verify on-chain' },
  defeat: { file:'fightdefeat.mp4', title:'DEFEAT', subtitle:'Result revealed · submit the proof to verify on-chain' },
  'summon-start': { file:'summonstart.mp4', title:'THE ALTAR AWAKENS', subtitle:'Summon request confirmed · prepare to verify your payment' },
  'summon-end': { file:'summonend.mp4', title:'THE VEIL OPENS', subtitle:'Your fighters have been minted · reveal them individually' },
};

/** Optional presentation only. It never initiates, delays, or settles a transaction. */
export function CinematicScene({kind,onDone,status}:{kind:CinematicKind;onDone:()=>void;status?:string|null}) {
  const [reduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{
    if(reduced){onDone();return;}
    // Stalled or blocked media must never trap the player.
    const timer=window.setTimeout(onDone,8000);
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onDone();};
    document.addEventListener('keydown',key);
    return()=>{window.clearTimeout(timer);document.removeEventListener('keydown',key);};
  },[kind,onDone,reduced]);
  if(reduced)return null;
  const scene=SCENES[kind];
  return <div className="fixed inset-0 z-[90] overflow-hidden bg-black" role="dialog" aria-modal="true" aria-label={`${scene.title} cinematic`}>
    <video key={kind} src={`${import.meta.env.BASE_URL}video/${scene.file}`} autoPlay muted playsInline preload="auto" onEnded={onDone} onError={onDone} className="absolute inset-0 h-full w-full object-cover" aria-hidden="true" />
    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/85" />
    <button type="button" onClick={onDone} autoFocus className="absolute right-4 top-4 z-10 rounded-lg border border-white/40 bg-black/80 px-4 py-2 text-xs font-black uppercase text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">Skip scene</button>
    <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 text-center"><h2 className="font-veil text-3xl sm:text-5xl font-black text-white drop-shadow-xl">{scene.title}</h2><p className="mt-2 text-xs font-bold text-amber-200">{scene.subtitle}</p>{status&&<p role="status" className="mx-auto mt-3 w-fit max-w-md rounded-lg border border-amber-500/50 bg-black/85 px-3 py-2 text-xs text-white">{status}</p>}</div>
  </div>;
}
