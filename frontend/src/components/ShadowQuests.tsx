import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Swords,
  Lock,
  Trophy,
  Timer,
  CheckCircle2,
  XCircle,
  Map,
  Flame,
  Droplets,
  Wind,
  Mountain,
  Crown,
  Sparkles,
} from "lucide-react";
import { type FighterItem } from "./FighterCard";
import { FighterShelf, SquadSlots, useSquadSlots } from "./SquadPicker";
import { SquadSelect } from "./SavedSquads";
import type { SquadStore } from "../lib/squads";
import { strongestQuestMembers } from "../lib/questSelection";

// ---------------------------------------------------------------------------
// SHADOW QUESTS — 10 Realms × 5 Stages expedition system.
// Pick 3 combatants, see your success probability, send them on a timed quest.
// Fighters are LOCKED ("ON A QUEST") until the quest resolves. Victory pays
// a tiered bounty of cSHARD + XP. Realms unlock sequentially.
// ---------------------------------------------------------------------------

export interface QuestRealm {
  name: string;
  realm: "Ember" | "Tide" | "Gale" | "Stone";
  tagline: string;
  basePower: number; // required squad power for stage 1
  bountyShards: number; // base bounty for stage 1
  bountyXp: number; // base XP for stage 1
  durationSec: number; // base duration for stage 1
}

export const QUEST_ART = ['ember-wastes','tide-abyss','gale-spires','stone-bastion','ashen-hollow','frostveil-deep','stormreach','voidfen','bloodmere','throne-of-veils'].map(name=>`/art/quest-${name}.jpg`);
export const QUEST_REALMS: QuestRealm[] = [
  { name: "Ember Wastes", realm: "Ember", tagline: "Burning dunes where cinders never cool.", basePower: 150, bountyShards: 25, bountyXp: 20, durationSec: 30 },
  { name: "Tide Abyss", realm: "Tide", tagline: "Drowned ruins beneath a black sea.", basePower: 220, bountyShards: 40, bountyXp: 30, durationSec: 45 },
  { name: "Gale Spires", realm: "Gale", tagline: "Sky-temples lashed by endless storm.", basePower: 300, bountyShards: 60, bountyXp: 45, durationSec: 60 },
  { name: "Stone Bastion", realm: "Stone", tagline: "An unbreakable fortress of living rock.", basePower: 390, bountyShards: 85, bountyXp: 60, durationSec: 75 },
  { name: "Ashen Hollow", realm: "Ember", tagline: "The graveyard of fallen Veilmasters.", basePower: 480, bountyShards: 115, bountyXp: 80, durationSec: 90 },
  { name: "Frostveil Deep", realm: "Tide", tagline: "Glaciers that whisper encrypted secrets.", basePower: 570, bountyShards: 150, bountyXp: 105, durationSec: 110 },
  { name: "Stormreach", realm: "Gale", tagline: "Where lightning crowns the warlords.", basePower: 660, bountyShards: 190, bountyXp: 135, durationSec: 130 },
  { name: "Voidfen", realm: "Stone", tagline: "A marsh where shadows take physical form.", basePower: 760, bountyShards: 240, bountyXp: 170, durationSec: 150 },
  { name: "Bloodmere", realm: "Ember", tagline: "Crimson waters. Only the ruthless return.", basePower: 870, bountyShards: 300, bountyXp: 215, durationSec: 180 },
  { name: "Throne of Veils", realm: "Stone", tagline: "The final seat of encrypted power.", basePower: 1000, bountyShards: 400, bountyXp: 280, durationSec: 240 },
];

export interface QuestStageSpec {
  stageIndex: number; // 0-4
  requiredPower: number;
  bountyShards: number;
  bountyXp: number;
  durationSec: number;
  title: string;
}

const STAGE_TITLES = ["Scout", "Skirmish", "Siege", "Ambush", "Conquest"];

export function getStageSpec(realmIdx: number, stageIdx: number): QuestStageSpec {
  const level = realmIdx * 5 + stageIdx;
  return {
    stageIndex: stageIdx,
    requiredPower: 220 + level * 22,
    bountyShards: 25 + level * 10,
    bountyXp: 20 + level * 7,
    durationSec: 30 + level * 5,
    title: STAGE_TITLES[stageIdx],
  };
}

export interface ActiveQuest {
  realmIndex: number;
  stageIndex: number;
  fighterIds: number[];
  startedAt: number;
  completesAt: number;
  successChance: number; // 0-100
  result?: "victory" | "defeat";
  claimed?: boolean;
}

export interface QuestProgress {
  unlockedRealm: number; // highest unlocked realm index
  completed: Record<string, boolean>; // "realm-stage" -> true
  activeQuest: ActiveQuest | null;
  totalBountyShards: number;
  totalBountyXp: number;
  questsWon: number;
  questsLost: number;
}

const LS_KEY = "veilborn_shadow_quests_v1";

function loadProgress(account: string): QuestProgress {
  try {
    const raw = localStorage.getItem(`${LS_KEY}_${account.toLowerCase()}`);
    if (raw) return JSON.parse(raw) as QuestProgress;
  } catch {
    // ignore
  }
  return {
    unlockedRealm: 0,
    completed: {},
    activeQuest: null,
    totalBountyShards: 0,
    totalBountyXp: 0,
    questsWon: 0,
    questsLost: 0,
  };
}

function saveProgress(account: string, p: QuestProgress) {
  try {
    localStorage.setItem(`${LS_KEY}_${account.toLowerCase()}`, JSON.stringify(p));
  } catch {
    // ignore
  }
}

function squadPower(fighters: FighterItem[], ids: number[]): number {
  return ids.reduce((sum, id) => {
    const f = fighters.find((x) => x.id === id);
    if (!f?.decrypted) return sum;
    return sum + f.decrypted.attack + f.decrypted.defense + f.decrypted.speed;
  }, 0);
}

function successChance(power: number, required: number): number {
  const raw = 50 + ((power - required) / required) * 60;
  return Math.max(5, Math.min(95, Math.round(raw)));
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

const REALM_ICON: Record<string, React.ReactNode> = {
  Ember: <Flame className="w-4 h-4 text-red-400" />,
  Tide: <Droplets className="w-4 h-4 text-cyan-300" />,
  Gale: <Wind className="w-4 h-4 text-emerald-300" />,
  Stone: <Mountain className="w-4 h-4 text-amber-300" />,
};

interface ShadowQuestsProps {
  fighters: FighterItem[];
  account: string;
  reservedIds: number[];
  squads: SquadStore;
  /** IDs of fighters currently locked on an active quest (for "ON A QUEST" badges elsewhere) */
  onLockedChange: (lockedIds: number[]) => void;
}

export const ShadowQuests: React.FC<ShadowQuestsProps> = ({
  fighters,
  account,
  reservedIds,
  squads,
  onLockedChange,
}) => {
  const [progress, setProgress] = useState<QuestProgress>(() => loadProgress(account));
  const [selectedRealm, setSelectedRealm] = useState(0);
  const [selectedStage, setSelectedStage] = useState(0);
  const [squadIds, setSquadIds] = useState<number[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const draft = useSquadSlots(squadIds, setSquadIds);
  const [now, setNow] = useState(Date.now());

  const persist = useCallback((p: QuestProgress) => {
    setProgress(p);
    saveProgress(account, p);
    onLockedChange(p.activeQuest && !p.activeQuest.result ? p.activeQuest.fighterIds : []);
  }, [onLockedChange, account]);

  // Sync locked fighters on mount
  useEffect(() => {
    onLockedChange(progress.activeQuest && !progress.activeQuest.result ? progress.activeQuest.fighterIds : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick countdown
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Resolve quest when timer expires
  useEffect(() => {
    const aq = progress.activeQuest;
    if (!aq || aq.result || now < aq.completesAt) return;
    const roll = Math.random() * 100;
    const result: "victory" | "defeat" = roll < aq.successChance ? "victory" : "defeat";
    persist({
      ...progress,
      activeQuest: { ...aq, result },
      questsWon: progress.questsWon + (result === "victory" ? 1 : 0),
      questsLost: progress.questsLost + (result === "defeat" ? 1 : 0),
    });
  }, [now, progress, persist]);

  const realm = QUEST_REALMS[selectedRealm];
  const stage = getStageSpec(selectedRealm, selectedStage);
  const isRealmUnlocked = selectedRealm <= progress.unlockedRealm;
  const isStageDone = Boolean(progress.completed[`${selectedRealm}-${selectedStage}`]);
  const power = useMemo(() => squadPower(fighters, squadIds), [fighters, squadIds]);
  const chance = squadIds.length === 3 ? successChance(power, stage.requiredPower) : 0;
  const activeQuest = progress.activeQuest;
  const lockedIds = activeQuest && !activeQuest.result ? activeQuest.fighterIds : [];
  const stageUnlocked = selectedStage === 0 || Boolean(progress.completed[`${selectedRealm}-${selectedStage - 1}`]);

  const eligibleFighters = fighters.filter(f => !f.burned && f.decrypted && !lockedIds.includes(f.id) && !reservedIds.includes(f.id));
  const selectStrongest = () => {
    setSquadIds(strongestQuestMembers(eligibleFighters.map(f => ({
      id: f.id,
      power: f.decrypted!.attack + f.decrypted!.defense + f.decrypted!.speed,
    }))));
  };

  const startQuest = () => {
    if (squadIds.length !== 3 || activeQuest || isStageDone || !isRealmUnlocked || !stageUnlocked || squadIds.some(id => reservedIds.includes(id) || !fighters.find(f => f.id === id)?.decrypted)) return;
    setPickerOpen(false);
    const startedAt = Date.now();
    const aq: ActiveQuest = {
      realmIndex: selectedRealm,
      stageIndex: selectedStage,
      fighterIds: [...squadIds],
      startedAt,
      completesAt: startedAt + stage.durationSec * 1000,
      successChance: chance,
    };
    persist({ ...progress, activeQuest: aq });
    setSquadIds([]);
  };

  const claimBounty = () => {
    const aq = progress.activeQuest;
    if (!aq || aq.result !== "victory" || aq.claimed) return;
    const spec = getStageSpec(aq.realmIndex, aq.stageIndex);
    const completed = { ...progress.completed, [`${aq.realmIndex}-${aq.stageIndex}`]: true };
    // Unlock next stage / realm
    let unlockedRealm = progress.unlockedRealm;
    const realmDone = [0, 1, 2, 3, 4].every((s) => completed[`${aq.realmIndex}-${s}`]);
    if (realmDone && aq.realmIndex + 1 < QUEST_REALMS.length) {
      unlockedRealm = Math.max(unlockedRealm, aq.realmIndex + 1);
    }
    persist({
      ...progress,
      completed,
      unlockedRealm,
      activeQuest: { ...aq, claimed: true },
      totalBountyShards: progress.totalBountyShards + spec.bountyShards,
      totalBountyXp: progress.totalBountyXp + spec.bountyXp,
    });

  };

  const dismissQuest = () => {
    persist({ ...progress, activeQuest: null });
  };

  const activeRemaining = activeQuest ? Math.max(0, activeQuest.completesAt - now) : 0;
  const activeSpec = activeQuest
    ? getStageSpec(activeQuest.realmIndex, activeQuest.stageIndex)
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="relative rounded-2xl border border-red-900/50 bg-gradient-to-r from-[#130812] via-[#090d16] to-black p-6 overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_40%,rgba(220,38,38,0.18),transparent_60%)]" />
        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-widest text-cyan-400 flex items-center gap-1.5">
              <Map className="w-4 h-4" /> 10 Realms · 5 Stages Each · Local Prototype
            </span>
            <h1 className="font-veil text-2xl sm:text-3xl font-black text-white">
              SHADOW QUESTS
            </h1>
            <p className="text-sm text-stone-300 max-w-2xl">
              Choose 3 combatants, check your <strong className="text-amber-300">success probability</strong>,
              and send them into the Veil. Your warriors are{" "}
              <strong className="text-red-300">locked on the quest</strong> until it resolves — they
              cannot fight in the Lobby while away. A victory records a simulated, tiered bounty.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-mono">
            <span className="px-3 py-2 rounded-xl bg-black/60 border border-amber-500/40 text-amber-300 font-bold">
              Simulated Bounty: {progress.totalBountyShards} cSHARD · {progress.totalBountyXp} XP
            </span>
            <span className="px-3 py-2 rounded-xl bg-black/60 border border-emerald-500/40 text-emerald-300 font-bold">
              {progress.questsWon}W / {progress.questsLost}L
            </span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-amber-700/60 bg-amber-950/25 p-4 text-sm text-amber-100">Prototype only: progress, timers and random outcomes are stored in this browser. Locks apply only in this interface, not on-chain or on other devices. Bounties are simulated and do not credit real cSHARD or leaderboard XP.</div>

      <details className="rounded-xl border border-stone-800 bg-stone-950 p-4 text-sm text-stone-300">
        <summary className="cursor-pointer font-bold text-amber-200">How to play &amp; understand your odds</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li>Choose an unlocked realm and stage, then unmask and select three available combatants.</li>
          <li>The estimate compares your squad’s combined attack, defense and speed with the stage target. It is capped between 5% and 95%.</li>
          <li>Start the timed quest. When the timer ends, view the result and record a simulated bounty on victory; win every stage to unlock the next realm.</li>
        </ol>
        <p className="mt-3 text-xs text-stone-400">Prototype fairness: results use browser randomness, not verifiable on-chain randomness. A higher chance is not a guarantee.</p>
      </details>

      {/* Active Quest Banner */}
      {activeQuest && activeSpec && (
        <div className="rounded-2xl border-2 border-amber-500/60 bg-gradient-to-r from-amber-950/30 via-[#0d0a06] to-black p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-amber-400">
                Active Quest · {QUEST_REALMS[activeQuest.realmIndex].name} · Stage{" "}
                {activeQuest.stageIndex + 1} ({activeSpec.title})
              </span>
              <h3 className="font-veil text-xl font-black text-white mt-0.5">
                {activeQuest.result
                  ? activeQuest.result === "victory"
                    ? "VICTORY! The Veil Yields Its Bounty"
                    : "DEFEAT — The Veil Claims Its Toll"
                  : "Your warriors are deep in the Veil…"}
              </h3>
            </div>
            {!activeQuest.result && (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-black/70 border border-amber-400/50">
                <Timer className="w-4 h-4 text-amber-300 animate-pulse" />
                <span className="font-mono font-black text-amber-200">
                  {formatCountdown(activeRemaining)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeQuest.fighterIds.map((id) => {
              const f = fighters.find((x) => x.id === id);
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/70 border border-amber-500/40 text-xs font-bold text-amber-200"
                >
                  {!activeQuest.result && <Lock className="w-3 h-3" />}
                  {f?.decrypted?.name || `Warrior #${id}`} · {activeQuest.result ? "RETURNED" : "ON A QUEST"}
                </span>
              );
            })}
          </div>

          {!activeQuest.result && (
            <div>
              <div className="flex justify-between text-[11px] font-mono font-bold mb-1">
                <span className="text-stone-400">Quest Progress</span>
                <span className="text-amber-300">
                  {Math.round(
                    ((Date.now() - activeQuest.startedAt) /
                      (activeQuest.completesAt - activeQuest.startedAt)) *
                      100,
                  )}
                  %
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-stone-900 border border-stone-700 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-600 to-amber-400 transition-all duration-1000"
                  style={{
                    width: `${Math.min(
                      100,
                      ((Date.now() - activeQuest.startedAt) /
                        (activeQuest.completesAt - activeQuest.startedAt)) *
                        100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {activeQuest.result === "victory" && !activeQuest.claimed && (
            <button
              type="button"
              onClick={claimBounty}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-amber-600 hover:brightness-110 border-2 border-amber-300/70 font-veil text-sm font-black uppercase tracking-wider text-white flex items-center justify-center gap-2 veil-btn-glow"
            >
              <Trophy className="w-5 h-5" />
              Record simulated bounty: {activeSpec.bountyShards} cSHARD + {activeSpec.bountyXp} XP
            </button>
          )}
          {activeQuest.result === "victory" && activeQuest.claimed && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Simulated bounty recorded: +{activeSpec.bountyShards} cSHARD · +{activeSpec.bountyXp} XP
              </span>
              <button
                type="button"
                onClick={dismissQuest}
                className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-xs font-bold uppercase text-white"
              >
                Dismiss
              </button>
            </div>
          )}
          {activeQuest.result === "defeat" && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-bold text-red-300 flex items-center gap-1.5">
                <XCircle className="w-4 h-4" />
                Defeat — your warriors return empty-handed. No bounty.
              </span>
              <button
                type="button"
                onClick={dismissQuest}
                className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-xs font-bold uppercase text-white"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* Realm Selector */}
      <div className="space-y-3">
        <h2 className="font-veil text-lg font-black text-white flex items-center gap-2">
          <Map className="w-5 h-5 text-amber-400" /> CHOOSE A REALM
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {QUEST_REALMS.map((r, idx) => {
            const unlocked = idx <= progress.unlockedRealm;
            const realmDone = [0, 1, 2, 3, 4].every((s) => progress.completed[`${idx}-${s}`]);
            const selected = idx === selectedRealm;
            return (
              <button
                key={r.name}
                style={{backgroundImage:`linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.88)),url(${QUEST_ART[idx]})`,backgroundSize:'cover',backgroundPosition:'center'}}
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  setSelectedRealm(idx);
                  setSelectedStage(0);
                }}
                className={`relative rounded-2xl border-2 p-3.5 text-left transition ${
                  selected
                    ? "border-amber-400 bg-amber-950/30"
                    : unlocked
                      ? "border-stone-800 hover:border-red-500/60 bg-stone-950"
                      : "border-stone-900 bg-black/50 opacity-50 cursor-not-allowed"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-stone-500">REALM {idx + 1}</span>
                  {unlocked ? (
                    realmDone ? (
                      <Crown className="w-4 h-4 text-amber-300" />
                    ) : (
                      REALM_ICON[r.realm]
                    )
                  ) : (
                    <Lock className="w-4 h-4 text-stone-600" />
                  )}
                </div>
                <div className="font-veil text-sm font-black text-white mt-1">{r.name}</div>
                <div className="text-[10px] text-stone-400 mt-0.5 leading-snug">{r.tagline}</div>
                <div className="flex gap-1 mt-2">
                  {[0, 1, 2, 3, 4].map((s) => (
                    <span
                      key={s}
                      className={`h-1.5 flex-1 rounded-full ${
                        progress.completed[`${idx}-${s}`] ? "bg-emerald-500" : "bg-stone-800"
                      }`}
                    />
                  ))}
                </div>
                {!unlocked && (
                  <div className="text-[10px] font-bold text-stone-500 mt-1.5 uppercase">
                    Complete Realm {idx} to unlock
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage Selector + Squad Picker */}
      {isRealmUnlocked && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Stages */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950 p-5 space-y-4">
            <h3 className="font-veil text-base font-black text-white">
              {realm.name} — 5 STAGES
            </h3>
            <div className="space-y-2.5">
              {[0, 1, 2, 3, 4].map((s) => {
                const spec = getStageSpec(selectedRealm, s);
                const done = Boolean(progress.completed[`${selectedRealm}-${s}`]);
                const selected = s === selectedStage;
                const stageAvailable = s === 0 || Boolean(progress.completed[`${selectedRealm}-${s - 1}`]);
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={!stageAvailable}
                    onClick={() => setSelectedStage(s)}
                    className={`w-full rounded-xl border-2 p-3.5 text-left transition ${
                      selected
                        ? "border-amber-400 bg-amber-950/25"
                        : "border-stone-800 hover:border-stone-600 bg-black/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-sm text-white flex items-center gap-2">
                        Stage {s + 1} · {spec.title} {!stageAvailable && " · LOCKED"}
                        {done && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </span>
                      <span className="text-[11px] font-mono text-stone-400">
                        {formatCountdown(spec.durationSec * 1000)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[11px] font-mono">
                      <span className="text-red-300">Target Power: {spec.requiredPower}</span>
                      <span className="text-amber-300">Bounty: {spec.bountyShards} cSHARD</span>
                      <span className="text-emerald-300">+{spec.bountyXp} XP</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Squad Picker + Probability */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950 p-5 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2"><div><h3 className="font-veil text-base font-black text-white">QUEST SQUAD</h3><p className="text-xs text-stone-400">{squadIds.length===3?squadIds.map(id=>`#${id}`).join(' · '):`${squadIds.length} of 3 selected`}</p></div><button type="button" aria-expanded={pickerOpen} aria-controls="local-quest-picker" onClick={()=>setPickerOpen(!pickerOpen)} className="rounded-lg border border-amber-600 bg-amber-950/30 px-4 py-2 text-xs font-bold text-amber-200">{pickerOpen?'Hide squad selector':squadIds.length?'Edit squad':'Choose squad'}</button></div>
            {pickerOpen&&<div id="local-quest-picker" className="space-y-3 border-t border-stone-800 pt-3"><p className="text-xs text-stone-400">Drag fighters into slots, or select a slot and tap a fighter. Unmask first; reserved fighters are unavailable.</p>
            <div className="flex flex-wrap gap-2"><button type="button" disabled={eligibleFighters.length < 3 || !!activeQuest} onClick={selectStrongest} className="rounded-lg border border-amber-500/60 bg-amber-950/40 px-3 py-2 text-xs font-bold text-amber-100 disabled:opacity-40">Select strongest 3</button><button type="button" disabled={!squadIds.length || !!activeQuest} onClick={() => setSquadIds([])} className="rounded-lg border border-stone-600 bg-stone-900 px-3 py-2 text-xs font-bold text-stone-200 disabled:opacity-40">Clear selection</button></div>
            <SquadSelect store={squads} fighters={fighters} unavailable={[...reservedIds,...lockedIds,...fighters.filter(f=>!f.decrypted).map(f=>f.id)]} onSelect={setSquadIds} disabled={!!activeQuest}/>
            <div className="max-w-2xl mx-auto"><SquadSlots fighters={fighters} eligible={f=>eligibleFighters.some(x=>x.id===f.id)} draft={draft} disabled={!!activeQuest} label="Quest squad" /></div>
            <p className="text-xs text-amber-300">Scroll within the roster to see all your fighters.</p>
            <FighterShelf fighters={fighters} eligible={f=>eligibleFighters.some(x=>x.id===f.id)} draft={draft} disabled={!!activeQuest} layout="grid"/>
            {eligibleFighters.length < 3 && !activeQuest && <p className="text-xs text-stone-400">You need at least three unmasked, available fighters to start a quest.</p>}</div>}

            {/* Success Probability Bar */}
            <div className="rounded-xl border border-stone-800 bg-black/60 p-4 space-y-2">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-stone-300 uppercase tracking-wider">
                  Success Probability
                </span>
                <span
                  className={`font-mono font-black ${
                    squadIds.length < 3
                      ? "text-stone-500"
                      : chance >= 70
                        ? "text-emerald-400"
                        : chance >= 45
                          ? "text-amber-300"
                          : "text-red-400"
                  }`}
                >
                  {squadIds.length < 3 ? "—" : `${chance}%`}
                </span>
              </div>
              <div className="h-4 rounded-full bg-stone-900 border border-stone-700 overflow-hidden relative">
                <div
                  className={`h-full transition-all duration-500 ${
                    chance >= 70
                      ? "bg-gradient-to-r from-emerald-700 to-emerald-400"
                      : chance >= 45
                        ? "bg-gradient-to-r from-amber-700 to-amber-400"
                        : "bg-gradient-to-r from-red-800 to-red-500"
                  }`}
                  style={{ width: squadIds.length === 3 ? `${chance}%` : "0%" }}
                />

              </div>
              <p className="text-[10px] text-stone-500">Estimate based on your unmasked squad’s combined ATK, DEF and SPD versus the stage target; capped at 5–95%.</p>
              <div className="flex justify-between text-[10px] font-mono text-stone-500">
                <span>
                  Squad Power: <strong className="text-stone-300">{power}</strong>
                </span>
                <span>
                  Target: <strong className="text-red-300">{stage.requiredPower}</strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={squadIds.length !== 3 || Boolean(activeQuest) || isStageDone || !stageUnlocked || squadIds.some(id => reservedIds.includes(id) || !fighters.find(f => f.id === id)?.decrypted)}
              onClick={startQuest}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 disabled:opacity-40 hover:brightness-110 border border-amber-300/70 font-veil text-sm font-black uppercase tracking-wider text-white flex items-center justify-center gap-2 transition"
            >
              <Swords className="w-4 h-4" />
              {activeQuest
                ? "Quest In Progress…"
                : isStageDone
                  ? "Stage completed"
                  : `Begin Quest · ${formatCountdown(stage.durationSec * 1000)}`}
            </button>
            {isStageDone && (
              <p className="text-[11px] text-stone-500 text-center">
                Stage already conquered. Select the next stage.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Footer hint */}
      <div className="flex items-center gap-2 text-xs text-stone-500">
        <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          Stronger squads raise your odds. Complete all 5 stages of a realm to unlock the next.
          Locked warriors cannot be used in the Veil Fight Lobby until their quest resolves.
        </span>
      </div>
    </div>
  );
};
