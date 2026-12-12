import React, { useEffect, useState } from "react";
import { Swords, Shield, CheckCircle2, XCircle, RotateCcw } from "lucide-react";
import { WarSigilArt } from "./FighterCard";

type Props = { lanes: [boolean, boolean, boolean]; battleId: number };

/** A theatrical visualization of the public result mask—not a simulation of secret stats or damage. */
export function FightReplay({ lanes, battleId }: Props) {
  const [stage, setStage] = useState(0);
  const [run, setRun] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStage(reduce ? 3 : 0);
    if (reduce) return;
    const timers = [1, 2, 3].map((step) => window.setTimeout(() => setStage(current => Math.max(current, step)), step * 1000));
    return () => timers.forEach(window.clearTimeout);
  }, [battleId, run]);
  return <section className="overflow-hidden rounded-2xl border border-red-800/70 bg-gradient-to-b from-[#220d13] via-[#100912] to-black p-4 sm:p-5" aria-label="Cinematic battle replay">
    <div className="flex items-center justify-between gap-2"><div><p className="text-[10px] font-black tracking-[.2em] text-amber-400 uppercase">The veil clash · battle #{battleId}</p><h3 className="font-veil text-lg font-black text-white">THREE LANES. ONE VERDICT.</h3></div><Swords className="h-7 w-7 shrink-0 text-red-400" /></div>
    <p className="mt-1 text-xs text-stone-400">A cinematic recap of the revealed outcome bits—not a reconstruction of hidden stats or damage.</p>
    <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
      {lanes.map((won, index) => {
        const revealed = stage > index;
        return <div key={index} className={`relative overflow-hidden rounded-xl border p-2 sm:p-4 text-center transition-colors duration-500 ${revealed ? won ? "border-emerald-400/70 bg-emerald-950/30" : "border-red-500/70 bg-red-950/40" : "border-stone-700 bg-black/60"}`}>
          <div className="text-[10px] font-black tracking-wider text-stone-400">LANE {index + 1}</div>
          <div className={`mx-auto my-3 flex h-14 items-center justify-center ${revealed ? "fight-replay-strike" : ""}`}>
            {revealed ? won ? <CheckCircle2 className="h-9 w-9 text-emerald-300" /> : <XCircle className="h-9 w-9 text-red-400" /> : <WarSigilArt variant={(["skull", "scorpion", "reaver"] as const)[index]} className="h-10 w-10" />}
          </div>
          <div className={`font-veil text-xs sm:text-sm font-black ${revealed ? won ? "text-emerald-300" : "text-red-300" : "text-stone-400"}`}>{revealed ? won ? "LANE WON" : "LANE LOST" : "VEILED"}</div>
        </div>;
      })}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400"><span className="flex items-center gap-1"><Shield className="h-3.5 w-3.5" /> Opponent portrait and stats stay hidden here.</span><div className="flex gap-3"><button onClick={() => { setStage(0); setRun(v => v + 1); }} className="flex items-center gap-1 font-bold text-amber-300"><RotateCcw className="h-3 w-3" /> Replay</button>{stage < 3 && <button onClick={() => setStage(3)} className="font-bold text-stone-300">Skip animation</button>}</div></div>
  </section>;
}
