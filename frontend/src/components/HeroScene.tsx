import React,{useEffect,useRef,useState} from 'react';
import {Pause,Play} from 'lucide-react';

/** Decorative, muted footage; the still image remains usable if motion is reduced or video fails. */
export function HeroScene(){
 const [reduced,setReduced]=useState(()=>typeof window==='undefined'||typeof window.matchMedia!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const [paused,setPaused]=useState(false),[ready,setReady]=useState(false),[failed,setFailed]=useState(false);
 const video=useRef<HTMLVideoElement>(null);
 useEffect(()=>{if(typeof window.matchMedia!=='function')return;const m=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReduced(m.matches);update();m.addEventListener?.('change',update);return()=>m.removeEventListener?.('change',update);},[]);
 useEffect(()=>{const v=video.current;if(!v)return;const update=()=>{if(paused||document.hidden)v.pause();else void v.play().catch(()=>{});};update();document.addEventListener('visibilitychange',update);return()=>{document.removeEventListener('visibilitychange',update);v.pause();};},[paused,reduced]);
 return <>
  <img src={`${import.meta.env.BASE_URL}art/hero-arena.jpg`} alt="" aria-hidden="true" className="landing-hero-art absolute inset-0 h-full w-full scale-105 object-cover object-center brightness-90"/>
  {!reduced&&!failed&&<video ref={video} src={`${import.meta.env.BASE_URL}video/heroscene.mp4`} autoPlay muted loop playsInline preload="metadata" aria-hidden="true" onCanPlay={()=>setReady(true)} onError={()=>{setFailed(true);setReady(false);}} className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${ready?'opacity-100':'opacity-0'}`}/>}
  {!reduced&&!failed&&<button type="button" onClick={()=>setPaused(x=>!x)} aria-label={paused?'Play background scene':'Pause background scene'} className="absolute bottom-4 right-4 z-30 rounded-full border border-white/25 bg-black/65 p-2.5 text-stone-200 hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">{paused?<Play className="h-4 w-4"/>:<Pause className="h-4 w-4"/>}</button>}
 </>;
}
