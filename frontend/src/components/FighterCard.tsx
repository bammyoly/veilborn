import React from "react";
import {
  Shield,
  Swords,
  Zap,
  Flame,
  Droplets,
  Wind,
  Mountain,
  Sparkles,
  X,
  Eye,
  Wand2,
  Skull,
  Gem,
  Crown,
  Award,
} from "lucide-react";
import {
  FIGHTER_ROSTER,
  type Realm,
  type Rarity,
  type UnpackedFighter,
} from "../contracts";

export interface FighterItem {
  id: number;
  owner: string;
  burned: boolean;
  handle: `0x${string}`;
  decrypted?: UnpackedFighter;
}

const REALM_BEATS: Record<Realm, { beats: Realm; color: string; badgeBg: string }> = {
  Ember: { beats: "Tide", color: "text-red-400", badgeBg: "bg-red-950/90 border-red-500/50" },
  Tide: { beats: "Gale", color: "text-cyan-300", badgeBg: "bg-cyan-950/90 border-cyan-500/50" },
  Gale: {
    beats: "Stone",
    color: "text-emerald-300",
    badgeBg: "bg-emerald-950/90 border-emerald-500/50",
  },
  Stone: {
    beats: "Ember",
    color: "text-amber-300",
    badgeBg: "bg-amber-950/90 border-amber-500/50",
  },
};

export const RARITY_HIERARCHY_STYLES: Record<
  Rarity,
  {
    tierName: string;
    outerFrameClass: string;
    innerBorderClass: string;
    badgeClass: string;
    headerBannerClass: string;
    pwrBadgeClass: string;
    abilityStripClass: string;
    powerHint: string;
    cornerColor: string;
  }
> = {
  Dud: {
    tierName: "ASH HUSK",
    outerFrameClass: "bg-stone-800 p-[2px]",
    innerBorderClass: "border-stone-800",
    badgeClass: "bg-stone-900 text-stone-500 border-stone-700",
    headerBannerClass: "from-stone-900 to-black",
    pwrBadgeClass: "bg-stone-900 border-stone-700 text-stone-400",
    abilityStripClass: "bg-stone-900 border-stone-800 text-stone-400",
    powerHint: "0",
    cornerColor: "border-stone-600",
  },
  Common: {
    tierName: "BRONZE TIER",
    outerFrameClass: "card-tier-bronze p-[3px]",
    innerBorderClass: "border-[#cd7f32]/60",
    badgeClass:
      "bg-gradient-to-r from-[#4a260b] via-[#7c4318] to-[#4a260b] text-[#ffd7b0] border-[#e0954e]/80 shadow-md",
    headerBannerClass: "from-[#2c1708] via-[#130c08] to-[#09070b]",
    pwrBadgeClass: "bg-[#241307]/95 border-[#cd7f32]/70 text-[#ffcca0]",
    abilityStripClass: "bg-[#241307]/70 border-[#cd7f32]/45 text-[#f7cba4]",
    powerHint: "~90–135 Base",
    cornerColor: "border-[#e3a869]",
  },
  Rare: {
    tierName: "SILVER TIER",
    outerFrameClass: "card-tier-silver p-[3.5px]",
    innerBorderClass: "border-slate-300/75",
    badgeClass:
      "bg-gradient-to-r from-slate-800 via-slate-600 to-slate-800 text-white border-slate-200/90 shadow-md",
    headerBannerClass: "from-slate-900 via-[#101520] to-[#08090f]",
    pwrBadgeClass: "bg-slate-900/95 border-slate-300/75 text-slate-100",
    abilityStripClass: "bg-slate-900/75 border-slate-400/50 text-slate-100",
    powerHint: "~165–210 Base",
    cornerColor: "border-white",
  },
  Epic: {
    tierName: "GOLD TIER",
    outerFrameClass: "card-tier-gold p-[3.5px]",
    innerBorderClass: "border-amber-300/85",
    badgeClass:
      "bg-gradient-to-r from-amber-900 via-amber-600 to-amber-900 text-amber-100 border-yellow-300 shadow-lg",
    headerBannerClass: "from-[#2e1c05] via-[#170f06] to-[#09070c]",
    pwrBadgeClass: "bg-amber-950/95 border-amber-300/80 text-yellow-200",
    abilityStripClass: "bg-amber-950/55 border-amber-400/60 text-amber-100",
    powerHint: "~255–300 Base",
    cornerColor: "border-yellow-200",
  },
  Legendary: {
    tierName: "DIAMOND TIER",
    outerFrameClass: "card-tier-diamond p-[4px]",
    innerBorderClass: "border-cyan-200/90",
    badgeClass:
      "bg-gradient-to-r from-cyan-900 via-sky-500 to-fuchsia-800 text-white border-white shadow-[0_0_16px_rgba(103,232,249,0.85)]",
    headerBannerClass: "from-[#082638] via-[#160d29] to-[#07060c]",
    pwrBadgeClass: "bg-cyan-950/95 border-cyan-200 text-cyan-100 shadow-[0_0_12px_rgba(103,232,249,0.5)]",
    abilityStripClass:
      "bg-gradient-to-r from-cyan-950/75 via-fuchsia-950/55 to-cyan-950/75 border-cyan-300/70 text-cyan-100",
    powerHint: "~375–420+ Base",
    cornerColor: "border-cyan-100",
  },
};

function RealmIcon({ realm, className = "w-4 h-4" }: { realm: Realm; className?: string }) {
  switch (realm) {
    case "Ember":
      return <Flame className={className} />;
    case "Tide":
      return <Droplets className={className} />;
    case "Gale":
      return <Wind className={className} />;
    case "Stone":
      return <Mountain className={className} />;
  }
}

function TierEmblemIcon({ rarity, className = "w-3.5 h-3.5" }: { rarity: Rarity; className?: string }) {
  switch (rarity) {
    case "Legendary":
      return <Gem className={`${className} text-cyan-200 animate-pulse`} />;
    case "Epic":
      return <Crown className={`${className} text-yellow-200`} />;
    case "Rare":
      return <Sparkles className={`${className} text-slate-100`} />;
    default:
      return <Award className={`${className} text-[#f3b57d]`} />;
  }
}

/**
 * Custom War-Scorpion / Venom Stinger / Abyssal Reaver SVG Sigils for Encrypted Fighters
 * (Replaces generic lock icons with fierce dark-fantasy combat emblems)
 */
export const WarSigilArt: React.FC<{
  variant?: "skull" | "scorpion" | "reaver";
  className?: string;
}> = ({ variant = "skull", className = "w-12 h-12" }) => {
  if (variant === "scorpion") {
    // Fierce Armored War-Scorpion Stinger SVG
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M32 6C38 6 44 10 44 16C44 21 39 24 35 27L39 33C45 31 51 26 54 19C56 26 53 35 46 39L52 46C45 46 40 43 37 39L32 45L27 39C24 43 19 46 12 46L18 39C11 35 8 26 10 19C13 26 19 31 25 33L29 27C25 24 20 21 20 16C20 10 26 6 32 6Z"
          stroke="url(#scorpGrad)"
          strokeWidth="2.5"
          fill="rgba(220,38,38,0.18)"
        />
        <path
          d="M32 2L36 11L32 15L28 11L32 2Z"
          fill="#fbbf24"
          stroke="#ef4444"
          strokeWidth="1.5"
        />
        <circle cx="28" cy="32" r="2" fill="#fde047" />
        <circle cx="36" cy="32" r="2" fill="#fde047" />
        <path
          d="M22 50L32 58L42 50"
          stroke="#f59e0b"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="scorpGrad" x1="10" y1="6" x2="54" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fbbf24" />
            <stop offset="0.5" stopColor="#ef4444" />
            <stop offset="1" stopColor="#991b1b" />
          </linearGradient>
        </defs>
      </svg>
    );
  }

  if (variant === "reaver") {
    // Twin Crossed Cleavers + Horned War Helm SVG
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M10 12L54 52M54 12L10 52"
          stroke="#f59e0b"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M18 16C18 16 24 10 32 10C40 10 46 16 46 16L50 32L42 48L32 54L22 48L14 32L18 16Z"
          fill="rgba(127,29,29,0.55)"
          stroke="#ef4444"
          strokeWidth="2.5"
        />
        <path d="M22 28L29 31L22 34V28Z" fill="#fde047" />
        <path d="M42 28L35 31L42 34V28Z" fill="#fde047" />
        <path d="M26 42H38" stroke="#fca5a5" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  // Default: Blazing Horned Crimson Skull Sigil
  return (
    <div className="relative flex items-center justify-center">
      <Skull className={`${className} text-red-500 drop-shadow-[0_0_14px_rgba(239,68,68,0.85)]`} />
      <Swords className="w-6 h-6 text-amber-300 absolute -bottom-1.5 drop-shadow" />
    </div>
  );
};

function resolveFighterArt(decrypted: UnpackedFighter): string {
  if (decrypted.image && decrypted.image.startsWith("/art/")) {
    return decrypted.image;
  }
  const fallback = FIGHTER_ROSTER[decrypted.archetypeId]?.image;
  return fallback || "/art/fighter-0-kaelen.jpg";
}

interface FighterCardProps {
  fighter: FighterItem;
  badgeText?: string;
  badgeColor?: string;
  selected?: boolean;
  disabled?: boolean;
  animateReveal?: boolean;
  /** Compact mode: smaller portrait, tighter plate — ideal for dense Barracks grids */
  compact?: boolean;
  /** Hide the dossier control when the card is embedded inside a selection button. */
  selectionMode?: boolean;
  onClick?: () => void;
  onInspectClick?: () => void;
  onDecryptClick?: () => void;
}

export const FighterCard: React.FC<FighterCardProps> = ({
  fighter,
  badgeText,
  badgeColor = "bg-red-600 text-white",
  selected = false,
  disabled = false,
  animateReveal = false,
  compact = false,
  selectionMode = false,
  onClick,
  onInspectClick,
  onDecryptClick,
}) => {
  const sigilVariant: "skull" | "scorpion" | "reaver" =
    fighter.id % 3 === 0 ? "skull" : fighter.id % 3 === 1 ? "scorpion" : "reaver";

  // SEALED / UNDECRYPTED COMBATANT — NO LOCK ICON, FIERCE WAR SIGIL INSTEAD
  if (!fighter.decrypted) {
    return (
      <div
        onClick={!disabled ? onClick || onInspectClick : undefined}
        className={`group relative ${compact ? "" : "h-full"} rounded-2xl p-[3px] bg-gradient-to-b from-red-700 via-amber-700/60 to-red-950 transition-all duration-300 ${
          selected
            ? "ring-2 ring-amber-400 -translate-y-1.5 shadow-[0_0_32px_rgba(245,158,11,0.5)]"
            : "hover:-translate-y-1 shadow-[0_10px_28px_-6px_rgba(220,38,38,0.45)]"
        } ${disabled ? "opacity-35 pointer-events-none" : onClick || onInspectClick ? "cursor-pointer" : ""}`}
      >
        {badgeText && (
          <span
            className={`absolute -top-2.5 right-3 z-20 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-widest shadow-lg ${badgeColor}`}
          >
            {badgeText}
          </span>
        )}

        <div className="rounded-[13px] bg-gradient-to-b from-[#17090e] via-[#0b070f] to-[#050408] p-4 flex flex-col justify-between min-h-[380px] h-full relative overflow-hidden">
          {/* Ambient Blood Mist Radial */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(220,38,38,0.22),transparent_65%)]" />

          <div className="relative z-10 flex items-center justify-between text-xs">
            <span className="font-mono text-stone-300 font-bold">COMBATANT #{fighter.id}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/90 border border-red-500/50 text-amber-300 text-[10px] font-black uppercase tracking-wider">
              <Flame className="w-3 h-3 text-red-400" /> VEIL SHROUDED
            </span>
          </div>

          <div className="relative z-10 my-5 flex flex-col items-center text-center">
            <div className="w-24 h-24 rounded-full bg-gradient-to-b from-red-950/80 to-black border-2 border-red-500/60 flex items-center justify-center mb-3 shadow-[0_0_30px_rgba(220,38,38,0.5)] animate-sigil-float">
              <WarSigilArt variant={sigilVariant} className="w-12 h-12" />
            </div>
            <p className="font-veil text-base font-black text-white tracking-wider">
              VEIL-BOUND WARRIOR
            </p>
            <p className="text-xs text-stone-400 mt-1 max-w-[215px]">
              Rarity &amp; Combat Power sealed on Sepolia
            </p>
          </div>

          <div className="relative z-10 space-y-2">
            <div className="rounded-lg bg-black/80 border border-red-950/80 px-2.5 py-1.5 font-mono text-[10px] text-stone-400 truncate">
              {fighter.handle}
            </div>
            {onDecryptClick && (
              <button
                type="button"
                data-sound="unmask"
                onClick={(e) => {
                  e.stopPropagation();
                  onDecryptClick();
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider transition flex items-center justify-center gap-1.5 shadow-lg"
              >
                <Swords className="w-3.5 h-3.5 text-amber-200" />
                Unmask Warrior Soul
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const {
    name,
    weapon,
    abilityName,
    realm,
    rarity,
    attack,
    defense,
    speed,
    forgeGen,
  } = fighter.decrypted;
  const artSrc = resolveFighterArt(fighter.decrypted);
  const tierStyle = RARITY_HIERARCHY_STYLES[rarity];
  const rMeta = REALM_BEATS[realm];
  const totalPower = attack + defense + speed;

  if (rarity === "Dud") {
    return (
      <div className={`${compact ? "" : "h-full"} min-h-[380px] rounded-xl border border-stone-800 bg-stone-950/70 p-4 opacity-60`}>
        <div className="font-mono text-xs text-stone-500">COMBATANT #{fighter.id} · UNRECOGNIZED DATA</div>
        <p className="text-xs text-stone-400 mt-2">
          This revealed data could not be recognized. Its cause is not yet known. Please save the summon transaction hash and contact support before making another summon.
        </p>
      </div>
    );
  }

  return (
    <div
      onClick={!disabled ? onClick : undefined}
      className={`fighter-card-frame group relative ${compact ? "" : "h-full"} rounded-2xl ${tierStyle.outerFrameClass} transition-all duration-300 ${
        animateReveal ? "animate-summon-burst" : ""
      } ${
        selected
          ? "ring-2 ring-amber-300 -translate-y-2 scale-[1.01]"
          : "hover:-translate-y-1.5"
      } ${disabled ? "opacity-25 grayscale pointer-events-none" : "cursor-pointer"}`}
    >
      {/* Decorative Metallic Corner Brackets */}
      <span
        className={`pointer-events-none absolute top-1.5 left-1.5 z-30 w-3 h-3 border-t-2 border-l-2 rounded-tl ${tierStyle.cornerColor}`}
      />
      <span
        className={`pointer-events-none absolute top-1.5 right-1.5 z-30 w-3 h-3 border-t-2 border-r-2 rounded-tr ${tierStyle.cornerColor}`}
      />
      <span
        className={`pointer-events-none absolute bottom-[17px] left-1.5 z-30 w-3 h-3 border-b-2 border-l-2 rounded-bl ${tierStyle.cornerColor}`}
      />
      <span
        className={`pointer-events-none absolute bottom-[17px] right-1.5 z-30 w-3 h-3 border-b-2 border-r-2 rounded-br ${tierStyle.cornerColor}`}
      />

      {badgeText && (
        <span
          className={`absolute -top-2.5 right-3 z-30 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-widest shadow-xl ${badgeColor}`}
        >
          {badgeText}
        </span>
      )}

      {/* Inner Card Body */}
      <div className="rounded-[13px] overflow-hidden bg-[#07050b] flex flex-col h-full">
        {/* Top Hierarchy Header Bar (Bronze / Silver / Gold / Diamond) */}
        <div
          className={`${compact ? "px-2 py-1.5" : "px-3 py-2"} bg-gradient-to-r ${tierStyle.headerBannerClass} border-b ${tierStyle.innerBorderClass} flex items-center justify-between gap-1.5`}
        >
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-black uppercase tracking-wider ${tierStyle.badgeClass} ${
              compact ? "text-[8px]" : "text-[10px]"
            }`}
          >
            <TierEmblemIcon rarity={rarity} className="w-3 h-3" />
            {rarity}
          </span>

          <div className="flex items-center gap-1">
            {forgeGen > 0 && (
              <span title={`${forgeGen} original fighters combined`} aria-label={`${forgeGen} original fighters combined`} className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black uppercase">
                {forgeGen}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-bold uppercase ${rMeta.badgeBg} ${rMeta.color} ${
                compact ? "text-[8px]" : "text-[10px]"
              }`}
            >
              <RealmIcon realm={realm} className="w-3 h-3" /> {realm}
            </span>
          </div>
        </div>

        {/* Full-bleed artwork remains visible behind the information, not just a cropped banner. */}
        <div className="relative flex flex-col flex-1 overflow-hidden bg-stone-950">
          <img
            src={artSrc}
            alt={name}
            loading="lazy"
            onError={(e) => {
              const target = e.currentTarget;
              const fallback = FIGHTER_ROSTER[fighter.decrypted?.archetypeId ?? 0]?.image || "/art/fighter-0-kaelen.jpg";
              if (!target.src.endsWith(fallback)) target.src = fallback;
            }}
            className="fighter-card-portrait absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/75" />
          <div className={`relative w-full ${compact ? "aspect-[3/4.1]" : "aspect-[3/4.2]"}`}>
            {/* Keep the name low so the face and upper body stay unobstructed. */}
            <div className="absolute bottom-0 inset-x-0 flex items-end justify-between gap-1.5 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 pb-2 pt-8">
              <div className="min-w-0">
                <div className="text-[9px] font-mono text-stone-200 font-bold drop-shadow">WARRIOR #{fighter.id}</div>
                <h3 className={`font-veil truncate font-black text-white leading-tight tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${compact ? "text-base" : "text-xl"}`}>{name}</h3>
              </div>
              {!selectionMode && <div className={`px-2 py-1 rounded-lg border font-mono font-black shrink-0 ${tierStyle.pwrBadgeClass} ${compact ? "text-[10px]" : "text-xs"}`}>PWR {totalPower}</div>}
            </div>
          </div>

        {/* Clean UI-Friendly Bottom Combat Plate */}
        <div
          className={`relative flex flex-col justify-between bg-gradient-to-b from-black/20 to-[#08060d]/85 ${
            compact ? "p-2 space-y-1.5" : "p-3 space-y-2.5"
          }`}
        >
          <div className="space-y-2">
            {!compact && (
              <div className="flex items-center justify-between text-[11px] text-stone-300">
                <span className="font-semibold truncate">{weapon}</span>
                <span className="text-[10px] font-mono text-stone-400 shrink-0">
                  +25% vs {rMeta.beats}
                </span>
              </div>
            )}

            {/* Signature Ability Pill */}
            <div
              className={`rounded-lg border flex items-center gap-1.5 ${tierStyle.abilityStripClass} ${
                compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]"
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 shrink-0" />
              <span className="font-extrabold truncate">{abilityName}</span><span className="ml-auto text-[8px] shrink-0 opacity-80">LORE</span>
            </div>
          </div>

          {/* 3 Clean Visual Stat Boxes + Inspect Trigger */}
          <div className={`pt-1 ${compact ? "space-y-1.5" : "space-y-2"}`}>
            <div className={`grid grid-cols-3 text-center ${compact ? "gap-1" : "gap-1.5"}`}>
              <div className="rounded-lg bg-red-950/35 border border-red-500/35 py-1 px-1.5">
                <div className="text-[9px] font-extrabold uppercase text-red-300/90 flex items-center justify-center gap-0.5">
                  <Swords className="w-2.5 h-2.5" /> ATK
                </div>
                <div className="font-mono text-xs font-black text-red-300">{attack}</div>
              </div>
              <div className="rounded-lg bg-cyan-950/35 border border-cyan-500/35 py-1 px-1.5">
                <div className="text-[9px] font-extrabold uppercase text-cyan-300/90 flex items-center justify-center gap-0.5">
                  <Shield className="w-2.5 h-2.5" /> DEF
                </div>
                <div className="font-mono text-xs font-black text-cyan-200">{defense}</div>
              </div>
              <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 py-1 px-1.5">
                <div className="text-[9px] font-extrabold uppercase text-amber-300/90 flex items-center justify-center gap-0.5">
                  <Zap className="w-2.5 h-2.5" /> SPD
                </div>
                <div className="font-mono text-xs font-black text-amber-200">{speed}</div>
              </div>
            </div>

            {!selectionMode && <button
              type="button"
              onClick={(e) => {
                if (onInspectClick) {
                  e.stopPropagation();
                  onInspectClick();
                }
              }}
              className={`w-full rounded-lg bg-stone-900/90 hover:bg-stone-800 border border-stone-700 hover:border-amber-400/60 uppercase tracking-wider text-amber-300 flex items-center justify-center gap-1.5 font-extrabold transition ${
                compact ? "py-1 text-[9px]" : "py-1.5 text-[10px]"
              }`}
            >
              <Eye className="w-3 h-3" /> Inspect Ability &amp; Dossier
            </button>}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Encrypted Opponent Fighter Card (Used in 3v3 VS Showdown & Shadow Raids)
// FULLY ANONYMOUS: Shows ONLY the war sigil — no name, no attributes, no image.
// The opponent's identity stays sealed behind the FHE layer until the result.
// ---------------------------------------------------------------------------

interface EncryptedOpponentCardProps {
  laneIndex: number; // 0, 1, 2
  compact?: boolean;
}

export const EncryptedOpponentCard: React.FC<EncryptedOpponentCardProps> = ({
  laneIndex,
  compact = false,
}) => {
  const variant = (["skull", "scorpion", "reaver"] as const)[laneIndex % 3];
  return (
    <div aria-label={`Hidden opponent slot ${laneIndex + 1}`} className={`rounded-2xl border border-red-900/60 bg-gradient-to-b from-red-950/40 to-black flex items-center justify-center ${compact ? "min-h-32 p-3" : "min-h-44 p-4"}`}>
      <WarSigilArt variant={variant} className={compact ? "w-12 h-12" : "w-16 h-16"} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Expanded Combatant Dossier & Ability Modal (Triggered on Clicking Any Warrior)
// ---------------------------------------------------------------------------

interface FighterDetailModalProps {
  fighter: FighterItem | null;
  onClose: () => void;
  inAttackSlot: number;
  inDefenseSlot: number;
  onToggleAttack?: () => void;
  onToggleDefense?: () => void;
  onDecryptClick?: () => void;
}

export const FighterDetailModal: React.FC<FighterDetailModalProps> = ({
  fighter,
  onClose,
  inAttackSlot,
  inDefenseSlot,
  onToggleAttack,
  onToggleDefense,
  onDecryptClick,
}) => {
  if (!fighter) return null;

  if (!fighter.decrypted) {
    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-2xl border-2 border-red-700/80 bg-[#0b0910] p-6 space-y-5 shadow-2xl text-center"
        >
          <div className="w-20 h-20 rounded-full bg-red-950/60 border-2 border-red-500/60 flex items-center justify-center mx-auto animate-sigil-float">
            <WarSigilArt variant="scorpion" className="w-11 h-11" />
          </div>
          <div>
            <span className="text-xs font-mono uppercase tracking-widest text-red-400">
              COMBATANT #{fighter.id} · VEIL SHROUDED
            </span>
            <h3 className="font-veil text-2xl font-black text-white mt-1">
              Shrouded Veilborn Warrior
            </h3>
            <p className="text-xs text-stone-300 mt-2 leading-relaxed">
              This warrior&apos;s Bronze/Silver/Gold/Diamond tier, portrait, signature ability, and
              combat stats are encrypted inside a single <code className="text-amber-300">euint64</code>{" "}
              handle on Sepolia. Sign a free EIP-712 Zama KMS permit to unmask your warrior locally.
            </p>
          </div>
          <div className="rounded-lg bg-black/70 border border-stone-800 p-2.5 font-mono text-[10px] text-stone-400 break-all">
            {fighter.handle}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-stone-700 text-stone-300 text-xs font-bold uppercase"
            >
              Close
            </button>
            {onDecryptClick && (
              <button
                onClick={() => {
                  onDecryptClick();
                }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-red-700 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
              >
                <Swords className="w-4 h-4" /> Unmask Soul Now
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const {
    name,
    title,
    weapon,
    abilityName,
    abilityTrigger,
    abilityDescription,
    lore,
    realm,
    rarity,
    attack,
    defense,
    speed,
    forgeGen,
  } = fighter.decrypted;
  const artSrc = resolveFighterArt(fighter.decrypted);
  const tierStyle = RARITY_HIERARCHY_STYLES[rarity];
  const rMeta = REALM_BEATS[realm];
  const totalPower = attack + defense + speed;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-4xl rounded-2xl ${tierStyle.outerFrameClass} my-auto shadow-2xl`}
      >
        <div className="rounded-[13px] bg-[#0b0910] overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Full Portrait */}
          <div className="md:col-span-5 relative min-h-[360px] md:min-h-[520px] bg-black">
            <img
              src={artSrc}
              alt={name}
              onError={(e) => {
                e.currentTarget.src = "/art/fighter-0-kaelen.jpg";
              }}
              className="w-full h-full object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b0910] via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:to-[#0b0910]" />
            <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
              <span
                className={`px-2.5 py-1 rounded border text-xs font-black uppercase tracking-widest inline-flex items-center gap-1.5 ${tierStyle.badgeClass}`}
              >
                <TierEmblemIcon rarity={rarity} className="w-3.5 h-3.5" />
                {rarity}
              </span>
              {forgeGen > 0 && (
                <span className="px-2.5 py-1 rounded bg-red-700 text-amber-200 text-xs font-black uppercase">
                  {forgeGen} FIGHTERS FUSED
                </span>
              )}
            </div>
            <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-black/85 border border-stone-800/90 p-3 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-stone-400">COMBATANT #{fighter.id}</span>
                <span className={`font-bold uppercase ${rMeta.color}`}>
                  {realm} Realm (+25% vs {rMeta.beats})
                </span>
              </div>
              <div className="text-[11px] text-stone-400 mt-1">
                Weapon: <strong className="text-stone-100">{weapon}</strong>
              </div>
            </div>
          </div>

          {/* Right Combat Ability, Attributes & Lore */}
          <div className="md:col-span-7 p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className={`text-xs font-bold uppercase tracking-widest ${rMeta.color}`}>
                    {rarity} · {realm} Realm (+25% vs {rMeta.beats})
                  </span>
                  <h2 className="font-veil text-2xl sm:text-3xl font-black text-white mt-0.5">
                    {name}
                  </h2>
                  <p className="text-sm font-bold text-amber-400">
                    {title} · <span className="text-stone-300">{weapon}</span>
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Signature Combat Ability Card */}
              <div className="rounded-xl bg-gradient-to-r from-red-950/50 via-amber-950/35 to-stone-950 border border-amber-500/45 p-4 space-y-1.5 shadow-inner">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                    <Wand2 className="w-4 h-4 text-amber-400" />
                    Combat lore: {abilityName}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/60 border border-amber-500/30 text-[10px] font-mono text-amber-200">
                    FLAVOR — NOT A UNIQUE ON-CHAIN ABILITY
                  </span>
                </div>
                <div className="text-xs font-bold text-red-300">Theme: {abilityTrigger}</div>
                <p className="text-xs text-stone-200 leading-relaxed">{abilityDescription}</p>
                <p className="text-xs text-amber-200">The circuit uses shared realm advantage and speed rules for all fighters; this named ability is flavor, not a separate effect.</p>
              </div>

              <p className="text-xs text-stone-300 leading-relaxed border-l-2 border-red-600/70 pl-3 italic">
                &ldquo;{lore}&rdquo;
              </p>

              {/* Encrypted Combat Attributes */}
              <div className="rounded-xl bg-black/60 border border-stone-800 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs uppercase tracking-wider text-stone-400 font-bold">
                  <span>Decrypted Combat Attributes ( Warrior #{fighter.id} )</span>
                  <span className="text-amber-300 font-mono text-sm">
                    TOTAL POWER: {totalPower}
                  </span>
                </div>

                {[
                  {
                    label: "Attack (lane score and realm advantage)",
                    val: attack,
                    icon: Swords,
                    bar: "bg-red-500",
                    text: "text-red-400",
                  },
                  {
                    label: "Defense (added to lane score)",
                    val: defense,
                    icon: Shield,
                    bar: "bg-cyan-400",
                    text: "text-cyan-300",
                  },
                  {
                    label: "Speed (when faster: +12.5% base attack)",
                    val: speed,
                    icon: Zap,
                    bar: "bg-amber-400",
                    text: "text-amber-300",
                  },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div key={stat.label} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="inline-flex items-center gap-1.5 text-stone-200">
                          <Icon className={`w-3.5 h-3.5 ${stat.text}`} /> {stat.label}
                        </span>
                        <span className={`font-mono text-sm ${stat.text}`}>{stat.val}</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden">
                        <div
                          className={`h-full ${stat.bar} rounded-full transition-all`}
                          style={{ width: `${Math.min(100, (stat.val / 180) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Card Hierarchy Scaling Context */}
              <div className="rounded-lg bg-stone-900/70 border border-stone-800 px-3 py-2 text-xs text-stone-300 flex items-center justify-between">
                <span>
                  <strong>Card Hierarchy:</strong>
                </span>
                <span className="font-mono text-[11px] text-amber-300">
                  Bronze (Common) &lt; Silver (Rare) &lt; Gold (Epic) &lt; Diamond (Legendary)
                </span>
              </div>
            </div>

            {/* Squad Actions & Onchain Handle */}
            <div className="space-y-3 pt-2 border-t border-stone-800">
              <div className="grid grid-cols-2 gap-2.5">
                {onToggleAttack && (
                  <button
                    onClick={onToggleAttack}
                    className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider border transition ${
                      inAttackSlot !== -1
                        ? "bg-red-600/25 border-red-500 text-red-200"
                        : "bg-stone-900 border-stone-700 text-stone-200 hover:border-red-500"
                    }`}
                  >
                    {inAttackSlot !== -1
                      ? `Remove from Fight Slot #${inAttackSlot + 1}`
                      : "Assign to Fight Squad"}
                  </button>
                )}
                {onToggleDefense && (
                  <button
                    onClick={onToggleDefense}
                    className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider border transition ${
                      inDefenseSlot !== -1
                        ? "bg-amber-500/20 border-amber-400 text-amber-200"
                        : "bg-stone-900 border-stone-700 text-stone-200 hover:border-amber-400"
                    }`}
                  >
                    {inDefenseSlot !== -1
                      ? `Remove from Guard Slot #${inDefenseSlot + 1}`
                      : "Assign to Guard Squad"}
                  </button>
                )}
              </div>

              <div className="rounded-lg bg-black/80 border border-stone-800/80 px-3 py-1.5 font-mono text-[10px] text-stone-500 flex items-center justify-between gap-2">
                <span className="shrink-0 text-stone-400">ONCHAIN FHE HANDLE:</span>
                <span className="truncate">{fighter.handle}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
