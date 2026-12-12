import { PrizeTournamentsV3 } from "./components/PrizeTournamentsV3";
import { HeroScene } from "./components/HeroScene";
import { LandingExperience } from "./components/LandingExperience";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConnectButton, useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useWalletClient } from "wagmi";
import {
  Swords,
  Shield,
  Sparkles,
  Flame,
  Unlock,
  Trophy,
  Coins,
  Cpu,
  Radar,
  Hammer,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  KeyRound,
  AlertCircle,
  ExternalLink,
  Skull,
  LogOut,
  ShoppingBag,
  Award,
  Wand2,
  ChevronRight,
  Menu,
  X,
  Gem,
  Crown,
  Map as MapIcon,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  decodeEventLog,
  formatEther,
  parseEther,
  parseAbi,
  type Address,
  type Hex,
  type WalletClient,
} from "viem";
import type { ZamaSDK } from "@zama-fhe/sdk";
import {
  VEIL_SHARD_ABI,
  VEILBORN_ARENA_ABI,
  getContractsForChain,
  SEPOLIA_CHAIN_ID,
  FIGHTER_ROSTER,
  unpackFighter,
  unpackBattleMask,
  REALMS,
  type FighterArchetype,
  type UnpackedBattleResult,
} from "./contracts";
import {
  sepoliaPublicClient,
  buildZamaSDK,
  connectPrivateKeyWallet,
  createFreshBurnerKey,
  isEncryptedValueZero,
} from "./lib/zama";
import {decryptWithAclRetry, revealFighterWord} from "./lib/decryption";
import {
  FighterCard,
  FighterDetailModal,
  WarSigilArt,
  type FighterItem,
} from "./components/FighterCard";
import {
  VsShowdownModal,
  type ShowdownOpponentInfo,
} from "./components/VsShowdownModal";
import { ChainViewDrawer } from "./components/ChainViewDrawer";
import { FightReplay } from "./components/FightReplay";
import { BattleRecovery } from "./components/BattleRecovery";
import { FightExplorer } from "./components/FightExplorer";
import { RealmEntrance } from "./components/RealmEntrance";
import { CinematicScene, type CinematicKind } from "./components/CinematicScene";
import { useGameSound } from "./lib/sound";
import { useSavedSquads } from "./lib/squads";
import { SavedSquadManager } from "./components/SavedSquads";
import { InfoPage } from "./components/InfoPages";
import { starterFaucetStatus } from "./lib/faucet";
import { OnchainQuests, QUEST_ABI } from "./components/OnchainQuests";
import { api, isValidUsername, type BackendUser } from "./lib/api";
import { parseOnchainProfile, type OnchainProfileTuple } from "./lib/profile";

const SAFE_SUMMON_ABI = parseAbi([
  'function getPendingSummon(address player) view returns (bytes32 paymentHandle,bool exists)',
  'function startSummon()', 'function settleSummon(bool paid,bytes proof)', 'function cancelSummon()',
  'error SummonAlreadyPending()', 'error NoPendingSummon()', 'error InsufficientShardVault()',
]);

const SAFE_FORGE_ABI = parseAbi([
  'function getPendingForge(address player) view returns (uint256 idA,uint256 idB,bytes32 eligibilityHandle,bool exists)',
  'function startForge(uint256 idA,uint256 idB)',
  'function settleForge(bool eligible,bytes proof)',
  'function cancelForge()',
  'error ForgeAlreadyPending()', 'error NoPendingForge()', 'error ForgeCardUnavailable()',
  'error QuestCardUnavailable()', 'error CardLockedInActiveLobby()',
  'error CardAlreadyBurned()', 'error NotCardOwner()', 'error DuplicateSquadCard()',
]);
type PendingForgeView = { idA: number; idB: number; handle: `0x${string}` };

// Barracks ("roster") is the first & default menu!
type TabKey =
  | "roster"
  | "summon"
  | "lobby"
  | "tournaments"
  | "forge"
  | "ambush"
  | "shop"
  | "leaderboard";

interface OpenLobbyItem {
  lobbyId: number;
  host: Address;
  hostHandle: string;
  hostWins: number;
  hostXp: number;
  isChampionBot: boolean;
  active: boolean;
  fighterIds: [number, number, number];
  fighterHandles: [string, string, string];
  previewArchetypeId: number;
}

interface CommanderEntry {
  address: Address;
  handle: string;
  wins: number;
  losses: number;
  successfulDefenses: number;
  xp: number;
  hasDefenseSquad: boolean;
  isNpcGuardian: boolean;
  defenseCardIds: [number, number, number];
  defenseHandles: [string, string, string];
  cooldownUntil: number;
}

interface ScoutIntel {
  clueType: number;
  label: string;
  handle: `0x${string}`;
}

interface ActiveBattleModal {
  battleId: number;
  opponentName: string;
  opponentAddress: Address;
  opponentXp: number;
  isLobbyStakeFight: boolean;
  boutTier: number;
  engageXpAwarded: number;
  winnerTotalXp: number;
  victoryBonusXp: number;
  resultHandle: `0x${string}`;
  txHash: Hex;
  decrypted?: UnpackedBattleResult;
  rawMask?: number;
  decryptionProof?: `0x${string}`;
  verifiedOnLeaderboard?: boolean;
}

export interface DivisionMeta {
  tier: 1 | 2 | 3 | 4;
  title: "Initiate" | "Blade" | "Warlord" | "Veilmaster";
  color: string;
  minXp: number;
  nextXp: number | null;
}

function getDivisionByXp(xp: number): DivisionMeta {
  if (xp >= 1800) {
    return {
      tier: 4,
      title: "Veilmaster",
      color: "text-amber-300 border-amber-400/60 bg-amber-950/70",
      minXp: 1800,
      nextXp: null,
    };
  }
  if (xp >= 800) {
    return {
      tier: 3,
      title: "Warlord",
      color: "text-purple-300 border-purple-400/60 bg-purple-950/70",
      minXp: 800,
      nextXp: 1800,
    };
  }
  if (xp >= 300) {
    return {
      tier: 2,
      title: "Blade",
      color: "text-cyan-300 border-cyan-400/60 bg-cyan-950/70",
      minXp: 300,
      nextXp: 800,
    };
  }
  return {
    tier: 1,
    title: "Initiate",
    color: "text-stone-200 border-stone-500/60 bg-stone-900/85",
    minXp: 0,
    nextXp: 300,
  };
}

function computeBoutXpSchedule(
  playerXp: number,
  opponentXp: number,
  isLobbyBout: boolean,
): {
  boutTier: 1 | 2 | 3 | 4;
  boutTierTitle: string;
  winnerTotalXp: number;
  loserEngageXp: number;
  victoryBonusXp: number;
} {
  const dA = getDivisionByXp(playerXp);
  const dB = getDivisionByXp(opponentXp);
  const boutTier = (dA.tier >= dB.tier ? dA.tier : dB.tier) as 1 | 2 | 3 | 4;
  const tierTitles: Record<1 | 2 | 3 | 4, string> = {
    1: "Tier I · Initiate Clash",
    2: "Tier II · Blade Clash",
    3: "Tier III · Warlord Clash",
    4: "Tier IV · Veilmaster Clash",
  };

  let winnerTotalXp = 120;
  let loserEngageXp = 50;

  if (isLobbyBout) {
    if (boutTier === 1) {
      winnerTotalXp = 120;
      loserEngageXp = 50;
    } else if (boutTier === 2) {
      winnerTotalXp = 200;
      loserEngageXp = 85;
    } else if (boutTier === 3) {
      winnerTotalXp = 340;
      loserEngageXp = 140;
    } else {
      winnerTotalXp = 550;
      loserEngageXp = 225;
    }
  } else {
    if (boutTier === 1) {
      winnerTotalXp = 85;
      loserEngageXp = 35;
    } else if (boutTier === 2) {
      winnerTotalXp = 140;
      loserEngageXp = 60;
    } else if (boutTier === 3) {
      winnerTotalXp = 240;
      loserEngageXp = 100;
    } else {
      winnerTotalXp = 385;
      loserEngageXp = 160;
    }
  }

  return {
    boutTier,
    boutTierTitle: tierTitles[boutTier],
    winnerTotalXp,
    loserEngageXp,
    victoryBonusXp: winnerTotalXp - loserEngageXp,
  };
}

function formatShards(rawUnits: bigint): string {
  const whole = rawUnits / 1_000_000n;
  const frac = (rawUnits % 1_000_000n) / 10_000n;
  return frac === 0n
    ? `${whole.toLocaleString()}`
    : `${whole.toLocaleString()}.${frac.toString().padStart(2, "0")}`;
}

function normalizeHandleKey(handle: string): string {
  return handle.trim().toLowerCase();
}

const SHOP_BUNDLES = [
  {
    id: "initiate-pouch",
    name: "Initiate Shard Pouch",
    ethCost: "0.0005",
    shards: "500",
    bonusTag: "Standard Rate",
    desc: "Enough confidential cSHARD for 5 Summon Packs or 5 Veil Fight Lobby stakes.",
    popular: false,
  },
  {
    id: "blade-chest",
    name: "Blade War Chest",
    ethCost: "0.001",
    shards: "1,000",
    bonusTag: "Most Popular",
    desc: "Summon a full roster of combatants, fuse twins, and enter high-stakes Veil Lobbies.",
    popular: true,
  },
  {
    id: "warlord-vault",
    name: "Warlord Reliquary",
    ethCost: "0.0025",
    shards: "2,875",
    bonusTag: "+15% Bonus Shards",
    desc: "Includes +375 bonus cSHARD minted directly into your confidential ERC-7984 vault.",
    popular: false,
  },
  {
    id: "veilmaster-treasury",
    name: "Veilmaster Sovereign Hoard",
    ethCost: "0.005",
    shards: "6,250",
    bonusTag: "+25% Bonus Shards",
    desc: "Maximum +1,250 bonus cSHARD for relentless Diamond Twin Forging & Tier IV bouts.",
    popular: false,
  },
] as const;

export function App() {
  const chainContracts = useMemo(() => getContractsForChain(SEPOLIA_CHAIN_ID), []);
  const shardAddr = chainContracts?.veilShardAddress as Address;
  const arenaAddr = chainContracts?.veilbornArenaAddress as Address;

  // RainbowKit + Wagmi Hooks
  const { openConnectModal } = useConnectModal();
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount();
  const { data: wagmiWalletClient } = useWalletClient();

  // Optional Burner Key Override (for embedded iframe testing without browser wallet extension)
  const [burnerSession, setBurnerSession] = useState<{
    walletClient: WalletClient;
    address: Address;
  } | null>(null);
  const [burnerModalOpen, setBurnerModalOpen] = useState(false);
  const [privateKeyInput, setPrivateKeyInput] = useState("");
  const [previewArchetype, setPreviewArchetype] = useState<FighterArchetype | null>(null);
  const previewDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!previewArchetype) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = previewDialogRef.current;
    dialog?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setPreviewArchetype(null); return; }
      if (event.key !== "Tab" || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (!controls.length) { event.preventDefault(); return; }
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus(); };
  }, [previewArchetype]);

  const activeAccount: Address | null =
    burnerSession?.address ?? (wagmiConnected && wagmiAddress ? wagmiAddress : null);
  const activeWalletClient: WalletClient | null =
    burnerSession?.walletClient ?? wagmiWalletClient ?? null;
  const savedSquads = useSavedSquads(activeAccount, arenaAddr, activeWalletClient);

  // Navigation & Modals — BARRACKS ("roster") IS FIRST / DEFAULT MENU!
  const [activeTab, setActiveTab] = useState<TabKey>("roster");
  const sound = useGameSound();
  const [realmEntrance, setRealmEntrance] = useState<TabKey | "challenge" | null>(null);
  const closeRealmEntrance = useCallback(() => setRealmEntrance(null), []);
  useEffect(() => { if (activeAccount) { setActiveTab("roster"); setRealmEntrance("roster"); } }, [activeAccount]);
  const navigate = (tab: TabKey) => { if (tab !== activeTab) { setActiveTab(tab); setRealmEntrance(tab); } };
  const goToSummon = () => navigate("summon");
  const soundButton = <button type="button" onClick={sound.toggle} aria-label={sound.enabled ? "Mute sound and music" : "Enable sound and music"} aria-pressed={sound.enabled} title={sound.enabled ? "Mute sound and music" : "Enable sound and music"} className="shrink-0 flex items-center justify-center rounded-xl border border-amber-500/40 bg-black/80 p-2.5 text-amber-200 hover:border-amber-300">{sound.enabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}</button>;

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [chainViewOpen, setChainViewOpen] = useState(false);
  const [handleModalOpen, setHandleModalOpen] = useState(false);
  const [inspectedFighter, setInspectedFighter] = useState<FighterItem | null>(null);

  // 3v3 Pre-Fight VS Showdown Modal State (Lobby Challenge, Host Lobby, or Shadow Raid)
  const [pendingShowdownTarget, setPendingShowdownTarget] = useState<
    | { mode: "challenge-lobby"; lobby: OpenLobbyItem; requiredSquad?: number[] }
    | { mode: "host-lobby" }
    | { mode: "shadow-raid"; defender: CommanderEntry }
    | null
  >(null);

  const [showdownSquadIds, setShowdownSquadIds] = useState<number[]>([]);
  const [showdownBusy, setShowdownBusy] = useState(false);
  const showdownBusyRef = useRef(false);
  const [showdownSubmitted, setShowdownSubmitted] = useState(false);
  const [showdownError, setShowdownError] = useState("");
  const openChallenge = (lobby: OpenLobbyItem, requiredSquad?: number[]) => {
    if (showdownBusyRef.current) return;
    setShowdownSquadIds(requiredSquad ? [...requiredSquad] : []); setShowdownSubmitted(false); setShowdownError("");
    setPendingShowdownTarget({mode: "challenge-lobby", lobby, requiredSquad}); setRealmEntrance("challenge");
  };
  const closeBattle = () => { setActiveBattle(null); setPendingShowdownTarget(null); setShowdownSubmitted(false); setShowdownError(""); };

  // Zama SDK
  const [zamaSdk, setZamaSdk] = useState<ZamaSDK>(() => buildZamaSDK());
  const [veilSightUnlocked, setVeilSightUnlocked] = useState(false);

  // Player Onchain State
  const [ethBalance, setEthBalance] = useState<string>("0.00");
  const [playerHandle, setPlayerHandle] = useState<string>("");
  const [handleDraft, setHandleDraft] = useState<string>("");
  const [playerWins, setPlayerWins] = useState<number>(0);
  const [playerLosses, setPlayerLosses] = useState<number>(0);
  const [playerDefenses, setPlayerDefenses] = useState<number>(0);
  const [playerXp, setPlayerXp] = useState<number>(0);
  const [hasDefenseSquad, setHasDefenseSquad] = useState<boolean>(false);
  const [myActiveLobbyId, setMyActiveLobbyId] = useState<number>(0);
  const [faucetNextReady, setFaucetNextReady] = useState<number>(0);
  const [faucetClaimStatus, setFaucetClaimStatus] = useState<{ account: string; token: string; claimed: boolean } | null>(null);
  const faucetBusyRef = useRef(false);
  const [isOperatorApproved, setIsOperatorApproved] = useState<boolean>(false);
  const [protocolEthRevenue, setProtocolEthRevenue] = useState<string>("0.0000");
  const [customEthInput, setCustomEthInput] = useState<string>("0.001");

  // Encrypted Handles & Decrypted Cache (keys normalized to lowercase)
  const [shardBalanceHandle, setShardBalanceHandle] = useState<`0x${string}` | null>(null);
  const [decryptedShardRaw, setDecryptedShardRaw] = useState<bigint | null>(null);
  // A balance is only authoritative for the wallet and ciphertext it came from.
  const [vaultProof, setVaultProof] = useState<{account: string; handle: string; amount: bigint} | null>(null);
  const [decryptedCardMap, setDecryptedCardMap] = useState<Record<string, bigint>>({});

  // Roster, Squads & Forge
  const [fighters, setFighters] = useState<FighterItem[]>([]);
  const [lastPulledIds, setLastPulledIds] = useState<number[]>([]);
  const [revealedSummonIds, setRevealedSummonIds] = useState<number[]>([]);
  const summonDisplayKey = `veilborn_summon_display:${arenaAddr?.toLowerCase()}:${activeAccount?.toLowerCase() || ""}`;
  useEffect(() => {
    setRevealedSummonIds([]); setLastPulledIds([]);
    if (!activeAccount || !arenaAddr) return;
    try { const ids = JSON.parse(localStorage.getItem(summonDisplayKey) || "[]"); if (Array.isArray(ids) && ids.length === 3 && ids.every(id => Number.isSafeInteger(id) && id > 0)) setLastPulledIds(ids); } catch { /* no saved presentation */ }
  }, [summonDisplayKey, activeAccount, arenaAddr]);

  const [attackSquadIds, setAttackSquadIds] = useState<number[]>([]);
  const [defenseDraftIds, setDefenseDraftIds] = useState<number[]>([]);
  const [defenseOnchainIds, setDefenseOnchainIds] = useState<number[]>([]);
  const [questLockedIds, setQuestLockedIds] = useState<number[]>([]);
  const [onchainQuestAvailable, setOnchainQuestAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setOnchainQuestAvailable(false);
    if (activeAccount && arenaAddr) void sepoliaPublicClient.readContract({address: arenaAddr, abi: QUEST_ABI, functionName: "nextQuestLevel", args: [activeAccount]})
      .then(() => { if (!cancelled) setOnchainQuestAvailable(true); })
      .catch(() => { if (!cancelled) setOnchainQuestAvailable(false); });
    return () => { cancelled = true; };
  }, [activeAccount, arenaAddr]);
  const forgeBusyRef = useRef(false);
  const [forgeSlotA, setForgeSlotA] = useState<number | null>(null);
  const [forgeSlotB, setForgeSlotB] = useState<number | null>(null);
  const [safeForgeStatus, setSafeForgeStatus] = useState<"checking" | "available" | "unavailable">("checking");
  const [pendingForge, setPendingForge] = useState<PendingForgeView | null>(null);
  const [safeSummonStatus, setSafeSummonStatus] = useState<"checking" | "available" | "unavailable">("checking");
  const [pendingSummon, setPendingSummon] = useState<`0x${string}` | null>(null);

  const forgeScope = `${arenaAddr.toLowerCase()}:${activeAccount?.toLowerCase() || ""}`;
  const forgeScopeRef = useRef(forgeScope);
  forgeScopeRef.current = forgeScope;
  // Remember confirmed consumed IDs so an older in-flight RPC refresh cannot resurrect them.
  const consumedForgeRef = useRef<{scope:string;ids:Set<number>}>({scope:forgeScope,ids:new Set()});
  if (consumedForgeRef.current.scope !== forgeScope) consumedForgeRef.current = {scope:forgeScope,ids:new Set()};
  const loadSafeForge = useCallback(async (blockNumber?: bigint) => {
    if (!activeAccount || !arenaAddr) return;
    try {
      const [a, b, handle, exists] = await sepoliaPublicClient.readContract({ address: arenaAddr, abi: SAFE_FORGE_ABI, functionName: "getPendingForge", args: [activeAccount], blockNumber });
      if (forgeScopeRef.current !== forgeScope) return;
      const current = exists ? { idA: Number(a), idB: Number(b), handle } : null;
      setPendingForge(current);
      setSafeForgeStatus("available");
      return current;
    } catch {
      if (forgeScopeRef.current !== forgeScope) return;
      setSafeForgeStatus("unavailable");
      throw new Error("Safe forge is not available on this arena or its status could not be read.");
    }
  }, [activeAccount, arenaAddr, forgeScope]);
  const loadSafeSummon = useCallback(async (blockNumber?: bigint) => {
    if (!activeAccount || !arenaAddr) return;
    try {
      const [handle, exists] = await sepoliaPublicClient.readContract({ address: arenaAddr, abi: SAFE_SUMMON_ABI, functionName: "getPendingSummon", args: [activeAccount], blockNumber });
      if (forgeScopeRef.current !== forgeScope) return;
      setPendingSummon(exists ? handle : null); setSafeSummonStatus("available");
    } catch {
      if (forgeScopeRef.current !== forgeScope) return;
      setSafeSummonStatus("unavailable"); throw new Error("Safe summoning is unavailable or cannot be checked.");
    }
  }, [activeAccount, arenaAddr, forgeScope]);
  useEffect(() => {
    setSafeSummonStatus("checking"); setPendingSummon(null);
    if (activeAccount) void loadSafeSummon().catch(() => {});
  }, [activeAccount, loadSafeSummon]);
  useEffect(() => {
    setSafeForgeStatus("checking");
    setPendingForge(null);
    if (activeAccount) void loadSafeForge().catch(() => {});
  }, [activeAccount, loadSafeForge]);

  // Veil Fight Lobby, Commanders, Scouting & Battle Stage
  const [openLobbies, setOpenLobbies] = useState<OpenLobbyItem[]>([]);
  const [commanders, setCommanders] = useState<CommanderEntry[]>([]);
  const [scoutIntelByDefender, setScoutIntelByDefender] = useState<Record<string, ScoutIntel>>({});
  const [scoutTarget, setScoutTarget] = useState<CommanderEntry | null>(null);
  const [activeBattle, setActiveBattle] = useState<ActiveBattleModal | null>(null);

  // Backend-backed usernames (shown in lobby + leaderboard)
  const [backendUser, setBackendUser] = useState<BackendUser | null>(null);
  const [usernameMap, setUsernameMap] = useState<Record<string, BackendUser>>({});
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [telegramUrl, setTelegramUrl] = useState("");
  const [telegramStatus, setTelegramStatus] = useState("");
  const [telegramBusy, setTelegramBusy] = useState(false);

  // Barracks sorting (rarity / ability power / stats / name)
  const [barracksSort, setBarracksSort] = useState<
    "rarity" | "power" | "attack" | "defense" | "speed" | "name"
  >("rarity");

  // Busy & Toast
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [cinematic, setCinematic] = useState<CinematicKind | null>(null);
  const closeCinematic = useCallback(() => setCinematic(null), []);
  const seenBattleScenes = useRef(new Set<string>());
  useEffect(() => { setCinematic(null); }, [activeAccount, arenaAddr]);
  useEffect(() => {
    if (!activeBattle?.decrypted || activeBattle.rawMask === undefined || (activeBattle.rawMask & 16) === 0 || showdownBusy || busyMessage || cinematic || !activeAccount) return;
    const key = `${arenaAddr.toLowerCase()}:${activeAccount.toLowerCase()}:${activeBattle.battleId}`;
    if (seenBattleScenes.current.has(key)) return;
    seenBattleScenes.current.add(key);
    setCinematic(activeBattle.decrypted.overallWon ? "victory" : "defeat");
  }, [activeBattle, showdownBusy, busyMessage, cinematic, activeAccount, arenaAddr]);
  const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
    null,
  );

  const showToast = useCallback((type: "success" | "error" | "info", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 6500);
  }, []);

  // Sync Zama SDK whenever activeWalletClient changes
  useEffect(() => {
    if (activeWalletClient) {
      const eth = !burnerSession
        ? (window as unknown as { ethereum?: Parameters<typeof buildZamaSDK>[1] }).ethereum
        : undefined;
      setZamaSdk(buildZamaSDK(activeWalletClient, eth));
    } else {
      setZamaSdk(buildZamaSDK());
      setVeilSightUnlocked(false);
    }
  }, [activeWalletClient, burnerSession]);

  // -------------------------------------------------------------------------
  // Live Sepolia Arena, XP Leaderboard & Veil Fight Lobby Pollers
  // -------------------------------------------------------------------------

  const worldRefreshGeneration = useRef(0);
  const playerRefreshGeneration = useRef(0);
  const refreshArenaWorld = useCallback(
    async (viewer?: Address | null) => {
      if (!arenaAddr || !shardAddr) return;
      const generation = ++worldRefreshGeneration.current;
      try {
        try {
          const rev = (await sepoliaPublicClient.readContract({
            address: shardAddr,
            abi: VEIL_SHARD_ABI,
            functionName: "totalEthRevenue",
          })) as bigint;
          setProtocolEthRevenue(Number(formatEther(rev)).toFixed(4));
        } catch {
          // ignore
        }

        // 1. Read Commanders
        const count = (await sepoliaPublicClient.readContract({
          address: arenaAddr,
          abi: VEILBORN_ARENA_ABI,
          functionName: "getCommanderCount",
        })) as bigint;

        const addrs = await Promise.all(
          Array.from({ length: Number(count) }, (_, idx) =>
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "commanderDirectory",
              args: [BigInt(idx)],
            }) as Promise<Address>,
          ),
        );

        const profileMap = new Map<string, CommanderEntry>();
        const entries: CommanderEntry[] = await Promise.all(
          addrs.map(async (addr) => {
            const p = (await sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "profiles",
              args: [addr],
            })) as OnchainProfileTuple;

            let cardIds: [number, number, number] = [0, 0, 0];
            let handles: [string, string, string] = ["0x0", "0x0", "0x0"];

            const profile = parseOnchainProfile(p);
            const hasDef = profile.hasDefenseSquad;
            const isNpc = profile.isNpcGuardian;

            if (hasDef) {
              const [c0, c1, c2] = await Promise.all([
                sepoliaPublicClient.readContract({
                  address: arenaAddr,
                  abi: VEILBORN_ARENA_ABI,
                  functionName: "defenseSquad",
                  args: [addr, 0n],
                }) as Promise<bigint>,
                sepoliaPublicClient.readContract({
                  address: arenaAddr,
                  abi: VEILBORN_ARENA_ABI,
                  functionName: "defenseSquad",
                  args: [addr, 1n],
                }) as Promise<bigint>,
                sepoliaPublicClient.readContract({
                  address: arenaAddr,
                  abi: VEILBORN_ARENA_ABI,
                  functionName: "defenseSquad",
                  args: [addr, 2n],
                }) as Promise<bigint>,
              ]);
              cardIds = [Number(c0), Number(c1), Number(c2)];

              const [m0, m1, m2] = await Promise.all(
                cardIds.map(
                  (cid) =>
                    sepoliaPublicClient.readContract({
                      address: arenaAddr,
                      abi: VEILBORN_ARENA_ABI,
                      functionName: "getFighterCiphertext",
                      args: [BigInt(cid)],
                    }) as Promise<[Address, boolean, `0x${string}`]>,
                ),
              );
              handles = [m0[2], m1[2], m2[2]];
            }

            let cooldownUntil = 0;
            if (viewer && !isNpc) {
              const lastAt = (await sepoliaPublicClient.readContract({
                address: arenaAddr,
                abi: VEILBORN_ARENA_ABI,
                functionName: "lastAmbushAt",
                args: [viewer, addr],
              })) as bigint;
              if (lastAt > 0n) cooldownUntil = Number(lastAt) + 180;
            }

            const entry: CommanderEntry = {
              address: addr,
              handle: profile.handle || `${addr.slice(0, 6)}…${addr.slice(-4)}`,
              wins: profile.wins,
              losses: profile.losses,
              successfulDefenses: profile.successfulDefenses,
              xp: profile.xp,
              hasDefenseSquad: hasDef,
              isNpcGuardian: isNpc,
              defenseCardIds: cardIds,
              defenseHandles: handles,
              cooldownUntil,
            };
            profileMap.set(addr.toLowerCase(), entry);
            return entry;
          }),
        );
        setCommanders(entries);

        // 2. Read Open PvP Veil Fight Lobbies (100 cSHARD Stake Pit)
        const lobbyIds = (await sepoliaPublicClient.readContract({
          address: arenaAddr,
          abi: VEILBORN_ARENA_ABI,
          functionName: "getAllLobbyIds",
        })) as bigint[];

        const lobbyItems = await Promise.all(
          lobbyIds.map(async (lidBig) => {
            const lid = Number(lidBig);
            const lData = (await sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "lobbies",
              args: [lidBig],
            })) as [bigint, Address, `0x${string}`, boolean, boolean, number, bigint];

            const active = lData[3];
            if (!active) return null;

            const host = lData[1];
            const isChampionBot = lData[4];
            const fIdsBig = (await sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "getLobbyFighterIds",
              args: [lidBig],
            })) as [bigint, bigint, bigint];

            const fIds: [number, number, number] = [
              Number(fIdsBig[0]),
              Number(fIdsBig[1]),
              Number(fIdsBig[2]),
            ];

            const [h0, h1, h2] = await Promise.all(
              fIds.map(
                (cid) =>
                  sepoliaPublicClient.readContract({
                    address: arenaAddr,
                    abi: VEILBORN_ARENA_ABI,
                    functionName: "getFighterCiphertext",
                    args: [BigInt(cid)],
                  }) as Promise<[Address, boolean, `0x${string}`]>,
              ),
            );

            const cmdInfo = profileMap.get(host.toLowerCase());
            const npcMeta = chainContracts?.npcGuardians.find(
              (g) => g.address.toLowerCase() === host.toLowerCase(),
            );

            const built: OpenLobbyItem = {
              lobbyId: lid,
              host,
              hostHandle: cmdInfo?.handle || `${host.slice(0, 6)}…${host.slice(-4)}`,
              hostWins: cmdInfo?.wins || 0,
              hostXp: cmdInfo?.xp ?? npcMeta?.initialXp ?? 0,
              isChampionBot,
              active: Boolean(active),
              fighterIds: fIds,
              fighterHandles: [h0[2], h1[2], h2[2]] as [string, string, string],
              previewArchetypeId: npcMeta?.archetypeId ?? (lid * 2) % 8,
            };
            return built;
          }),
        );

        // Put real human player lobbies FIRST, followed by Tiered Veil Champions!
        const activeLobbies = lobbyItems.filter((x): x is OpenLobbyItem => x !== null);
        activeLobbies.sort((a, b) => Number(a.isChampionBot) - Number(b.isChampionBot));
        if (generation === worldRefreshGeneration.current) setOpenLobbies(activeLobbies);
      } catch (err) {
        console.error("Failed refreshing arena world:", err);
      }
    },
    [arenaAddr, shardAddr, chainContracts],
  );

  const refreshPlayerState = useCallback(
    async (userAddr: Address, blockNumber?: bigint) => {
      if (!arenaAddr || !shardAddr) return;
      const generation = ++playerRefreshGeneration.current;
      try {
        const [ethBal, p, encBalHandle, lastClaim, starterClaimed, opApproved, rawCardIds, activeLob] =
          await Promise.all([
            sepoliaPublicClient.getBalance({ address: userAddr }),
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "profiles",
              args: [userAddr],
            }) as Promise<OnchainProfileTuple>,
            sepoliaPublicClient.readContract({
              address: shardAddr,
              abi: VEIL_SHARD_ABI,
              functionName: "confidentialBalanceOf",
              args: [userAddr],
              blockNumber,
            }) as Promise<`0x${string}`>,
            sepoliaPublicClient.readContract({
              address: shardAddr,
              abi: VEIL_SHARD_ABI,
              functionName: "lastFaucetClaim",
              args: [userAddr],
            }) as Promise<bigint>,
            chainContracts?.faucetPolicy === "one-per-wallet" ? sepoliaPublicClient.readContract({
              address: shardAddr,
              abi: VEIL_SHARD_ABI,
              functionName: "starterClaimed",
              args: [userAddr],
            }) as Promise<boolean> : Promise.resolve(false),
            sepoliaPublicClient.readContract({
              address: shardAddr,
              abi: VEIL_SHARD_ABI,
              functionName: "isOperator",
              args: [userAddr, arenaAddr],
            }) as Promise<boolean>,
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "getPlayerFighters",
              args: [userAddr],
              blockNumber,
            }) as Promise<bigint[]>,
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "activeLobbyOfHost",
              args: [userAddr],
              blockNumber,
            }) as Promise<bigint>,
          ]);

        if (generation !== playerRefreshGeneration.current) return;
        setEthBalance(Number(formatEther(ethBal)).toFixed(4));
        const profile = parseOnchainProfile(p);
        setPlayerHandle(profile.handle);
        setPlayerWins(profile.wins);
        setPlayerLosses(profile.losses);
        setPlayerDefenses(profile.successfulDefenses);
        setPlayerXp(profile.xp);
        setHasDefenseSquad(profile.hasDefenseSquad);
        setMyActiveLobbyId(Number(activeLob));
        setShardBalanceHandle(encBalHandle);
        if (isEncryptedValueZero(encBalHandle)) {
          setDecryptedShardRaw(0n);
        }
        setFaucetClaimStatus({ account: userAddr.toLowerCase(), token: shardAddr.toLowerCase(), claimed: starterClaimed });
        setFaucetNextReady(lastClaim > 0n ? Number(lastClaim) + 1800 : 0);
        setIsOperatorApproved(opApproved);

        const metas = await Promise.all(
          rawCardIds.map(async (idBig) => {
            const id = Number(idBig);
            const [owner, burned, handle] = (await sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "getFighterCiphertext",
              args: [idBig],
              blockNumber,
            })) as [Address, boolean, `0x${string}`];
            return { id, owner, burned, handle };
          }),
        );

        const scope = `${arenaAddr.toLowerCase()}:${userAddr.toLowerCase()}`;
        if (forgeScopeRef.current !== scope) return;
        const activeCards = metas.filter((m) => !m.burned && !(consumedForgeRef.current.scope === scope && consumedForgeRef.current.ids.has(m.id)));
        setFighters((prev) =>
          activeCards.map((m) => {
            const key = normalizeHandleKey(m.handle);
            const cachedWord = decryptedCardMap[key];
            const prevDec = prev.find((pItem) => pItem.id === m.id && normalizeHandleKey(pItem.handle) === key)?.decrypted;
            return {
              ...m,
              decrypted: cachedWord !== undefined ? unpackFighter(cachedWord) : prevDec,
            };
          }),
        );

        setAttackSquadIds((prev) => {
          const validPrev = prev.filter((id) => activeCards.some((c) => c.id === id));
          if (validPrev.length === 3) return validPrev;
          return activeCards.slice(0, 3).map((c) => c.id);
        });

        if (p[5]) {
          const [d0, d1, d2] = await Promise.all([
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "defenseSquad",
              args: [userAddr, 0n],
            }) as Promise<bigint>,
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "defenseSquad",
              args: [userAddr, 1n],
            }) as Promise<bigint>,
            sepoliaPublicClient.readContract({
              address: arenaAddr,
              abi: VEILBORN_ARENA_ABI,
              functionName: "defenseSquad",
              args: [userAddr, 2n],
            }) as Promise<bigint>,
          ]);
          const guardIds = [Number(d0), Number(d1), Number(d2)];
          setDefenseDraftIds(guardIds);
          setDefenseOnchainIds(guardIds);
        } else { setDefenseOnchainIds([]); }
      } catch (err) {
        console.error("Failed refreshing player state:", err);
      }
    },
    [arenaAddr, shardAddr, decryptedCardMap, chainContracts?.faucetPolicy],
  );

  useEffect(() => {
    refreshArenaWorld(activeAccount);
  }, [activeAccount, refreshArenaWorld]);

  // Poll only while the lobby is visible. One in-flight refresh at a time avoids
  // stacking requests on slow RPCs; the chain remains the authoritative source.
  useEffect(() => {
    if (!activeAccount || activeTab !== "lobby") return;
    let alive = true, running = false;
    const update = async () => {
      if (!alive || running || document.visibilityState === "hidden") return;
      running = true;
      try { await refreshArenaWorld(activeAccount); } finally { running = false; }
    };
    void update();
    const timer = window.setInterval(() => void update(), 12000);
    const visible = () => { if (document.visibilityState === "visible") void update(); };
    document.addEventListener("visibilitychange", visible);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", visible); };
  }, [activeAccount, activeTab, refreshArenaWorld]);

  useEffect(() => {
    if (activeAccount) {
      refreshPlayerState(activeAccount);
    }
  }, [activeAccount, refreshPlayerState]);

  useEffect(() => {
    setFighters((prev) =>
      prev.map((f) => {
        const key = normalizeHandleKey(f.handle);
        return {
          ...f,
          decrypted:
            decryptedCardMap[key] !== undefined ? unpackFighter(decryptedCardMap[key]) : f.decrypted,
        };
      }),
    );
  }, [decryptedCardMap]);

  useEffect(() => {
    if (inspectedFighter) {
      const updated = fighters.find((f) => f.id === inspectedFighter.id);
      if (updated) setInspectedFighter(updated);
    }
  }, [fighters, inspectedFighter]);

  // -------------------------------------------------------------------------
  // Backend Username Sync (usernames shown in lobby + leaderboard)
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const online = await api.health();
      if (cancelled) return;
      setBackendOnline(online);
      const all = await api.getAllUsers();
      if (!cancelled) setUsernameMap(all);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeAccount) {
      setBackendUser(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const user = await api.getUser(activeAccount);
      if (cancelled) return;
      setBackendUser(user);
      if (user) {
        setUsernameDraft(user.username);
      } else {
        // First time: prompt to claim a username (prefill with onchain handle if any)
        setUsernameDraft(playerHandle || "");
        setUsernameModalOpen(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAccount]);

  const handleSaveUsername = async () => {
    if (!activeAccount) return;
    const clean = usernameDraft.trim();
    if (!isValidUsername(clean)) {
      setUsernameError("Username must be 3-24 characters: letters, numbers, underscore only.");
      return;
    }
    try {
      setUsernameError(null);
      const available = backendUser?.username.toLowerCase() === clean.toLowerCase() || await api.isUsernameAvailable(clean);
      if (!available) {
        setUsernameError("That username is already taken. Choose another.");
        return;
      }
      if (api.enabled) {
        if (!activeWalletClient) throw new Error("Connect your wallet to sign in.");
        await api.signIn(activeAccount, message => activeWalletClient.signMessage({ account: activeAccount, message }));
      }
      const user = await api.setUsername(activeAccount, clean);
      setBackendUser(user);
      setUsernameMap((prev) => ({ ...prev, [activeAccount.toLowerCase()]: user }));
      setUsernameModalOpen(false);
      showToast("success", `Username claimed: ${clean}`);
    } catch (err: unknown) {
      setUsernameError((err as Error).message || "Failed to save username");
    }
  };

  const handleTelegram = async (action: "link" | "status" | "unlink") => {
    if (!activeAccount || !activeWalletClient || !api.enabled) { setTelegramStatus("Configure a backend and connect your wallet first."); return; }
    try {
      setTelegramBusy(true); setTelegramStatus("");
      await api.signIn(activeAccount, message => activeWalletClient.signMessage({ account: activeAccount, message }));
      const result = await api.telegram(action, activeAccount);
      if (action === "link" && result.url) { setTelegramUrl(result.url); setTelegramStatus("Open the private link below and tap Start in Telegram. Then check status."); }
      if (action === "status") setTelegramStatus(result.linked ? "Telegram connected. Notifications require the backend watcher to be running." : "Telegram is not linked yet.");
      if (action === "unlink") { setTelegramUrl(""); setTelegramStatus("Telegram disconnected."); }
    } catch (err) { setTelegramStatus((err as Error).message || "Telegram setup failed."); }
    finally { setTelegramBusy(false); }
  };

  /** Display name for any wallet: backend username → onchain handle → truncated address */
  const displayNameFor = useCallback(
    (address: string, fallbackHandle?: string) => {
      const u = usernameMap[address.toLowerCase()];
      if (u?.username) return u.username;
      if (fallbackHandle) return fallbackHandle;
      return `${address.slice(0, 6)}…${address.slice(-4)}`;
    },
    [usernameMap],
  );


  // -------------------------------------------------------------------------
  // Zama Batch Decryption ("Unmask Combatants & Vault")
  // -------------------------------------------------------------------------

  const decryptHandlesBatch = useCallback(
    async (
      customArenaHandles: `0x${string}`[] = [],
      explicitShardHandle?: `0x${string}` | null,
    ) => {
      if (!activeAccount || !activeWalletClient) return null;

      const seen = new Set<string>();
      const inputs: Array<{ encryptedValue: `0x${string}`; contractAddress: Address }> = [];

      const balH = explicitShardHandle !== undefined ? explicitShardHandle : shardBalanceHandle;
      if (balH && !isEncryptedValueZero(balH)) {
        const k = normalizeHandleKey(balH);
        seen.add(k);
        inputs.push({ encryptedValue: balH, contractAddress: shardAddr });
      }

      for (const f of fighters) {
        if (!isEncryptedValueZero(f.handle)) {
          const k = normalizeHandleKey(f.handle);
          if (!seen.has(k) && (decryptedCardMap[k] === undefined || unpackFighter(decryptedCardMap[k]).rarity === "Dud")) {
            seen.add(k);
            inputs.push({ encryptedValue: f.handle, contractAddress: arenaAddr });
          }
        }
      }

      for (const h of customArenaHandles) {
        if (!isEncryptedValueZero(h)) {
          const k = normalizeHandleKey(h);
          if (!seen.has(k)) {
            seen.add(k);
            inputs.push({ encryptedValue: h, contractAddress: arenaAddr });
          }
        }
      }

      if (inputs.length === 0) {
        setVeilSightUnlocked(true);
        return {};
      }

      const rawResult = await decryptWithAclRetry(zamaSdk.decryption, inputs, activeAccount);

      const normalizedResult: Record<string, bigint> = {};
      for (const [k, v] of Object.entries(rawResult)) {
        if (v !== undefined && v !== null) {
          try {
            normalizedResult[normalizeHandleKey(k)] =
              typeof v === "bigint" ? v : BigInt(String(v));
          } catch {
            // ignore non-numeric
          }
        }
      }

      const balKey = balH ? normalizeHandleKey(balH) : null;
      if (balKey && normalizedResult[balKey] !== undefined) {
        setDecryptedShardRaw(normalizedResult[balKey]);
        setVaultProof({account: activeAccount.toLowerCase(), handle: balKey, amount: normalizedResult[balKey]});
      }

      const cardUpdates: Record<string, bigint> = {};
      for (const [k, val] of Object.entries(normalizedResult)) {
        if (k !== balKey) {
          cardUpdates[k] = val;
        }
      }

      if (Object.keys(cardUpdates).length > 0) {
        setDecryptedCardMap((prev) => {
          const merged = { ...prev, ...cardUpdates };
          setFighters((curr) =>
            curr.map((item) => {
              const ik = normalizeHandleKey(item.handle);
              return merged[ik] !== undefined
                ? { ...item, decrypted: unpackFighter(merged[ik]) }
                : item;
            }),
          );
          return merged;
        });
      }

      setVeilSightUnlocked(true);
      return normalizedResult;
    },
    [
      activeAccount,
      activeWalletClient,
      shardBalanceHandle,
      fighters,
      decryptedCardMap,
      shardAddr,
      arenaAddr,
      zamaSdk,
    ],
  );

  const handleUnlockVeilSight = async () => {
    try {
      setBusyMessage("Signing EIP-712 Zama session permit to unmask your Combatants & Shards…");
      await decryptHandlesBatch();
      showToast(
        "success",
        "Combatants & confidential cSHARD unmasked!",
      );
    } catch (err: unknown) {
      console.error("Unmask failed", err);
      showToast("error", "Your vault or combatants could not be unmasked yet. Check your wallet and try again shortly.");
    } finally {
      setBusyMessage(null);
    }
  };

  // Unmask the vault independently: a problematic fighter must not block balance checks.
  const handleUnmaskSummonVault = async () => {
    if (!activeAccount || !activeWalletClient) return;
    try {
      setBusyMessage("Checking and unmasking your current cSHARD vault…");
      const head = await sepoliaPublicClient.getBlockNumber({cacheTime: 0});
      const handle = await sepoliaPublicClient.readContract({address: shardAddr, abi: VEIL_SHARD_ABI, functionName: "confidentialBalanceOf", args: [activeAccount], blockNumber: head}) as Hex;
      setShardBalanceHandle(handle);
      if (isEncryptedValueZero(handle)) {setDecryptedShardRaw(0n);setVaultProof(null);showToast("info", "Your cSHARD vault is empty.");return;}
      const result = await decryptWithAclRetry(zamaSdk.decryption, [{encryptedValue:handle,contractAddress:shardAddr}], activeAccount);
      const found = Object.entries(result).find(([key]) => normalizeHandleKey(key) === normalizeHandleKey(handle));
      if (!found || found[1] == null) throw Error("The decryption service did not return your vault balance. Retry.");
      const amount = BigInt(String(found[1]));
      setDecryptedShardRaw(amount);
      setVaultProof({account:activeAccount.toLowerCase(),handle:normalizeHandleKey(handle),amount});
      showToast("success", `Vault unmasked: ${formatShards(amount)} cSHARD.`);
    } catch (err: unknown) {console.error("Vault unmask failed",err);showToast("error", "Your vault could not be unmasked yet. Check your wallet and try again shortly.");}
    finally {setBusyMessage(null);}
  };

  const ensureArenaOperator = async () => {
    if (!activeWalletClient || !activeAccount) throw new Error("Login first");
    const approvedNow = await sepoliaPublicClient.readContract({ address: shardAddr, abi: VEIL_SHARD_ABI, functionName: "isOperator", args: [activeAccount, arenaAddr] }) as boolean;
    if (approvedNow) { setIsOperatorApproved(true); return; }

    setBusyMessage("Approving VeilbornArena for confidential cSHARD wagers…");
    const hash = await activeWalletClient.writeContract({
      account: activeAccount,
      chain: sepoliaPublicClient.chain,
      address: shardAddr,
      abi: VEIL_SHARD_ABI,
      functionName: "setOperator",
      args: [arenaAddr, 281474976710655],
    });
    const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("cSHARD operator approval reverted.");
    setIsOperatorApproved(true);
  };

  // -------------------------------------------------------------------------
  // Onchain Actions (Shard Sanctum Shop, Faucet, Summon, Forge, Lobby, Raid)
  // -------------------------------------------------------------------------

  const handleConnectBurnerKey = () => {
    try {
      const { walletClient, address } = connectPrivateKeyWallet(privateKeyInput);
      setBurnerSession({ walletClient, address });
      setBurnerModalOpen(false);
      navigate("roster");
      showToast(
        "success",
        `Entered Veilborn Barracks as ${address.slice(0, 6)}…${address.slice(-4)}`,
      );
    } catch (err: unknown) {
      showToast("error", (err as Error).message || "Invalid private key");
    }
  };

  const handleBuyShards = async (ethAmountStr: string) => {
    if (!activeWalletClient || !activeAccount) return;
    let valueWei = 0n;
    try {
      valueWei = parseEther(ethAmountStr);
    } catch {
      showToast("error", "Enter a valid Sepolia ETH amount (minimum 0.0001 ETH).");
      return;
    }
    if (valueWei < parseEther("0.0001")) {
      showToast("error", "Minimum Shard Sanctum purchase is 0.0001 Sepolia ETH (100 cSHARD).");
      return;
    }

    try {
      setBusyMessage(
        `Swapping ${ethAmountStr} Sepolia ETH for confidential cSHARD in Shard Sanctum…`,
      );
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: shardAddr,
        abi: VEIL_SHARD_ABI,
        functionName: "buyShards",
        args: [true],
        value: valueWei,
      });
      await sepoliaPublicClient.waitForTransactionReceipt({ hash });

      const newBalHandle = (await sepoliaPublicClient.readContract({
        address: shardAddr,
        abi: VEIL_SHARD_ABI,
        functionName: "confidentialBalanceOf",
        args: [activeAccount],
      })) as `0x${string}`;

      setShardBalanceHandle(newBalHandle);
      setIsOperatorApproved(true);
      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);

      setBusyMessage("Unmasking updated cSHARD vault via Zama KMS…");
      await decryptHandlesBatch([], newBalHandle);
      showToast("success", `Shard Sanctum swap complete! Confidential cSHARD minted & approved.`);
    } catch (err: unknown) {
      const e = err as { shortMessage?: string; message?: string };
      showToast("error", e.shortMessage || e.message || "Shard Sanctum purchase failed");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleClaimFaucet = async () => {
    if (!activeWalletClient || !activeAccount || faucetBusyRef.current || busyMessage) return;
    if (chainContracts?.faucetPolicy === "one-per-wallet" && (faucetClaimStatus?.account !== activeAccount.toLowerCase() || faucetClaimStatus?.token !== shardAddr.toLowerCase() || faucetClaimStatus.claimed)) return;
    faucetBusyRef.current = true;
    try {
      setBusyMessage("Claiming 500 starter cSHARD from the Veil Faucet…");
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: shardAddr,
        abi: VEIL_SHARD_ABI,
        functionName: "claimFaucet",
        args: [true],
      });
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Starter claim transaction reverted.");
      if (chainContracts?.faucetPolicy === "one-per-wallet") setFaucetClaimStatus({ account: activeAccount.toLowerCase(), token: shardAddr.toLowerCase(), claimed: true });

      const newBalHandle = (await sepoliaPublicClient.readContract({
        address: shardAddr,
        abi: VEIL_SHARD_ABI,
        functionName: "confidentialBalanceOf",
        args: [activeAccount],
      })) as `0x${string}`;

      setShardBalanceHandle(newBalHandle);
      setIsOperatorApproved(true);
      await refreshPlayerState(activeAccount);

      setBusyMessage("Decrypting updated cSHARD vault…");
      await decryptHandlesBatch([], newBalHandle);
      showToast("success", "+500 starter cSHARD added to your confidential vault!");
    } catch (err: unknown) {
      const e = err as { shortMessage?: string; message?: string };
      showToast("error", e.shortMessage || e.message || "Faucet failed");
    } finally {
      faucetBusyRef.current = false;
      setBusyMessage(null);
    }
  };

  const handleSaveHandle = async () => {
    if (!activeWalletClient || !activeAccount || !handleDraft.trim()) return;
    try {
      setBusyMessage("Carving Commander Callsign onto the Veilborn Ledger…");
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "setHandle",
        args: [handleDraft.trim()],
      });
      await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      setHandleModalOpen(false);
      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);
      showToast("success", `Registered Commander Callsign: ${handleDraft.trim()}`);
    } catch (err: unknown) {
      showToast("error", (err as Error).message || "Failed setting callsign");
    } finally {
      setBusyMessage(null);
    }
  };

  // Summon Page Balance Guard + Pack Open
  const isZeroBalanceHandle = !shardBalanceHandle || isEncryptedValueZero(shardBalanceHandle);
  const vaultCurrent = !!activeAccount && !!shardBalanceHandle && !!vaultProof && vaultProof.account === activeAccount.toLowerCase() && vaultProof.handle === normalizeHandleKey(shardBalanceHandle) && decryptedShardRaw !== null;
  const hasEnoughShardsToSummon = !isZeroBalanceHandle && vaultCurrent && vaultProof.amount >= 100_000_000n;

  const handleOpenPack = async () => {
    if (!activeWalletClient || !activeAccount || !hasEnoughShardsToSummon || safeSummonStatus !== "available" || pendingSummon || lastPulledIds.length > 0 || busyMessage) return;
    let hash: Hex | null = null; let confirmed = false;
    try {
      await ensureArenaOperator();
      // Recheck at the chain head: the balance may have changed in another tab or transaction.
      const freshBlock = await sepoliaPublicClient.getBlockNumber({cacheTime: 0});
      const currentHandle = await sepoliaPublicClient.readContract({address: shardAddr, abi: VEIL_SHARD_ABI, functionName: "confidentialBalanceOf", args: [activeAccount], blockNumber: freshBlock}) as Hex;
      if (!vaultProof || vaultProof.account !== activeAccount.toLowerCase() || normalizeHandleKey(currentHandle) !== vaultProof.handle) {
        setShardBalanceHandle(currentHandle); setDecryptedShardRaw(null); setVaultProof(null);
        throw Error("Your vault balance changed. Unmask it again before summoning.");
      }
      setBusyMessage("Confirm the 100 cSHARD summon request…");
      hash = await activeWalletClient.writeContract({account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_SUMMON_ABI, functionName: "startSummon"});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") { hash = null; throw Error("Summon request reverted."); }
      confirmed = true; setDecryptedShardRaw(null); setVaultProof(null);
      setCinematic("summon-start");
      await loadSafeSummon(receipt.blockNumber); await refreshPlayerState(activeAccount);
      showToast("info", "Summon requested. Verify payment to mint your fighters, or cancel to recover escrow.");
    } catch (err: unknown) {
      if (!confirmed) setCinematic(current => current === "summon-start" ? null : current);
      const e = err as {shortMessage?: string; message?: string};
      showToast("error", confirmed ? `Request confirmed (${hash}) but status refresh failed. Refresh before retrying.` : hash ? `Request submitted (${hash}); check its status before retrying.` : (e.shortMessage || e.message || "Summon request failed"));
    } finally { setBusyMessage(null); }
  };

  const handleSettleSummon = async () => {
    if (!activeWalletClient || !activeAccount || !pendingSummon) return;
    let hash: Hex | null = null; let confirmed = false;
    try {
      setBusyMessage("Verifying confidential summon payment…");
      const result = await zamaSdk.decryption.decryptPublicValues([pendingSummon]);
      const value = result.clearValues[pendingSummon] ?? result.clearValues[pendingSummon.toLowerCase() as `0x${string}`];
      if (value !== true && value !== false && value !== 0n && value !== 1n) throw Error("Payment proof not ready; retry or cancel.");
      const paid = value === true || value === 1n;
      setBusyMessage(paid ? "Confirm the summon and mint three fighters…" : "Confirm the rejected summon; no fighters will be minted…");
      hash = await activeWalletClient.writeContract({account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_SUMMON_ABI, functionName: "settleSummon", args: [paid, result.decryptionProof]});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") { hash = null; throw Error("Settlement reverted; retry or cancel the request."); }
      confirmed = true; setDecryptedShardRaw(null);
      let minted: number[] = [];
      for (const log of receipt.logs) { if (log.address.toLowerCase() !== arenaAddr.toLowerCase()) continue; try { const e = decodeEventLog({abi: VEILBORN_ARENA_ABI,data: log.data,topics: log.topics}); if (e.eventName === "PackOpened") minted = (e.args as unknown as {fighterIds: readonly bigint[]}).fighterIds.map(Number); } catch { /* other event */ } }
      if (minted.length === 3) { setLastPulledIds(minted); setRevealedSummonIds([]); setCinematic("summon-end"); try { localStorage.setItem(summonDisplayKey, JSON.stringify(minted)); } catch { /* fighters remain on-chain even without local presentation */ } }
      await loadSafeSummon(receipt.blockNumber); await refreshPlayerState(activeAccount, receipt.blockNumber);
      showToast(paid ? "success" : "info", paid ? (minted.length === 3 ? "Three fighters summoned. Unmask them when ready." : "Summon settled; check your Barracks before retrying.") : "Payment was insufficient. No fighters were minted and no fee was charged.");
    } catch (err: unknown) {
      const e = err as {shortMessage?: string; message?: string};
      showToast("error", confirmed ? `Settlement confirmed (${hash}) but refresh failed. Check your Barracks before retrying.` : hash ? `Settlement submitted (${hash}); check status before retrying.` : (e.shortMessage || e.message || "Could not verify summon; retry or cancel."));
    } finally { setBusyMessage(null); }
  };

  const handleCancelSummon = async () => {
    if (!activeWalletClient || !activeAccount || !pendingSummon) return;
    let hash: Hex | null = null; let confirmed = false;
    try {
      setBusyMessage("Confirm summon cancellation and refund…");
      hash = await activeWalletClient.writeContract({account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_SUMMON_ABI, functionName: "cancelSummon"});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") { hash = null; throw Error("Cancellation reverted."); }
      confirmed = true; setDecryptedShardRaw(null); await loadSafeSummon(receipt.blockNumber); await refreshPlayerState(activeAccount);
      showToast("success", "Summon cancelled; encrypted escrow returned.");
    } catch (err: unknown) {
      const e=err as {shortMessage?:string;message?:string};
      showToast("error", confirmed ? `Cancellation confirmed (${hash}) but refresh failed.` : hash ? `Cancellation submitted (${hash}); check status before retrying.` : (e.shortMessage || e.message || "Cancellation failed"));
    } finally { setBusyMessage(null); }
  };

  // A single summoned card can be revealed without revealing the rest of the pack.
  const handleRevealSummoned = async (fighter: FighterItem) => {
    if (!activeAccount) return;
    if (fighter.decrypted && fighter.decrypted.rarity !== "Dud") { setRevealedSummonIds(ids => ids.includes(fighter.id) ? ids : [...ids, fighter.id]); return; }
    try {
      setBusyMessage("Unmasking this combatant…");
      const [owner,burned,handle] = await sepoliaPublicClient.readContract({address:arenaAddr,abi:VEILBORN_ARENA_ABI,functionName:"getFighterCiphertext",args:[BigInt(fighter.id)]}) as [Address,boolean,Hex];
      if(owner.toLowerCase()!==activeAccount.toLowerCase()||burned||isEncryptedValueZero(handle)) throw Error("Fighter ownership or ciphertext could not be confirmed.");
      const value=await revealFighterWord(zamaSdk.decryption,handle,arenaAddr,activeAccount,{onRetry:()=>setBusyMessage("The veil is still settling; retrying this reveal…")});
      if(forgeScopeRef.current!==forgeScope)return;
      setRevealedSummonIds(ids => ids.includes(fighter.id) ? ids : [...ids, fighter.id]);
      setDecryptedCardMap(prev => ({ ...prev, [normalizeHandleKey(handle)]: value }));
      setFighters(prev => prev.map(f => f.id === fighter.id ? { ...f, handle, decrypted: unpackFighter(value) } : f));
    } catch (err: unknown) {
      console.error("Fighter reveal failed", err);
      showToast("error", "Could not unmask this fighter yet. Please retry shortly; no new summon or payment is needed.");
    } finally { setBusyMessage(null); }
  };

  // The safe contract escrows first; fighters burn only on a verified true proof.
  const handleForgeTwins = async () => {
    if (!activeWalletClient || !activeAccount || !forgeSlotA || !forgeSlotB || safeForgeStatus !== "available" || pendingForge || forgeBusyRef.current) return;
    forgeBusyRef.current = true;
    let hash: `0x${string}` | null = null;
    let confirmed = false;
    try {
      const a = fighters.find(f => f.id === forgeSlotA), b = fighters.find(f => f.id === forgeSlotB);
      if (!a?.decrypted || !b?.decrypted || a.id === b.id || a.decrypted.rarity === "Dud" || a.decrypted.archetypeId !== b.decrypted.archetypeId || a.decrypted.rarity !== b.decrypted.rarity) throw new Error("Select two unmasked, matching combatants.");
      if ((a.decrypted.forgeGen || 1) + (b.decrypted.forgeGen || 1) > 255) throw new Error("A fused fighter can contain at most 255 original fighters.");
      await ensureArenaOperator();
      if (forgeScopeRef.current !== forgeScope) throw Error("Wallet changed; reconnect before starting fusion.");
      setBusyMessage("Confirm the safe forge request in your wallet…");
      hash = await activeWalletClient.writeContract({ account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_FORGE_ABI, functionName: "startForge", args: [BigInt(a.id), BigInt(b.id)] });
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") { hash = null; throw new Error("Forge request reverted; no fighters were burned."); }
      confirmed = true;
      if (forgeScopeRef.current !== forgeScope) { showToast("info", `Forge request confirmed (${hash}). Reconnect the original wallet to finish or cancel.`); return; }
      setForgeSlotA(null); setForgeSlotB(null); setDecryptedShardRaw(null);
      const request = await loadSafeForge(receipt.blockNumber);
      if (!request || forgeScopeRef.current !== forgeScope) throw Error("Could not load the pending forge. Return to Twin Forge to resume or cancel it.");
      await refreshPlayerState(activeAccount, receipt.blockNumber);
      showToast("info", "Request confirmed. Preparing verification; your wallet will ask for a second confirmation.");
      await performForgeSettlement(request);
    } catch (err: unknown) {
      const e = err as { shortMessage?: string; message?: string };
      showToast("error", confirmed ? `Forge request confirmed (${hash}), but status refresh failed. Recheck pending forge; do not start another.` : hash ? `Forge request submitted (${hash}); confirmation is unknown. Check its status before retrying.` : (e.shortMessage || e.message || "Forge request failed"));
    } finally { forgeBusyRef.current = false; setBusyMessage(null); }
  };

  const performForgeSettlement = async (request: PendingForgeView) => {
    if (!activeWalletClient || !activeAccount || forgeScopeRef.current !== forgeScope) return;
    let hash: `0x${string}` | null = null;
    let confirmed = false;
    try {
      setBusyMessage("Verifying encrypted forge eligibility with Zama…");
      const result = await zamaSdk.decryption.decryptPublicValues([request.handle]);
      if (forgeScopeRef.current !== forgeScope) throw Error("Wallet changed. Reconnect to resume your pending forge.");
      const raw = result.clearValues[request.handle] ?? result.clearValues[request.handle.toLowerCase() as `0x${string}`];
      if (raw !== true && raw !== false && raw !== 0n && raw !== 1n) throw new Error("Eligibility proof is not ready; retry or cancel your forge.");
      const eligible = raw === true || raw === 1n;
      setBusyMessage(eligible ? "Confirm burning both fighters and minting the fused fighter…" : "Confirm unlocking both fighters; no fee was charged…");
      hash = await activeWalletClient.writeContract({ account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_FORGE_ABI, functionName: "settleForge", args: [eligible, result.decryptionProof] });
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") { hash = null; throw new Error("Forge settlement reverted. Your pending request can be retried or cancelled."); }
      confirmed = true;
      if (forgeScopeRef.current !== forgeScope) { showToast("info", `Forge settlement confirmed (${hash}). Reconnect the original wallet to see the result.`); return; }
      setDecryptedShardRaw(null);
      if (eligible) { const consumed = [request.idA, request.idB]; if (consumedForgeRef.current.scope === forgeScope) consumed.forEach(id => consumedForgeRef.current.ids.add(id)); setFighters(prev => prev.filter(f => !consumed.includes(f.id))); setForgeSlotA(null); setForgeSlotB(null); }
      await loadSafeForge(receipt.blockNumber);
      await refreshPlayerState(activeAccount, receipt.blockNumber);
      if (!eligible) { showToast("info", "Forge rejected: payment or match failed. Both fighters remain and no fee was charged."); return; }
      let id = 0;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== arenaAddr.toLowerCase()) continue;
        try { const event = decodeEventLog({ abi: VEILBORN_ARENA_ABI, data: log.data, topics: log.topics }); if (event.eventName === "FightersForged") id = Number((event.args as unknown as { newFighterId: bigint }).newFighterId); } catch { /* another event */ }
      }
      showToast("success", id ? `Fused combatant #${id} forged! Unmask it in your Barracks.` : "Forge settled. Check your Barracks for the fused fighter.");
    } catch (err: unknown) {
      const e = err as { shortMessage?: string; message?: string };
      showToast("error", confirmed ? `Settlement confirmed (${hash}), but refresh failed. Check your Barracks before retrying.` : hash ? `Settlement submitted (${hash}); check its status before retrying.` : (e.shortMessage || e.message || "Forge verification failed; retry or cancel."));
    } finally { setBusyMessage(null); }
  };

  const handleSettleForge = async () => {
    if (!pendingForge || forgeBusyRef.current) return;
    forgeBusyRef.current = true;
    try { await performForgeSettlement(pendingForge); } finally { forgeBusyRef.current = false; }
  };

  const handleCancelForge = async () => {
    if (!activeWalletClient || !activeAccount || !pendingForge || forgeBusyRef.current) return;
    forgeBusyRef.current = true;
    let hash: `0x${string}` | null = null;
    let confirmed = false;
    try {
      setBusyMessage("Confirm cancellation and escrow refund…");
      hash = await activeWalletClient.writeContract({ account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: SAFE_FORGE_ABI, functionName: "cancelForge" });
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") { hash = null; throw new Error("Cancellation reverted; your forge remains pending."); }
      confirmed = true;
      if (forgeScopeRef.current !== forgeScope) { showToast("info", `Forge cancellation confirmed (${hash}). Reconnect the original wallet to see the result.`); return; }
      setDecryptedShardRaw(null);
      await loadSafeForge(receipt.blockNumber);
      await refreshPlayerState(activeAccount);
      showToast("success", "Forge cancelled. Both fighters are unlocked and the encrypted escrow was returned.");
    } catch (err: unknown) {
      const e = err as { shortMessage?: string; message?: string };
      showToast("error", confirmed ? `Cancellation confirmed (${hash}), but refresh failed. Check your forge status.` : hash ? `Cancellation submitted (${hash}); check status before retrying.` : (e.shortMessage || e.message || "Cancellation failed"));
    } finally { forgeBusyRef.current = false; setBusyMessage(null); }
  };

  // Enter 100-Shard PvP Veil Fight Lobby
  const refreshVaultAfterLobby = async (account: Address, receiptBlock: bigint): Promise<boolean> => {
    if (!veilSightUnlocked) return false;
    try {
      const head=await sepoliaPublicClient.getBlockNumber({cacheTime:0});
      const blockNumber=head>receiptBlock?head:receiptBlock;
      const handle=await sepoliaPublicClient.readContract({address:shardAddr,abi:VEIL_SHARD_ABI,functionName:"confidentialBalanceOf",args:[account],blockNumber}) as Hex;
      if (forgeScopeRef.current!==`${arenaAddr.toLowerCase()}:${account.toLowerCase()}`) return false;
      if (isEncryptedValueZero(handle)) {setShardBalanceHandle(handle);setDecryptedShardRaw(0n);setVaultProof(null);return true;}
      const result=await decryptWithAclRetry(zamaSdk.decryption,[{encryptedValue:handle,contractAddress:shardAddr}],account);
      const found=Object.entries(result).find(([key])=>normalizeHandleKey(key)===normalizeHandleKey(handle));
      if (!found || found[1]==null) return false;
      // Don't publish a balance for a handle superseded during the decrypt.
      const latest=await sepoliaPublicClient.readContract({address:shardAddr,abi:VEIL_SHARD_ABI,functionName:"confidentialBalanceOf",args:[account]}) as Hex;
      if (normalizeHandleKey(latest)!==normalizeHandleKey(handle)||forgeScopeRef.current!==`${arenaAddr.toLowerCase()}:${account.toLowerCase()}`) return false;
      const amount=BigInt(String(found[1]));setShardBalanceHandle(handle);setDecryptedShardRaw(amount);setVaultProof({account:account.toLowerCase(),handle:normalizeHandleKey(handle),amount});return true;
    } catch(error) {console.warn("Vault refresh after lobby confirmation",error);return false;}
  };

  const handleEnterFightLobby = async (squadIds: number[] = attackSquadIds) => {
    if (!activeWalletClient || !activeAccount) return;
    if (safeSummonStatus !== "available") { showToast("error", "Battle is disabled until the upgraded arena is available."); return; }
    if (squadIds.some(id => questLockedIds.includes(id) || (pendingForge && [pendingForge.idA, pendingForge.idB].includes(id)))) { showToast("error", "Combatants on a quest or in a pending forge cannot enter a lobby."); return; }
    if (squadIds.length !== 3) { showToast("error", "Choose 3 Combatants for your Fight Squad first!"); return; }
    let hash: Hex | null = null; let confirmed = false;
    try {
      setPendingShowdownTarget(null);
      await ensureArenaOperator();
      setBusyMessage("Staking 100 confidential cSHARD & opening a Veil Fight Lobby…");
      hash = await activeWalletClient.writeContract({account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: VEILBORN_ARENA_ABI, functionName: "enterFightLobby", args: [[BigInt(squadIds[0]),BigInt(squadIds[1]),BigInt(squadIds[2])]]});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") { hash=null; throw Error("Lobby transaction reverted."); }
      confirmed = true;
      let lobbyId: number | null = null;
      for (const log of receipt.logs) { if (log.address.toLowerCase() !== arenaAddr.toLowerCase()) continue; try { const event=decodeEventLog({abi:VEILBORN_ARENA_ABI,data:log.data,topics:log.topics}); if(event.eventName === "LobbyEntered") lobbyId=Number((event.args as unknown as {lobbyId:bigint}).lobbyId); } catch { /* other event */ } }
      if (lobbyId !== null) setMyActiveLobbyId(lobbyId);
      // The transaction is confirmed. Don't let an optional decrypt or a lagging RPC
      // present this as a failed creation or encourage a duplicate submission.
      setDecryptedShardRaw(null); setVaultProof(null);
      await Promise.all([refreshPlayerState(activeAccount, receipt.blockNumber), refreshArenaWorld(activeAccount)]);
      const vaultUpdated=await refreshVaultAfterLobby(activeAccount,receipt.blockNumber);
      showToast("success", `Lobby${lobbyId === null ? "" : ` #${lobbyId}`} opened. ${vaultUpdated ? "Vault updated." : "Unmask your vault to refresh the balance."} Stake eligibility is checked when the fight resolves.`);
    } catch (err: unknown) {
      console.error("Lobby creation issue", err);
      showToast(confirmed ? "info" : "error", confirmed ? `Lobby transaction confirmed (${hash}). Refresh the lobby list to see it.` : hash ? `Lobby transaction submitted (${hash}). Check its status before trying again.` : ((err as {shortMessage?:string;message?:string}).shortMessage || (err as Error).message || "Failed entering Veil Fight Lobby"));
    } finally { setBusyMessage(null); }
  };

  const handleCancelFightLobby = async (lobbyId: number) => {
    if (!activeWalletClient || !activeAccount) return;
    let hash: Hex | null = null; let confirmed = false;
    try {
      setBusyMessage("Withdrawing from Veil Fight Lobby & reclaiming its encrypted stake…");
      hash = await activeWalletClient.writeContract({account:activeAccount,chain:sepoliaPublicClient.chain,address:arenaAddr,abi:VEILBORN_ARENA_ABI,functionName:"cancelFightLobby",args:[BigInt(lobbyId)]});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") { hash=null; throw Error("Lobby cancellation reverted."); }
      confirmed=true; setDecryptedShardRaw(null); setVaultProof(null); setMyActiveLobbyId(0);
      await Promise.all([refreshPlayerState(activeAccount, receipt.blockNumber),refreshArenaWorld(activeAccount)]);
      const vaultUpdated=await refreshVaultAfterLobby(activeAccount,receipt.blockNumber);
      showToast("success", `Lobby cancellation confirmed; the contract submitted an encrypted return of its escrow. ${vaultUpdated ? "Vault updated." : "Unmask your vault to check the updated balance."}`);
    } catch (err: unknown) {
      console.error("Lobby cancellation issue", err);
      showToast(confirmed ? "info" : "error", confirmed ? `Cancellation confirmed (${hash}). Refresh your vault and lobby list.` : hash ? `Cancellation submitted (${hash}). Check its status before trying again.` : ((err as {shortMessage?:string;message?:string}).shortMessage || (err as Error).message || "Cancel lobby failed"));
    } finally { setBusyMessage(null); }
  };

  // Accept 100-Shard Veil Fight Lobby Clash!
  const handleAcceptLobbyFight = async (lobby: OpenLobbyItem, squadIds: number[] = attackSquadIds) => {
    if (!activeWalletClient || !activeAccount) return;
    if (safeSummonStatus !== "available") { showToast("error", "Battle is disabled until the upgraded arena is available; the current arena has an XP-farming issue."); return; }
    if (squadIds.some(id => questLockedIds.includes(id) || (pendingForge && [pendingForge.idA, pendingForge.idB].includes(id)))) { showToast("error", "Combatants on a quest or in a pending forge cannot enter a lobby."); return; }
    if (squadIds.length !== 3) {
      showToast("error", "Choose 3 Combatants in the Showdown picker first!");
      return;
    }

    const xpPreview = computeBoutXpSchedule(playerXp, lobby.hostXp, true);

    if (showdownBusyRef.current || showdownSubmitted) return;
    showdownBusyRef.current = true; setShowdownBusy(true); setShowdownError("");
    setCinematic("fight");
    let submittedBattleHash: Hex | null = null;
    try {
      await ensureArenaOperator();
      setBusyMessage(
        `Submitting the encrypted clash for the 200 cSHARD pot…`,
      );
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "acceptLobbyFight",
        args: [
          BigInt(lobby.lobbyId),
          [BigInt(squadIds[0]), BigInt(squadIds[1]), BigInt(squadIds[2])],
        ],
      });
      submittedBattleHash = hash; setShowdownSubmitted(true);
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") { submittedBattleHash = null; setShowdownSubmitted(false); throw Error("Battle transaction reverted."); }

      let battleId = 0;
      let resultHandle: `0x${string}` = "0x0";
      let boutTier = xpPreview.boutTier as number;
      let engageXp = xpPreview.loserEngageXp;

      for (const log of receipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: VEILBORN_ARENA_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "LobbyFightResolved") {
            const args = decoded.args as unknown as {
              battleId: bigint;
              boutTier: number;
              engageXpAwarded: number;
              resultHandle: `0x${string}`;
            };
            battleId = Number(args.battleId);
            boutTier = Number(args.boutTier || xpPreview.boutTier);
            engageXp = Number(args.engageXpAwarded || xpPreview.loserEngageXp);
            resultHandle = args.resultHandle;
          }
        } catch {
          // ignore
        }
      }

      if (!battleId || resultHandle === "0x0") throw Error(`Battle submitted (${hash}), but its event was not found; check the receipt before retrying.`);
      setActiveBattle({
        battleId,
        opponentName: lobby.hostHandle,
        opponentAddress: lobby.host,
        opponentXp: lobby.hostXp,
        isLobbyStakeFight: true,
        boutTier,
        engageXpAwarded: engageXp,
        winnerTotalXp: xpPreview.winnerTotalXp,
        victoryBonusXp: xpPreview.victoryBonusXp,
        resultHandle,
        txHash: hash,
      });

      setBusyMessage("Decrypting 3-Round Clash Result & settling 200 cSHARD Pot…");
      const pubDec = await zamaSdk.decryption.decryptPublicValues([resultHandle]);
      const clearValue = pubDec.clearValues[resultHandle] ?? pubDec.clearValues[normalizeHandleKey(resultHandle) as `0x${string}`];
      if (clearValue === undefined) throw Error("The public battle result is not available yet.");
      const clearVal = Number(clearValue);
      if (!Number.isInteger(clearVal) || clearVal < 0 || clearVal > 255) throw Error("The battle proof returned an invalid result. Use battle recovery to retry.");
      const parsed = unpackBattleMask(clearVal);

      setActiveBattle({
        battleId,
        opponentName: lobby.hostHandle,
        opponentAddress: lobby.host,
        opponentXp: lobby.hostXp,
        isLobbyStakeFight: true,
        boutTier,
        engageXpAwarded: engageXp,
        winnerTotalXp: xpPreview.winnerTotalXp,
        victoryBonusXp: xpPreview.victoryBonusXp,
        resultHandle,
        txHash: hash,
        decrypted: parsed,
        rawMask: clearVal,
        decryptionProof: pubDec.decryptionProof,
        verifiedOnLeaderboard: false,
      });

      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);
      if (veilSightUnlocked) {
        const newBalHandle = (await sepoliaPublicClient.readContract({
          address: shardAddr,
          abi: VEIL_SHARD_ABI,
          functionName: "confidentialBalanceOf",
          args: [activeAccount],
        })) as `0x${string}`;
        await decryptHandlesBatch([], newBalHandle);
      }
    } catch (err: unknown) {
      setCinematic(current => current === "fight" ? null : current);
      const message = submittedBattleHash ? `Battle submitted (${submittedBattleHash}). Check the receipt or use battle recovery before retrying.` : (err as Error).message || "Veil Fight Lobby clash failed";
      setShowdownError(message); showToast("error", message);
    } finally {
      showdownBusyRef.current = false; setShowdownBusy(false); setBusyMessage(null);
    }
  };

  const handleClearDefenseSquad = async () => {
    if (!activeWalletClient || !activeAccount || !onchainQuestAvailable) return;
    try {
      setBusyMessage("Retiring your guard squad on Sepolia…");
      const hash = await activeWalletClient.writeContract({account: activeAccount, chain: sepoliaPublicClient.chain, address: arenaAddr, abi: VEILBORN_ARENA_ABI, functionName: "clearDefenseSquad"});
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({hash});
      if (receipt.status !== "success") throw new Error("Guard retirement transaction reverted");
      setDefenseDraftIds([]);
      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);
      showToast("success", "Guard squad retired. Those fighters can now join a quest.");
    } catch (err) { showToast("error", (err as Error).message || "Could not retire guard squad"); }
    finally { setBusyMessage(null); }
  };

  const handleSaveDefenseSquad = async () => {
    if (defenseDraftIds.some(id => questLockedIds.includes(id) || (pendingForge && [pendingForge.idA, pendingForge.idB].includes(id)))) { showToast("error", "A combatant is on a quest or in a pending forge."); return; }
    if (!activeWalletClient || !activeAccount || defenseDraftIds.length !== 3) return;
    try {
      setBusyMessage("Sealing 3-Combatant Guard Squad on Sepolia…");
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "setDefenseSquad",
        args: [
          [BigInt(defenseDraftIds[0]), BigInt(defenseDraftIds[1]), BigInt(defenseDraftIds[2])],
        ],
      });
      await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);
      showToast("success", "Hidden Guard Squad sealed on Sepolia!");
    } catch (err: unknown) {
      showToast("error", (err as Error).message || "Failed setting Guard Squad");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRunScout = async (defender: CommanderEntry, clueType: 0 | 1 | 2) => {
    if (!activeWalletClient || !activeAccount) return;
    const leadId = attackSquadIds[0] || fighters[0]?.id || 0;
    if (clueType === 1 && !leadId) {
      showToast("error", "Summon at least 1 Combatant first!");
      return;
    }

    try {
      setScoutTarget(null);
      await ensureArenaOperator();
      setBusyMessage(`Sweeping ${defender.handle}'s encrypted lineup via FHE Radar (15 cSHARD)…`);
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "scoutDefender",
        args: [defender.address, clueType, BigInt(leadId)],
      });
      await sepoliaPublicClient.waitForTransactionReceipt({ hash });

      const clueHandle = (await sepoliaPublicClient.readContract({
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "getLatestScoutHandle",
        args: [activeAccount, defender.address],
      })) as `0x${string}`;

      const newBalHandle = (await sepoliaPublicClient.readContract({
        address: shardAddr,
        abi: VEIL_SHARD_ABI,
        functionName: "confidentialBalanceOf",
        args: [activeAccount],
      })) as `0x${string}`;

      setBusyMessage("Decrypting private Scout Radar Intel…");
      const decMap = await decryptHandlesBatch([clueHandle], newBalHandle);
      const rawVal = Number(decMap?.[normalizeHandleKey(clueHandle)] ?? 255n);

      let label = "Insufficient cSHARD";
      if (rawVal !== 255) {
        if (clueType === 0) {
          label =
            rawVal === 4
              ? "Dominant Realm: Mixed Lineup"
              : `Dominant Realm: ${REALMS[rawVal]} (>=2 Combatants!)`;
        } else if (clueType == 1) {
          label =
            rawVal === 1
              ? "Lead Speed: Rival Slot #1 is FASTER"
              : "Lead Speed: Your Lead strikes FIRST";
        } else {
          const tiers: Record<number, string> = {
            1: "Power Tier: LOW (<450)",
            2: "Power Tier: MID (450–750)",
            3: "Power Tier: HIGH (>750)",
          };
          label = tiers[rawVal] || `Power Tier: ${rawVal}`;
        }
      }

      setScoutIntelByDefender((prev) => ({
        ...prev,
        [defender.address.toLowerCase()]: { clueType, label, handle: clueHandle },
      }));
      showToast("success", label);
    } catch (err: unknown) {
      showToast("error", (err as Error).message || "Scout failed");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleLaunchAmbush = async (defender: CommanderEntry, squadIds: number[] = attackSquadIds) => {
    if (!activeWalletClient || !activeAccount) return;
    if (squadIds.length !== 3) {
      showToast("error", "Choose 3 Combatants for your Raid Squad first!");
      return;
    }

    const xpPreview = computeBoutXpSchedule(playerXp, defender.xp, false);

    setCinematic("fight");
    try {
      setPendingShowdownTarget(null);
      await ensureArenaOperator();
      setBusyMessage(`Launching Shadow Raid on ${defender.handle}'s Guard Squad…`);
      const hash = await activeWalletClient.writeContract({
        account: activeAccount,
        chain: sepoliaPublicClient.chain,
        address: arenaAddr,
        abi: VEILBORN_ARENA_ABI,
        functionName: "ambush",
        args: [
          defender.address,
          [BigInt(squadIds[0]), BigInt(squadIds[1]), BigInt(squadIds[2])],
        ],
      });
      const receipt = await sepoliaPublicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw Error("Battle transaction reverted.");

      let battleId = 0;
      let resultHandle: `0x${string}` = "0x0";
      let boutTier = xpPreview.boutTier as number;
      let engageXp = xpPreview.loserEngageXp;

      for (const log of receipt.logs) {
        try {
          const decoded = decodeEventLog({
            abi: VEILBORN_ARENA_ABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "AmbushResolved") {
            const args = decoded.args as unknown as {
              battleId: bigint;
              boutTier: number;
              engageXpAwarded: number;
              resultHandle: `0x${string}`;
            };
            battleId = Number(args.battleId);
            boutTier = Number(args.boutTier || xpPreview.boutTier);
            engageXp = Number(args.engageXpAwarded || xpPreview.loserEngageXp);
            resultHandle = args.resultHandle;
          }
        } catch {
          // ignore
        }
      }

      setActiveBattle({
        battleId,
        opponentName: defender.handle,
        opponentAddress: defender.address,
        opponentXp: defender.xp,
        isLobbyStakeFight: false,
        boutTier,
        engageXpAwarded: engageXp,
        winnerTotalXp: xpPreview.winnerTotalXp,
        victoryBonusXp: xpPreview.victoryBonusXp,
        resultHandle,
        txHash: hash,
      });

      const pubDec = await zamaSdk.decryption.decryptPublicValues([resultHandle]);
      const clearValue = pubDec.clearValues[resultHandle] ?? pubDec.clearValues[normalizeHandleKey(resultHandle) as `0x${string}`];
      if (clearValue === undefined) throw Error("The public battle result is not available yet.");
      const clearVal = Number(clearValue);
      if (!Number.isInteger(clearVal) || clearVal < 0 || clearVal > 255) throw Error("The battle proof returned an invalid result. Use battle recovery to retry.");
      const parsed = unpackBattleMask(clearVal);

      setActiveBattle({
        battleId,
        opponentName: defender.handle,
        opponentAddress: defender.address,
        opponentXp: defender.xp,
        isLobbyStakeFight: false,
        boutTier,
        engageXpAwarded: engageXp,
        winnerTotalXp: xpPreview.winnerTotalXp,
        victoryBonusXp: xpPreview.victoryBonusXp,
        resultHandle,
        txHash: hash,
        decrypted: parsed,
        rawMask: clearVal,
        decryptionProof: pubDec.decryptionProof,
        verifiedOnLeaderboard: false,
      });

      await Promise.all([refreshPlayerState(activeAccount), refreshArenaWorld(activeAccount)]);
      if (veilSightUnlocked) {
        const newBalHandle = (await sepoliaPublicClient.readContract({
          address: shardAddr,
          abi: VEIL_SHARD_ABI,
          functionName: "confidentialBalanceOf",
          args: [activeAccount],
        })) as `0x${string}`;
        await decryptHandlesBatch([], newBalHandle);
      }
    } catch (err: unknown) {
      setCinematic(current => current === "fight" ? null : current);
      showToast("error", (err as Error).message || "Shadow Raid failed");
    } finally {
      setBusyMessage(null);
    }
  };

  // -------------------------------------------------------------------------
  // Derived Twin Forge Pairs (Same Name + Same Rarity ONLY!)
  // -------------------------------------------------------------------------

  const forgePendingIds = pendingForge ? [pendingForge.idA, pendingForge.idB] : [];
  const forgeDefenseIds = hasDefenseSquad ? defenseOnchainIds : [];
  const forgeLobbyLockedIds = openLobbies.filter(l => l.host.toLowerCase() === activeAccount?.toLowerCase()).flatMap(l => l.fighterIds);
  const twinForgeGroups = useMemo(() => {
    const groups = new Map<string, FighterItem[]>();
    for (const f of fighters) {
      if (f.burned || questLockedIds.includes(f.id) || forgeLobbyLockedIds.includes(f.id) || forgeDefenseIds.includes(f.id) || forgePendingIds.includes(f.id) || !f.decrypted || f.decrypted.rarity === "Dud") continue;
      const key = `${f.decrypted.archetypeId}:${f.decrypted.rarity}`;
      const arr = groups.get(key) || [];
      arr.push(f);
      groups.set(key, arr);
    }
    return Array.from(groups.values()).filter((arr) => arr.length >= 2);
  }, [fighters, questLockedIds, openLobbies, activeAccount, hasDefenseSquad, defenseOnchainIds, pendingForge]);

  const cardSlotA = fighters.find((f) => f.id === forgeSlotA) || null;
  const cardSlotB = fighters.find((f) => f.id === forgeSlotB) || null;

  const isTwinCompatibleWithSlotA = (candidate: FighterItem): boolean => {
    if (!candidate.decrypted || candidate.decrypted.rarity === "Dud") return false;
    if (!cardSlotA || !cardSlotA.decrypted) return true;
    if (candidate.id === cardSlotA.id) return true;
    return (
      candidate.decrypted.archetypeId === cardSlotA.decrypted.archetypeId &&
      candidate.decrypted.rarity === cardSlotA.decrypted.rarity &&
      (candidate.decrypted.forgeGen || 1) + (cardSlotA.decrypted.forgeGen || 1) <= 255
    );
  };

  const toggleSquadSelection = (
    id: number,
    current: number[],
    setter: React.Dispatch<React.SetStateAction<number[]>>,
  ) => {
    if ((questLockedIds.includes(id) || forgePendingIds.includes(id)) && !current.includes(id)) { showToast("error", "This combatant is on a quest or in a pending forge."); return; }
    if (current.includes(id)) {
      setter(current.filter((x) => x !== id));
    } else if (current.length < 3) {
      setter([...current, id]);
    } else {
      setter([current[1], current[2], id]);
    }
  };

  const divisionMeta = getDivisionByXp(playerXp);
  const xpProgressPct = useMemo(() => {
    if (!divisionMeta.nextXp) return 100;
    const span = divisionMeta.nextXp - divisionMeta.minXp;
    const into = Math.max(0, playerXp - divisionMeta.minXp);
    return Math.min(100, Math.round((into / span) * 100));
  }, [playerXp, divisionMeta]);

  const customEthQuote = useMemo(() => {
    const num = Number(customEthInput);
    if (!Number.isFinite(num) || num <= 0) return { shards: 0, bonusLabel: "0%" };
    const base = num * 1_000_000;
    if (num >= 0.005) return { shards: Math.round(base * 1.25), bonusLabel: "+25% Bonus" };
    if (num >= 0.0025) return { shards: Math.round(base * 1.15), bonusLabel: "+15% Bonus" };
    return { shards: Math.round(base), bonusLabel: "Standard Rate" };
  }, [customEthInput]);

  // Build ShowdownOpponentInfo for VsShowdownModal
  const activeShowdownInfo: ShowdownOpponentInfo | null = useMemo(() => {
    if (!pendingShowdownTarget) return null;

    if (pendingShowdownTarget.mode === "challenge-lobby") {
      const l = pendingShowdownTarget.lobby;
      const oppDiv = getDivisionByXp(l.hostXp);
      const xpSched = computeBoutXpSchedule(playerXp, l.hostXp, true);
      return {
        mode: "challenge-lobby",
        lobbyId: l.lobbyId,
        opponentAddress: l.host,
        opponentName: l.hostHandle,
        opponentDivisionTitle: oppDiv.title,
        opponentDivisionColor: oppDiv.color,
        opponentXp: l.hostXp,
        opponentWins: l.hostWins,
        fighterIds: l.fighterIds,
        fighterHandles: l.fighterHandles,
        boutTierTitle: xpSched.boutTierTitle,
        winnerTotalXp: xpSched.winnerTotalXp,
        loserEngageXp: xpSched.loserEngageXp,
      };
    }

    if (pendingShowdownTarget.mode === "host-lobby") {
      const xpSched = computeBoutXpSchedule(playerXp, playerXp, true);
      return {
        mode: "host-lobby",
        opponentName: "Awaiting Arena Challenger",
        opponentDivisionTitle: "Any Division",
        opponentDivisionColor: "text-amber-300 border-amber-400/50 bg-amber-950/70",
        opponentXp: playerXp,
        opponentWins: 0,
        fighterIds: [0, 0, 0],
        fighterHandles: [
          "0x9f3b...encrypted_challenger_slot_1",
          "0x7a1c...encrypted_challenger_slot_2",
          "0x4e8d...encrypted_challenger_slot_3",
        ],
        boutTierTitle: xpSched.boutTierTitle,
        winnerTotalXp: xpSched.winnerTotalXp,
        loserEngageXp: xpSched.loserEngageXp,
      };
    }

    const d = pendingShowdownTarget.defender;
    const oppDiv = getDivisionByXp(d.xp);
    const xpSched = computeBoutXpSchedule(playerXp, d.xp, false);
    const intel = scoutIntelByDefender[d.address.toLowerCase()];
    return {
      mode: "shadow-raid",
      opponentAddress: d.address,
      opponentName: d.handle,
      opponentDivisionTitle: oppDiv.title,
      opponentDivisionColor: oppDiv.color,
      opponentXp: d.xp,
      opponentWins: d.wins,
      fighterIds: d.defenseCardIds,
      fighterHandles: d.defenseHandles,
      boutTierTitle: xpSched.boutTierTitle,
      winnerTotalXp: xpSched.winnerTotalXp,
      loserEngageXp: xpSched.loserEngageXp,
      decryptedScoutLabel: intel?.label,
    };
  }, [pendingShowdownTarget, playerXp, scoutIntelByDefender]);

  const nowSec = Math.floor(Date.now() / 1000);
  const faucetCooldownLeft = Math.max(0, faucetNextReady - nowSec);
  const scopedFaucetClaim = activeAccount && faucetClaimStatus?.account === activeAccount.toLowerCase() && faucetClaimStatus.token === shardAddr.toLowerCase() ? Number(faucetClaimStatus.claimed) : null;
  const { oneTime: faucetOneTime, claimed: faucetClaimed, checking: faucetChecking, disabled: faucetUnavailable, label: faucetLabel } = starterFaucetStatus(chainContracts?.faucetPolicy, scopedFaucetClaim, faucetCooldownLeft);
  const faucetDisabled = faucetUnavailable || !!busyMessage;


  const sidebarMenus: Array<{
    key: TabKey;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeTone?: string;
  }> = [
    {
      key: "roster",
      label: "Barracks",
      subtitle: "Fight Squad & Dossiers",
      icon: Shield,
      badge: `${fighters.length}`,
      badgeTone: "bg-red-950/90 text-red-200 border-red-500/40",
    },
    {
      key: "summon",
      label: "Summon Altar",
      subtitle: "Pull 3 Combatants",
      icon: Sparkles,
      badge: "100 cSHARD",
      badgeTone: "bg-amber-950/90 text-amber-300 border-amber-500/40",
    },
    {
      key: "lobby",
      label: "Veil Fight Lobby",
      subtitle: "3v3 VS Showdown + XP",
      icon: Swords,
      badge: `${openLobbies.length} Open`,
      badgeTone: "bg-red-600 text-white border-red-400",
    },
    {
      key: "tournaments",
      label: "Tournaments",
      subtitle: "Host & compete for prizes",
      icon: Trophy,
    },
    {
      key: "forge",
      label: "Twin Forge",
      subtitle: "Same Name & Rarity",
      icon: Hammer,
      badge: twinForgeGroups.length > 0 ? `${twinForgeGroups.length} Ready` : undefined,
      badgeTone: "bg-purple-950/90 text-purple-200 border-purple-500/40",
    },
    {
      key: "ambush",
      label: "Shadow Quests",
      subtitle: "10 Realms · Timed Expeditions",
      icon: MapIcon,
    },
    {
      key: "shop",
      label: "Shard Sanctum",
      subtitle: "Swap ETH -> cSHARD",
      icon: ShoppingBag,
      badge: "Up to +25%",
      badgeTone: "bg-emerald-950/90 text-emerald-300 border-emerald-500/40",
    },
    {
      key: "leaderboard",
      label: "Hall of Champions",
      subtitle: "XP-Ranked Leaderboard",
      icon: Trophy,
      badge: `${playerXp} XP`,
      badgeTone: "bg-amber-950/90 text-amber-200 border-amber-400/50",
    },
  ];

  // =========================================================================
  // DISCONNECTED LANDING SCREEN — VEILBORN DARK-FANTASY ARENA
  // =========================================================================
  const infoPath = window.location.pathname.replace(/\/$/, "");
  if (infoPath === "/guide" || infoPath === "/combatants" || infoPath === "/protocol") return <InfoPage page={infoPath.slice(1) as "guide" | "combatants" | "protocol"} />;
  if (!activeAccount) {
    return (
      <div className="min-h-screen bg-[#050407] text-stone-100 flex flex-col">
        {/* Full-Screen Hero Arena */}
        <section className="relative min-h-[88vh] w-full flex flex-col items-center justify-center overflow-hidden border-b border-red-900/40">
          <HeroScene />
          <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/40 to-[#050407]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_15%,rgba(5,4,7,0.88)_85%)]" />
          <div aria-hidden="true" className="landing-embers absolute inset-0 pointer-events-none" />

          {/* Top Bar */}
          <div className="absolute top-0 inset-x-0 z-20 max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img src="/favicon.svg" alt="" className="w-8 h-8" />
              <span className="font-veil text-xl font-black tracking-widest text-white">
                VEILBORN
              </span>
            </div>
            <div className="flex items-center gap-2">{soundButton}<span className="hidden sm:inline px-3 py-1 rounded border border-amber-500/40 bg-black/70 text-amber-300 text-xs font-bold uppercase tracking-widest">Zama FHEVM · Sepolia Live</span></div>
          </div>

          {/* Dead-Center Veilborn Call-To-Action */}
          <div className="relative z-20 max-w-3xl mx-auto px-6 text-center flex flex-col items-center">
            <span className="px-4 py-1 rounded-full bg-red-950/85 border border-red-500/50 text-red-300 text-xs font-extrabold uppercase tracking-[0.25em] mb-5 shadow-lg">
              Confidential Onchain Arena
            </span>

            <h1 className="font-veil text-5xl sm:text-7xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-b from-amber-200 via-amber-400 to-red-600 drop-shadow-[0_6px_24px_rgba(220,38,38,0.65)]">
              VEILBORN
            </h1>

            <p className="font-veil text-lg sm:text-2xl font-bold text-stone-100 mt-2 tracking-widest uppercase">
              Born in the shadow. Forged in cipher.
            </p>

            <p className="text-sm sm:text-base text-stone-300 max-w-xl mt-4 leading-relaxed">
              Summon encrypted warriors, forge your squad, and enter the arena where every battle unfolds on-chain, behind the veil.
            </p>

            {/* CENTERED "LOGIN TO FIGHT" BUTTON -> RAINBOWKIT MODAL */}
            <div className="mt-9 flex flex-col items-center gap-3">
              <button
                onClick={() => {
                  if (openConnectModal) openConnectModal();
                }}
                className="veil-btn-glow px-10 py-5 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-600 hover:from-red-600 hover:to-amber-500 border-2 border-amber-300/80 font-veil text-xl sm:text-2xl font-black tracking-[0.18em] text-white uppercase transition-transform hover:scale-105 active:scale-95 flex items-center gap-3"
              >
                <Swords className="w-6 h-6 text-amber-200" />
                LOGIN TO FIGHT
              </button>

              <button
                onClick={() => setBurnerModalOpen(true)}
                className="text-xs font-bold uppercase tracking-widest text-stone-400 hover:text-amber-300 underline underline-offset-4 transition"
              >
                Playing inside embedded preview? Enter Sepolia Burner Key
              </button>
            </div>


          </div>
        </section>

        <LandingExperience onConnect={() => openConnectModal?.()} onPreview={setPreviewArchetype} />
        <footer className="border-t border-stone-900 py-6 text-center text-xs text-stone-500">VEILBORN · Experimental Sepolia testnet game</footer>

        {/* Preview Archetype Modal on Landing */}
        {previewArchetype && (
          <div
            onClick={() => setPreviewArchetype(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          >
            <div
              ref={previewDialogRef} role="dialog" aria-modal="true" aria-label={`${previewArchetype.name} preview`} tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl border-2 border-amber-500/60 bg-[#0b0910] overflow-hidden grid grid-cols-1 sm:grid-cols-12"
            >
              <div className="sm:col-span-5 bg-black">
                <img
                  src={previewArchetype.image}
                  alt={previewArchetype.name}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="sm:col-span-7 p-6 flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-widest text-red-400">
                    {previewArchetype.realm} Realm Combatant
                  </span>
                  <h3 className="font-veil text-2xl font-black text-white mt-0.5">
                    {previewArchetype.name}
                  </h3>
                  <p className="text-xs font-bold text-amber-400">
                    {previewArchetype.title} · {previewArchetype.weapon}
                  </p>
                  <div className="mt-3 rounded-xl bg-amber-950/30 border border-amber-500/40 p-3 space-y-1">
                    <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5" /> {previewArchetype.abilityName}
                    </div>
                    <div className="text-[11px] font-bold text-red-300">
                      Theme only: {previewArchetype.abilityTrigger}
                    </div>
                    <p className="text-xs text-stone-200 leading-relaxed">
                      {previewArchetype.abilityDescription}
                    <span className="block mt-2 text-amber-200">Named abilities are flavor; combat uses shared realm and speed rules.</span>
                    </p>
                  </div>
                  <p className="text-xs text-stone-300 mt-3 leading-relaxed italic">
                    &ldquo;{previewArchetype.lore}&rdquo;
                  </p>
                </div>
                <button
                  onClick={() => setPreviewArchetype(null)}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 font-bold text-xs uppercase tracking-wider text-white"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Burner Key Modal for Embedded Preview */}
        {burnerModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#0c0912] border border-red-800/60 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-veil text-lg font-black text-white flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-amber-400" />
                  Sepolia Burner Key Login
                </h3>
                <button
                  onClick={() => setBurnerModalOpen(false)}
                  className="text-stone-400 hover:text-white text-sm"
                >
                  ✕
                </button>
              </div>
              <p className="text-xs text-stone-400 leading-relaxed">
                For instant testing inside an embedded preview without a browser extension, paste a
                funded Sepolia private key or generate a fresh burner key.
              </p>
              <input
                type="password"
                value={privateKeyInput}
                onChange={(e) => setPrivateKeyInput(e.target.value)}
                placeholder="0x..."
                className="w-full rounded-xl bg-black border border-stone-700 px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPrivateKeyInput(createFreshBurnerKey())}
                  className="px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 text-xs text-amber-300 font-bold hover:border-amber-400"
                >
                  Generate Random Key
                </button>
                <button
                  type="button"
                  onClick={handleConnectBurnerKey}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-red-600 to-amber-600 text-white text-xs font-black uppercase tracking-wider"
                >
                  Enter Barracks
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // LOGGED-IN COMMANDER INTERFACE — SIDEBAR LAYOUT WITH SLIDE-OUT ANIMATION
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#060508] text-stone-100 flex flex-col">
      {/* Top Status HUD */}
      <header className="sticky top-0 z-30 border-b border-red-950/80 bg-[#07050a]/95 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-2.5 lg:py-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          {/* Brand + Mobile Sidebar Toggle + Commander Division */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileSidebarOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-200 hover:border-amber-400"
              aria-label="Toggle Menu"
            >
              {mobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div
              onClick={() => navigate("roster")}
              className="cursor-pointer flex items-center gap-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-amber-600 flex items-center justify-center shadow-lg shadow-red-600/25">
                <Swords className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-veil text-lg font-black tracking-wider text-white leading-none">
                  VEILBORN
                </div>
                <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
                  Confidential Arena
                </div>
              </div>
            </div>

            <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-stone-800 text-xs">
              <button
                onClick={() => {
                  setUsernameDraft(backendUser?.username || playerHandle || "");
                  setUsernameModalOpen(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-400 font-bold text-stone-200 transition"
                title="Edit username"
              >
                {backendUser?.username || playerHandle || "Set Username"}
              </button>
              <span
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase ${divisionMeta.color}`}
              >
                {divisionMeta.title} · {playerXp} XP
              </span>
              <span className="text-stone-400 font-mono text-[11px]">
                {playerWins}W / {playerLosses}L
              </span>
            </div>
          </div>

          {/* Mobile wallet stays at the right of the brand, independent of the action row. */}
          <div className="lg:hidden shrink-0">
            {burnerSession ? <div className="flex items-center gap-1 rounded-xl bg-stone-900 border border-stone-700 px-2 py-2 text-xs"><span className="font-mono text-amber-300">{burnerSession.address.slice(0, 5)}…{burnerSession.address.slice(-3)}</span><button onClick={() => setBurnerSession(null)} aria-label="Disconnect wallet" className="text-stone-400 pl-1"><LogOut className="w-4 h-4" /></button></div> : <ConnectButton showBalance={false} chainStatus="icon" accountStatus="avatar" />}
          </div>
          {/* Right HUD: Confidential Shards, Shop Button, Unmask & RainbowKit */}
          <div className="w-full lg:w-auto flex items-center gap-1.5 sm:gap-2 overflow-x-auto lg:overflow-visible pb-0.5 lg:pb-0">
            {soundButton}
            {/* Confidential cSHARD Vault Pill */}
            <div className="shrink-0 flex items-center gap-2 rounded-xl bg-stone-950 border border-amber-500/35 px-2 sm:px-3 py-1.5">
              <Coins className="w-4 h-4 text-amber-400" />
              <div className="text-xs">
                <span className="text-stone-400 mr-1.5">cSHARD:</span>
                {vaultCurrent ? (
                  <span className="font-mono font-extrabold text-amber-300">
                    {formatShards(vaultProof!.amount)}
                  </span>
                ) : (
                  <span className="font-mono text-stone-400">Encrypted</span>
                )}
              </div>
              <button
                onClick={() => navigate("shop")}
                className="ml-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500/25 to-red-600/25 hover:from-amber-500/40 hover:to-red-600/40 border border-amber-400/50 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider transition flex items-center gap-1"
              >
                <ShoppingBag className="w-3 h-3" /> + Get Shards
              </button>
            </div>

            {/* Unmask Combatants & Vault Button */}
            <button
              onClick={handleUnlockVeilSight}
              data-sound="unmask"
              className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-xl border text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 transition ${
                veilSightUnlocked
                  ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300"
                  : "bg-gradient-to-r from-red-700 to-amber-600 border-amber-300/60 text-white shadow-lg"
              }`}
            >
              {veilSightUnlocked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Swords className="w-3.5 h-3.5" />
              )}
              {veilSightUnlocked ? "Refresh Unmask" : "Unmask All"}
            </button>

            {/* Chain View Inspector */}
            <button
              onClick={() => setChainViewOpen(true)}
              className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-bold text-stone-200 flex items-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden sm:inline">Chain View</span>
            </button>

            {/* RainbowKit Account Button OR Burner Disconnect */}
            <div className="hidden lg:block shrink-0">{burnerSession ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-stone-900 border border-stone-700 px-3 py-1.5 text-xs">
                <span className="font-mono text-amber-300">
                  {burnerSession.address.slice(0, 6)}…{burnerSession.address.slice(-4)} (
                  {ethBalance} ETH)
                </span>
                <button
                  onClick={() => setBurnerSession(null)}
                  title="Disconnect Burner"
                  className="text-stone-400 hover:text-red-400 pl-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <ConnectButton showBalance={false} chainStatus="icon" accountStatus="address" />
            )}</div>
          </div>
        </div>
      </header>

      {/* Main Body with Left Sidebar Navigation + Slide-Out Main Viewport */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto flex relative">
        {mobileSidebarOpen && (
          <div
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm lg:hidden"
          />
        )}

        {/* Left Sidebar Navigation */}
        <aside
          className={`fixed lg:sticky top-[61px] left-0 z-40 lg:z-20 h-[calc(100vh-61px)] w-72 shrink-0 bg-[#08060d]/95 border-r border-red-950/70 p-4 flex flex-col justify-between overflow-y-auto transition-transform duration-300 ease-out ${
            mobileSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="space-y-5">
            {/* Commander Division & XP Progress Card */}
            <div className="rounded-2xl bg-gradient-to-b from-stone-900/90 to-black border border-stone-800 p-4 space-y-3 shadow-inner">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-stone-400">
                    Commander Division
                  </div>
                  <div className="font-veil text-base font-black text-white">
                    {backendUser?.username ||
                      playerHandle ||
                      `${activeAccount.slice(0, 6)}…${activeAccount.slice(-4)}`}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${divisionMeta.color}`}
                >
                  {divisionMeta.title}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="text-amber-300 font-mono">{playerXp} XP</span>
                  <span className="text-[11px] text-stone-400 font-mono">
                    {divisionMeta.nextXp ? `Next Tier: ${divisionMeta.nextXp} XP` : "MAX DIVISION"}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-950 border border-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-600 via-amber-500 to-amber-300 rounded-full transition-all duration-500"
                    style={{ width: `${xpProgressPct}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                <div className="rounded-lg bg-black/60 border border-stone-800/80 py-1.5">
                  <div className="font-mono text-xs font-black text-emerald-400">{playerWins}</div>
                  <div className="text-[9px] uppercase text-stone-400">Wins</div>
                </div>
                <div className="rounded-lg bg-black/60 border border-stone-800/80 py-1.5">
                  <div className="font-mono text-xs font-black text-stone-300">{playerLosses}</div>
                  <div className="text-[9px] uppercase text-stone-400">Losses</div>
                </div>
                <div className="rounded-lg bg-black/60 border border-stone-800/80 py-1.5">
                  <div className="font-mono text-xs font-black text-amber-300">
                    {playerDefenses}
                  </div>
                  <div className="text-[9px] uppercase text-stone-400">Defenses</div>
                </div>
              </div>
            </div>

            {/* Sidebar Navigation Menu with Slide-Out Active Transition */}
            <nav className="space-y-1.5" aria-label="Veilborn Sidebar Navigation">
              <div className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-stone-500">
                Arena Command
              </div>
              {sidebarMenus.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    data-sound={item.key === "summon" ? "summon" : undefined}
                    onClick={() => {
                      navigate(item.key);
                      setMobileSidebarOpen(false);
                    }}
                    className={`group relative w-full text-left rounded-xl px-3.5 py-3 border transition-all duration-300 flex items-center justify-between gap-2 ${
                      active
                        ? "bg-gradient-to-r from-red-900/50 via-red-950/40 to-amber-950/30 border-amber-400/70 text-white translate-x-2 shadow-[0_0_24px_-6px_rgba(220,38,38,0.65)]"
                        : "bg-stone-950/70 border-stone-800/80 text-stone-300 hover:border-stone-600 hover:text-white hover:translate-x-1"
                    }`}
                  >
                    {active && (
                      <span className="animate-sidebar-pill absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-to-b from-amber-300 to-red-500" />
                    )}
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? "bg-gradient-to-br from-red-600 to-amber-600 text-white shadow"
                            : "bg-stone-900 text-stone-400 group-hover:text-amber-300"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold uppercase tracking-wider truncate">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-stone-400 truncate">{item.subtitle}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.badge && (
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${item.badgeTone}`}
                        >
                          {item.badge}
                        </span>
                      )}
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform duration-300 ${
                          active
                            ? "text-amber-300 translate-x-0.5"
                            : "text-stone-600 group-hover:translate-x-0.5"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer: Card Hierarchy Legend + Sync */}
          <div className="mt-6 pt-4 border-t border-stone-800/80 space-y-2.5 text-xs">
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-stone-400">
              Card Frame Hierarchy
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-black uppercase">
              <span className="px-2 py-1 rounded bg-[#2c1708] border border-[#cd7f32]/70 text-[#ffcca0]">
                1. Bronze · Common
              </span>
              <span className="px-2 py-1 rounded bg-slate-900 border border-slate-300/70 text-slate-100">
                2. Silver · Rare
              </span>
              <span className="px-2 py-1 rounded bg-amber-950 border border-amber-300/80 text-amber-200">
                3. Gold · Epic
              </span>
              <span className="px-2 py-1 rounded bg-cyan-950 border border-cyan-300/80 text-cyan-200">
                4. Diamond · Legend
              </span>
            </div>

            <button
              onClick={() => {
                refreshArenaWorld(activeAccount);
                if (activeAccount) refreshPlayerState(activeAccount);
              }}
              className="w-full py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync Sepolia State
            </button>
          </div>
        </aside>

        {/* Main Stage with Slide-Out Animation Triggered on Menu Selection (`key={activeTab}`) */}
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-7 overflow-x-hidden">
          <div key={activeTab} className="animate-slide-out-menu space-y-8">
            {/* ===============================================================
                MENU 1 (FIRST / DEFAULT): BARRACKS & SQUAD LOADOUT ("roster")
            =============================================================== */}
            {activeTab === "roster" && (
              <div className="space-y-6">
                {playerWins + playerLosses === 0 && <div className="rounded-2xl border border-amber-500/50 bg-gradient-to-r from-amber-950/40 to-black p-5 space-y-3"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-amber-400">Your first fight</p><h2 className="font-veil text-lg font-black text-white">FROM FAUCET TO VERIFIED CLASH</h2><p className="text-xs text-stone-400">Sepolia ETH is required for gas. Each step requires wallet confirmations; proving a result may take time.</p></div><div className="grid gap-2 sm:grid-cols-4 text-xs">{[["1", "Claim 500 cSHARD", !isZeroBalanceHandle], ["2", "Summon and verify", fighters.filter(f => !f.burned).length >= 3], ["3", "Choose 3 fighters", attackSquadIds.length === 3], ["4", "Fight & verify result", false]].map(([number,label,done]) => <div key={String(number)} className={`rounded-lg border p-2 ${done ? "border-emerald-700 text-emerald-300" : "border-stone-700 text-stone-300"}`}><strong>{done ? "✓" : number}</strong> {label}</div>)}</div><div className="flex flex-wrap gap-2">{isZeroBalanceHandle ? (faucetClaimed ? <button onClick={() => navigate("shop")} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black">Starter claimed · Go to Shard Sanctum</button> : <button onClick={handleClaimFaucet} disabled={faucetDisabled} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black disabled:opacity-50">{faucetChecking ? "Checking starter claim…" : "Claim starter cSHARD"}</button>) : fighters.filter(f => !f.burned).length < 3 ? <button onClick={goToSummon} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black">Go to summon</button> : attackSquadIds.length === 3 ? <button onClick={() => navigate("lobby")} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black">Choose an arena opponent</button> : <span className="text-xs text-amber-300">Choose three fighters in the fight squad panel below.</span>}</div>{safeSummonStatus === "unavailable" && <p className="text-xs text-amber-300">The upgraded arena is not yet connected; safe summons and fights are disabled on the old deployment.</p>}</div>}
                {/* Barracks Header Banner */}
                <div className="rounded-2xl border border-red-900/50 bg-gradient-to-r from-[#130910] via-[#0c0914] to-[#120d08] p-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-red-950/90 border border-red-500/40 text-red-300 text-[11px] font-extrabold uppercase tracking-widest">
                      <Shield className="w-3.5 h-3.5" /> Commander Barracks · Fight Squad HQ
                    </div>
                    <h1 className="font-veil text-2xl sm:text-3xl font-black text-white">
                      YOUR VEILBORN BARRACKS ({fighters.length} COMBATANTS)
                    </h1>
                    <p className="text-sm text-stone-300 max-w-2xl">
                      Combatants are framed by power hierarchy:{" "}
                      <strong className="text-[#e3a869]">Bronze (Common)</strong> &rarr;{" "}
                      <strong className="text-slate-200">Silver (Rare)</strong> &rarr;{" "}
                      <strong className="text-amber-300">Gold (Epic)</strong> &rarr;{" "}
                      <strong className="text-cyan-300">Diamond (Legendary)</strong>. Click any
                      warrior to open their expanded{" "}
                      <strong className="text-amber-300">Combat Lore &amp; Stat Dossier</strong>.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      onClick={handleUnlockVeilSight}
              data-sound="unmask"
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-700 to-amber-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg"
                    >
                      <Unlock className="w-4 h-4" /> Unmask Combatants &amp; Shards
                    </button>
                    <button
                      onClick={goToSummon}
                      className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-400/50 text-amber-300 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                    >
                      <Sparkles className="w-4 h-4" /> Go to Summon Altar
                    </button>
                  </div>
                </div>

                {pendingForge && <div role="status" className="rounded-xl border border-amber-500 bg-amber-950/70 p-4 flex flex-wrap items-center justify-between gap-3"><div><strong className="text-amber-200">Fusion not finished: #{pendingForge.idA} + #{pendingForge.idB}</strong><p className="text-xs text-stone-300">These fighters are reserved, not fused. Verify and confirm the second transaction, or cancel to unlock them.</p></div><button onClick={()=>navigate("forge")} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black">RESUME FUSION</button></div>}
                <SavedSquadManager store={savedSquads} fighters={fighters} />

                {/* Keep formation controls available without dominating the barracks. */}
                <details className="rounded-2xl border border-stone-800 bg-black/40 p-4"><summary className="cursor-pointer font-veil text-sm font-bold text-amber-200">Guard formation · {defenseDraftIds.length}/3 guard</summary>
                <div className="grid grid-cols-1 gap-4 mt-4">
                  <div className="rounded-2xl border border-amber-800/50 bg-[#0c0a08] p-5 flex flex-col justify-between gap-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                          Hidden 3-Warrior Guard Squad (Passive Defense)
                        </span>
                        <h3 className="font-veil text-lg font-black text-white mt-0.5">
                          Slots:{" "}
                          {defenseDraftIds.length > 0
                            ? defenseDraftIds.map((id) => `#${id}`).join(" · ")
                            : "Not Sealed Yet"}{" "}
                          {hasDefenseSquad && (
                            <span className="text-xs text-emerald-400 font-mono">
                              (SEALED ONCHAIN)
                            </span>
                          )}
                        </h3>
                        <p className="text-xs text-stone-400 mt-1">
                          Guard fighters cannot go on a quest. Retire your guard squad to make them available; this requires a Sepolia transaction.
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                      <button
                        disabled={defenseDraftIds.length !== 3}
                        onClick={handleSaveDefenseSquad}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black font-black text-xs uppercase tracking-wider shrink-0"
                      >
                        Seal Guard Squad
                      </button>
                      {hasDefenseSquad && onchainQuestAvailable && <button onClick={handleClearDefenseSquad} className="px-3.5 py-2 rounded-xl border border-stone-600 bg-stone-900 text-white text-xs font-bold">Retire guard squad</button>}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      {[0, 1, 2].map((slotIdx) => {
                        const fid = defenseDraftIds[slotIdx];
                        const fItem = fighters.find((x) => x.id === fid);
                        return (
                          <div
                            key={slotIdx}
                            onClick={() => fItem && setInspectedFighter(fItem)}
                            className={`rounded-xl border p-2.5 flex items-center gap-2.5 ${
                              fItem
                                ? "bg-black/70 border-amber-500/40 cursor-pointer hover:border-amber-300"
                                : "bg-black/30 border-stone-800 border-dashed"
                            }`}
                          >
                            {fItem?.decrypted ? (
                              <>
                                <img
                                  src={fItem.decrypted.image}
                                  alt={fItem.decrypted.name}
                                  className="w-10 h-10 rounded-lg object-cover object-top shrink-0 border border-amber-500/40"
                                />
                                <div className="min-w-0">
                                  <div className="text-[10px] font-mono text-amber-400 font-bold">
                                    GUARD #{slotIdx + 1} · #{fItem.id}
                                  </div>
                                  <div className="text-xs font-bold text-white truncate">
                                    {fItem.decrypted.name}
                                  </div>
                                  <div className="text-[10px] text-amber-300 font-mono">
                                    {fItem.decrypted.rarity}
                                  </div>
                                </div>
                              </>
                            ) : fItem ? (
                              <div className="text-xs text-stone-300 font-mono">
                                Guard #{slotIdx + 1}: #{fItem.id} (Shrouded)
                              </div>
                            ) : (
                              <div className="text-xs text-stone-500 font-mono">
                                Guard #{slotIdx + 1}: Empty
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div></details>

                {/* Combatants Grid or Empty-Barracks Onboarding CTA */}
                {fighters.length === 0 ? (
                  <div className="rounded-2xl border border-stone-800 bg-stone-950/90 p-10 text-center space-y-5">
                    <div className="w-14 h-14 rounded-2xl bg-red-950/60 border border-red-500/40 flex items-center justify-center mx-auto">
                      <Swords className="w-7 h-7 text-red-400" />
                    </div>
                    <div className="space-y-1.5 max-w-lg mx-auto">
                      <h3 className="font-veil text-2xl font-black text-white">
                        Your Barracks Await Their First Combatants
                      </h3>
                      <p className="text-sm text-stone-400">
                        Acquire confidential <code className="text-amber-300">cSHARD</code> in the{" "}
                        <strong className="text-amber-300">Shard Sanctum</strong> (or claim 500
                        starter shards), then visit the{" "}
                        <strong className="text-white">Summon Altar</strong> to pull 3 encrypted
                        warriors.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        onClick={() => navigate("shop")}
                        className="px-5 py-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-400/50 text-amber-300 text-xs font-black uppercase tracking-wider flex items-center gap-2"
                      >
                        <ShoppingBag className="w-4 h-4" /> 1. Visit Shard Sanctum (ETH -&gt; cSHARD)
                      </button>
                      <button
                        onClick={goToSummon}
                        className="px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg"
                      >
                        <Sparkles className="w-4 h-4" /> 2. Proceed to Summon Altar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="font-veil text-lg font-black text-white">
                        ALL SUMMONED COMBATANTS (BRONZE · SILVER · GOLD · DIAMOND HIERARCHY)
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-stone-400">
                          Sort by:
                        </span>
                        {(
                          [
                            ["rarity", "Rarity"],
                            ["power", "Ability Power"],
                            ["attack", "Attack"],
                            ["defense", "Defense"],
                            ["speed", "Speed"],
                            ["name", "Name"],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setBarracksSort(key)}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold uppercase transition ${
                              barracksSort === key
                                ? "bg-red-600 border-amber-300 text-white"
                                : "bg-stone-900 border-stone-700 text-stone-400 hover:text-white"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                      {[...fighters]
                        .sort((a, b) => {
                          const da = a.decrypted;
                          const db = b.decrypted;
                          const rarityRank = (r: string) =>
                            r === "Legendary" ? 4 : r === "Epic" ? 3 : r === "Rare" ? 2 : r === "Common" ? 1 : 0;
                          switch (barracksSort) {
                            case "rarity":
                              return (
                                rarityRank(db?.rarity ?? "Dud") - rarityRank(da?.rarity ?? "Dud") ||
                                (db ? db.attack + db.defense + db.speed : 0) -
                                  (da ? da.attack + da.defense + da.speed : 0)
                              );
                            case "power":
                              return (
                                (db ? db.attack + db.defense + db.speed : 0) -
                                (da ? da.attack + da.defense + da.speed : 0)
                              );
                            case "attack":
                              return (db?.attack ?? 0) - (da?.attack ?? 0);
                            case "defense":
                              return (db?.defense ?? 0) - (da?.defense ?? 0);
                            case "speed":
                              return (db?.speed ?? 0) - (da?.speed ?? 0);
                            case "name":
                              return (da?.name ?? "").localeCompare(db?.name ?? "");
                            default:
                              return 0;
                          }
                        })
                        .map((f) => {
                        const dIdx = defenseDraftIds.indexOf(f.id);
                        return (
                          <div key={f.id} className="space-y-2">
                            <FighterCard
                              fighter={f}
                              compact
                              badgeText={
                                forgePendingIds.includes(f.id) ? "IN FORGE" : questLockedIds.includes(f.id) ? "ON A QUEST" : dIdx !== -1 ? `GUARD #${dIdx + 1}` : undefined
                              }
                              badgeColor="bg-amber-400 text-black"
                              selected={dIdx !== -1}
                              onClick={() => setInspectedFighter(f)}
                              onInspectClick={() => setInspectedFighter(f)}
                              onDecryptClick={handleUnlockVeilSight}
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                onClick={() =>
                                  toggleSquadSelection(f.id, defenseDraftIds, setDefenseDraftIds)
                                }
                                className={`py-1.5 rounded-lg text-[10px] font-extrabold uppercase border transition ${
                                  dIdx !== -1
                                    ? "bg-amber-500/25 border-amber-400 text-amber-200"
                                    : "bg-stone-900 border-stone-800 text-stone-400 hover:text-white"
                                }`}
                              >
                                {dIdx !== -1 ? `Guard #${dIdx + 1}` : "+ Guard"}
                              </button>
                              <button
                                onClick={() => setInspectedFighter(f)}
                                className="py-1.5 rounded-lg text-[10px] font-extrabold uppercase border border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-900/50 transition"
                              >
                                Ability
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ===============================================================
                MENU 2: SUMMON ALTAR ("summon") — PORTAL VISUAL FX + BALANCE GUARD
            =============================================================== */}
            {activeTab === "summon" && (
              <div className="space-y-5">
                <div className="summon-stage relative overflow-hidden rounded-3xl border border-amber-600/50 min-h-[620px] p-5 sm:p-8 flex flex-col items-center justify-center text-center shadow-2xl">
                  <div className="relative z-10 w-full max-w-4xl space-y-6">
                    <div><p className="text-xs font-black tracking-[.28em] text-amber-300 uppercase">The veil summoning altar</p><h1 className="font-veil text-3xl sm:text-5xl font-black text-white mt-2">SUMMON YOUR COMBATANTS</h1><p className="mt-2 text-sm text-stone-200">Three encrypted fighters · 100 cSHARD · payment verified on-chain</p></div>
                    {safeSummonStatus !== "available" ? <div className="rounded-xl border border-amber-600/60 bg-black/80 p-4 text-sm text-amber-200">{safeSummonStatus === "checking" ? "Checking safe summon support…" : "Safe summon status is unavailable."} <button onClick={() => { setSafeSummonStatus("checking"); void loadSafeSummon().catch(() => {}); }} className="underline">Retry</button></div> : pendingSummon ? <div className="mx-auto max-w-lg rounded-2xl border border-amber-500 bg-black/85 p-5 space-y-4"><h2 className="font-veil text-xl font-black text-amber-200">VERIFY YOUR SUMMON</h2><p className="text-xs text-stone-300">Your request is pending. Verify the payment proof to mint your fighters, or cancel to return its escrow. You can resume after leaving.</p><div className="flex flex-wrap justify-center gap-3"><button disabled={!!busyMessage} onClick={handleSettleSummon} data-sound="summon" className="veil-btn-glow rounded-xl bg-amber-500 px-6 py-3 font-black text-black disabled:opacity-50">VERIFY &amp; SUMMON</button><button disabled={!!busyMessage} onClick={handleCancelSummon} className="rounded-xl border border-stone-500 px-5 py-3 text-xs font-bold text-white disabled:opacity-50">CANCEL &amp; REFUND</button></div></div> : lastPulledIds.length === 3 ? <div className="space-y-4"><p className="text-amber-200 font-bold">Your fighters have been minted. Reveal each one to complete the presentation.</p><div className="mx-auto grid grid-cols-3 gap-2 sm:gap-4 max-w-3xl">{lastPulledIds.map(id=>{const f=fighters.find(item=>item.id===id);const revealed=revealedSummonIds.includes(id);if(!f)return <div key={id} className="rounded-xl border border-stone-700 bg-black/70 p-4 text-xs text-stone-300">Fighter #{id} is not loaded. <button type="button" className="underline text-amber-300" onClick={()=>void refreshPlayerState(activeAccount)}>Refresh Barracks</button></div>;const shown=revealed?f:{...f,decrypted:undefined};return <button type="button" key={id} disabled={!!busyMessage||revealed} onClick={()=>void handleRevealSummoned(f)} data-sound="unmask" aria-label={revealed?`Fighter ${id} revealed`:`Reveal fighter ${id}`} className={`min-w-0 text-left rounded-2xl ${revealed?'summon-card-reveal':''} focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300`}><span className="pointer-events-none block"><FighterCard fighter={shown} compact selectionMode badgeText={revealed?'REVEALED':'TAP TO REVEAL'}/></span></button>})}</div><button disabled={!!busyMessage} onClick={()=>{try{localStorage.removeItem(summonDisplayKey)}catch{}setLastPulledIds([]);setRevealedSummonIds([]);showToast("success","Your fighters are already in your Barracks.");}} className="rounded-xl border border-amber-200 bg-gradient-to-r from-red-600 to-amber-500 px-8 py-3 font-veil font-black text-white disabled:opacity-40">ADD TO BARRACKS</button><p className="text-[11px] text-stone-300">You may continue even if a reveal fails. Fighters are already in your Barracks and can be unmasked again there; no extra transaction is required.</p></div> : <><button onClick={handleOpenPack} data-sound="summon" disabled={!hasEnoughShardsToSummon||!!busyMessage} className="veil-btn-glow mx-auto flex h-44 w-44 sm:h-52 sm:w-52 flex-col items-center justify-center gap-2 rounded-full border-2 border-amber-200 bg-gradient-to-br from-red-700 via-red-600 to-amber-500 font-veil font-black text-white shadow-[0_0_70px_rgba(239,68,68,.65)] disabled:opacity-50"><Sparkles className="h-9 w-9"/><span className="text-xl">SUMMON</span><span className="text-xs">100 cSHARD</span></button>{!hasEnoughShardsToSummon && <div className="mx-auto max-w-md rounded-xl border border-red-700 bg-black/85 p-3 text-xs text-stone-200"><p>{isZeroBalanceHandle ? "Fund your cSHARD vault before summoning." : !vaultCurrent ? "Unmask your current vault balance before summoning." : `You have ${formatShards(vaultProof!.amount)} / 100 cSHARD.`}</p><div className="mt-3 flex flex-wrap justify-center gap-2">{!isZeroBalanceHandle&&!vaultCurrent&&<button onClick={handleUnmaskSummonVault} data-sound="unmask" className="rounded-lg bg-amber-500 px-3 py-2 font-bold text-black">Unmask vault</button>}<button onClick={()=>navigate("shop")} className="rounded-lg border border-amber-600 px-3 py-2 text-amber-200">Shard Sanctum</button><button onClick={handleClaimFaucet} disabled={faucetDisabled} className="rounded-lg border border-stone-600 px-3 py-2 text-white disabled:opacity-40">{faucetLabel}</button></div></div>}</>}
                  </div>
                </div>
              </div>
            )}

            {/* ===============================================================
                MENU 3: VEIL FIGHT LOBBY ("lobby") — 3V3 VS SHOWDOWN + PICKER
            =============================================================== */}
            {activeTab === "lobby" && (
              <div className="space-y-8">
                <FightExplorer arena={arenaAddr} account={activeAccount} wallet={activeWalletClient} sdk={zamaSdk} enabled={safeSummonStatus === "available"} refresh={() => Promise.all([refreshPlayerState(activeAccount),refreshArenaWorld(activeAccount)])} />
                <div className="rounded-xl border border-cyan-700/50 bg-cyan-950/20 p-4 text-sm text-stone-200">
                  <div className="font-bold text-cyan-200">Telegram challenge alerts</div>
                  <p className="text-xs text-stone-400 mt-1">Opt in to receive a private message when your lobby is challenged and when its result is verified. Your opponent is not named.</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    <button disabled={telegramBusy} onClick={() => handleTelegram("link")} className="rounded-lg border border-cyan-500 px-3 py-2 text-xs font-bold disabled:opacity-50">Connect Telegram</button>
                    <button disabled={telegramBusy} onClick={() => handleTelegram("status")} className="rounded-lg border border-stone-600 px-3 py-2 text-xs disabled:opacity-50">Check status</button>
                    <button disabled={telegramBusy} onClick={() => handleTelegram("unlink")} className="rounded-lg border border-stone-600 px-3 py-2 text-xs disabled:opacity-50">Disconnect</button>
                  </div>
                  {telegramUrl && <a href={telegramUrl} target="_blank" rel="noreferrer" className="block mt-2 text-xs text-cyan-300 underline">Open private Telegram linking link (expires in 10 minutes)</a>}
                  {telegramStatus && <p role="status" className="mt-2 text-xs text-stone-300">{telegramStatus}</p>}
                </div>
                {/* Lobby Hero Banner */}
                <div className="relative rounded-2xl border-2 border-red-800/60 bg-gradient-to-r from-[#14080d] via-[#1b0b12] to-[#120b07] p-6 sm:p-8 overflow-hidden shadow-2xl">
                  <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="space-y-2 max-w-2xl">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-950 border border-red-500/50 text-red-300 text-xs font-extrabold uppercase tracking-widest">
                        <Flame className="w-3.5 h-3.5 text-amber-400" /> 100 cSHARD Stake + 3v3 VS
                        Showdown
                      </div>
                      <h1 className="font-veil text-3xl sm:text-4xl font-black text-white tracking-wide">
                        VEIL FIGHT LOBBY
                      </h1>
                      <p className="text-sm text-stone-300 leading-relaxed">
                        Choose any challenger below to open the{" "}
                        <strong className="text-amber-300">3v3 VS Showdown Stage</strong> — where
                        you can pick or swap your 3 combatants on the spot, inspect both squads
                        side-by-side across an electrified <strong>VS</strong> crest while the
                        challenger&apos;s details stay{" "}
                        <strong className="text-red-300">hidden in the interface</strong> behind{" "}
                        <strong className="text-red-300">Skull, Scorpion &amp; Reaver War Sigils</strong>{" "}
                        — no names, no stats, no images. Only the verdict is revealed. Clash for
                        the <strong className="text-emerald-400">200 cSHARD Pot</strong>!
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col gap-3 min-w-[280px]">
                      {myActiveLobbyId > 0 ? (
                        <div className="rounded-xl bg-amber-950/40 border border-amber-400/60 p-4 space-y-2.5">
                          <div className="text-xs font-extrabold uppercase text-amber-300 flex items-center justify-between">
                            <span>Your Lobby #{myActiveLobbyId} is LIVE</span>
                            <span className="px-2 py-0.5 rounded bg-amber-400/20 text-[10px]">
                              100 cSHARD Staked
                            </span>
                          </div>
                          <p className="text-xs text-stone-300">
                            Waiting for a challenger... Or withdraw anytime for a full 100 cSHARD
                            refund.
                          </p>
                          <button
                            onClick={() => handleCancelFightLobby(myActiveLobbyId)}
                            className="w-full py-2 rounded-lg bg-red-900/70 hover:bg-red-800 border border-red-500/50 text-xs font-bold uppercase text-white transition"
                          >
                            Cancel Lobby &amp; Refund 100 cSHARD
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {setShowdownSquadIds([...attackSquadIds]); setShowdownError(""); setShowdownSubmitted(false); setPendingShowdownTarget({ mode: "host-lobby" }); setRealmEntrance("challenge");}} data-sound="challenge"
                          className="veil-btn-glow py-4 px-6 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-600 hover:brightness-110 border border-amber-300/80 font-veil text-base font-black uppercase tracking-wider text-white flex items-center justify-center gap-2.5"
                        >
                          <Swords className="w-5 h-5" />
                          Choose 3 Fighters &amp; Host Lobby
                        </button>
                      )}

                      <div className="rounded-xl bg-black/60 border border-stone-800 px-3.5 py-2 text-xs flex items-center justify-between text-stone-300">
                        <span>Current Strike Squad:</span>
                        {attackSquadIds.length === 3 ? (
                          <span className="font-mono font-bold text-emerald-400">
                            #{attackSquadIds[0]}, #{attackSquadIds[1]}, #{attackSquadIds[2]}
                          </span>
                        ) : (
                          <span className="text-amber-400 font-bold">
                            Editable in VS Showdown ({attackSquadIds.length}/3)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                

                <button onClick={() => navigate("tournaments")} className="rounded-xl border border-amber-600 bg-black/70 px-4 py-3 text-xs font-black text-amber-200">Explore tournaments &amp; prizes →</button>

                {/* Open Veil Fight Lobbies Grid */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-veil text-xl font-black text-white">
                        OPEN CHALLENGERS IN THE VEIL LOBBY ({openLobbies.length})
                      </h2>
                      <p className="text-xs text-stone-400">
                        Click <strong className="text-amber-300">Prepare 3v3 VS Clash</strong> on
                        any challenger to edit your 3 fighters and view both squads side-by-side
                        before fighting. Opponent details are hidden here; blockchain metadata may remain public.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                    {openLobbies.map((lobby) => {
                      const isMe = lobby.host.toLowerCase() === activeAccount.toLowerCase();

                      return (
                        <div
                          key={lobby.lobbyId}
                          className="rounded-2xl border-2 border-red-900/50 hover:border-amber-500/70 bg-gradient-to-b from-stone-900 via-[#0b0810] to-black overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-1 shadow-xl"
                        >
                          {/* Sealed War Sigil Banner — ICON ONLY. No name, no attributes, no image. */}
                          <div className="relative h-44 w-full overflow-hidden bg-gradient-to-b from-red-950/40 via-[#0d070e] to-black">
                            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(239,68,68,0.25),transparent_70%)]" />

                            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/85 border border-amber-400/60 text-amber-300 font-mono text-xs font-black">
                              100 cSHARD STAKE
                            </div>

                            <div className="absolute top-3 left-3 rounded-lg bg-black/85 px-2 py-1 font-mono text-xs text-stone-300">LOBBY #{lobby.lobbyId}</div>
                            {/* Center war sigil trio — the ONLY identity shown */}
                            <div className="absolute inset-0 flex items-center justify-center gap-3 pt-4">
                              {(
                                [
                                  ["skull", "border-red-500/60"],
                                  ["scorpion", "border-amber-500/60"],
                                  ["reaver", "border-purple-500/60"],
                                ] as const
                              ).map(([sigil, border], i) => (
                                <div
                                  key={sigil}
                                  className={`w-14 h-14 rounded-full bg-black/85 border-2 ${border} flex items-center justify-center shadow-[0_0_22px_rgba(220,38,38,0.5)] animate-sigil-float`}
                                  style={{ animationDelay: `${i * 0.35}s` }}
                                >
                                  <WarSigilArt variant={sigil} className="w-8 h-8" />
                                </div>
                              ))}
                            </div>

                            <div className="absolute bottom-2.5 inset-x-0 text-center">
                              <span className="text-[10px] font-mono uppercase tracking-widest text-stone-500">
                                Challenger hidden
                              </span>
                            </div>
                          </div>

                          {/* 3 Encrypted Opponent War Sigils (Skull, Scorpion, Reaver — SIGILS ONLY) */}
                          <div className="p-4 space-y-3">
                            <div className="text-xs text-amber-300 text-center font-bold">200 cSHARD POT</div>

                            {isMe ? (
                              <button
                                onClick={() => handleCancelFightLobby(lobby.lobbyId)}
                                className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-red-900/70 text-stone-200 text-xs font-extrabold uppercase tracking-wider transition"
                              >
                                Withdraw My Lobby
                              </button>
                            ) : (
                              <button
                                data-sound="challenge"
                                onClick={() => openChallenge(lobby)}
                                className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-veil text-xs sm:text-sm font-black uppercase tracking-widest shadow-lg shadow-red-600/25 transition flex items-center justify-center gap-2"
                              >
                                <Swords className="w-4 h-4" />
                                PREPARE 3V3 VS CLASH
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ===============================================================
                MENU 4: STRICT TWIN FORGE ("forge") — SAME NAME + SAME RARITY
            =============================================================== */}
            {activeTab === "tournaments" && activeAccount && (
              <div className="space-y-6">
                <PrizeTournamentsV3 arena={arenaAddr} address={chainContracts?.veilPrizeTournamentV3Address} shard={shardAddr} account={activeAccount} wallet={activeWalletClient} sdk={zamaSdk} fighters={fighters} squad={attackSquadIds} squads={savedSquads} unavailable={[...forgePendingIds, ...questLockedIds]} onBarracks={() => navigate("roster")} onChallengeLobby={(id, requiredSquad) => {
                  const lobby = openLobbies.find(item => item.lobbyId === id);
                  if (!lobby || lobby.isChampionBot || lobby.host.toLowerCase() === activeAccount.toLowerCase()) { showToast("error", "That opponent lobby is not open. Ask your opponent for the current lobby ID."); return; }
                  openChallenge(lobby, requiredSquad);
                }} />

              </div>
            )}

            {activeTab === "forge" && (
              <div className="space-y-8">
                <div className="rounded-2xl border border-red-900/50 bg-gradient-to-r from-[#14080e] via-[#0d0914] to-black p-6 sm:p-8 space-y-3">
                  <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-400">
                    Strict Onchain Homomorphic Rule · 75 cSHARD Fee
                  </span>
                  <h1 className="font-veil text-2xl sm:text-3xl font-black text-white">
                    THE TWIN FORGE — COMBINE YOUR TWINS
                  </h1>
                  <p className="text-sm text-stone-300 max-w-3xl leading-relaxed">
                    You can <strong>ONLY</strong> fuse two combatants that share both the{" "}
                    <strong className="text-amber-300">EXACT SAME WARRIOR NAME</strong> and the{" "}
                    <strong className="text-amber-300">EXACT SAME RARITY TIER</strong> (e.g., two{" "}
                    <em>Common Ronin-9 fighters</em> fuse into a stronger <em>Common Ronin-9</em>
                    ). The first fighter is the base; the second is the donor. Rarity never changes.
                  </p>
                </div>

                {safeForgeStatus !== "available" && <div role="status" className="rounded-xl border border-amber-600/60 bg-amber-950/30 p-4 text-sm text-amber-200">
                  {safeForgeStatus === "checking" ? "Checking safe forge support…" : "Safe forge is unavailable on the current arena, or its status could not be read. The older unsafe forge is disabled until the upgraded arena is deployed."}
                  {safeForgeStatus === "unavailable" && <button onClick={() => { setSafeForgeStatus("checking"); void loadSafeForge().catch(() => {}); }} className="ml-3 underline font-bold">Retry status</button>}
                </div>}
                {safeForgeStatus === "available" && !pendingForge && <button onClick={() => void loadSafeForge().catch(() => showToast("error", "Unable to refresh forge status."))} className="text-xs text-amber-300 underline">Refresh pending forge status</button>}
                {safeForgeStatus === "available" && pendingForge && <div role="status" className="rounded-xl border border-amber-500 bg-amber-950/30 p-4 space-y-3">
                  <div className="font-bold text-amber-200">STEP 2 OF 2 · Finish fusion of #{pendingForge.idA} + #{pendingForge.idB}</div>
                  <p className="text-xs text-stone-300">Not fused yet: both fighters are reserved. Verify the proof and confirm the second wallet transaction to burn them and mint the fused card. If verification is not ready, retry here, or cancel for a refund.</p>
                  <div className="flex flex-wrap gap-2"><button disabled={!!busyMessage} onClick={()=>void handleSettleForge()} className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-black">Verify &amp; settle</button><button disabled={!!busyMessage} onClick={handleCancelForge} className="rounded-lg border border-stone-500 px-4 py-2 text-xs font-bold">Cancel &amp; refund</button></div>
                </div>}

                {/* Auto-Detected Twin Pairs Ready to Fuse */}
                <div className="space-y-3">
                  <h2 className="font-veil text-base font-black text-amber-300 uppercase tracking-wider">
                    Auto-Detected Twin Pairs in Your Barracks ({twinForgeGroups.length})
                  </h2>
                  {twinForgeGroups.length === 0 ? (
                    <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-5 text-xs text-stone-400 flex flex-wrap items-center justify-between gap-4">
                      <span>
                        {veilSightUnlocked
                          ? "No available matching twins found. Fighters in a lobby, quest, guard squad or pending forge cannot be forged."
                          : "Click 'Unmask All' in the top bar first so the Twin Forge can detect matching warrior names and rarities."}
                      </span>
                      <button
                        onClick={goToSummon}
                        className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold uppercase"
                      >
                        Summon More Combatants
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {twinForgeGroups.map((group) => {
                        const first = group[0].decrypted!;
                        return (
                          <button
                            key={`${first.archetypeId}-${first.rarity}`}
                            onClick={() => {
                              setForgeSlotA(group[0].id);
                              setForgeSlotB(group[1].id);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 border border-amber-400/60 text-left transition flex items-center gap-3"
                          >
                            <img
                              src={first.image}
                              alt={first.name}
                              className="w-10 h-10 rounded-lg object-cover object-top"
                            />
                            <div>
                              <div className="text-xs font-black text-white">
                                {first.rarity} {first.name} ({group.length}x Twins)
                              </div>
                              <div className="text-[11px] text-amber-300 font-bold">
                                Click to Load #{group[0].id} + #{group[1].id} into Anvil
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Forge Anvil Slots */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
                  <div className="rounded-2xl border border-stone-800 bg-stone-950 p-4">
                    <div className="text-xs font-bold uppercase text-stone-400 mb-3">
                      Base · Slot #1 {cardSlotA ? `(#${cardSlotA.id})` : ""}
                    </div>
                    {cardSlotA ? (
                      <FighterCard
                        fighter={cardSlotA}
                        compact
                        onClick={() => setForgeSlotA(null)}
                        badgeText="SLOT A"
                      />
                    ) : (
                      <div className="h-64 rounded-xl border border-dashed border-stone-800 flex items-center justify-center text-xs text-stone-500">
                        Select 1st Combatant Below
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center text-center space-y-4 p-4">
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-red-600 to-amber-600 flex items-center justify-center shadow-xl animate-vs-pulse">
                      <Hammer className="w-9 h-9 text-white" />
                    </div>
                    <div className="font-veil text-lg font-black text-white">
                      SAME-RARITY TWIN FUSION
                    </div>
                    <p className="text-xs text-stone-400 max-w-xs">
                      Burns both twins and mints one fighter of the same rarity. Each stat is the base stat plus 25% of the donor stat, rounded down. The card badge counts original fighters combined. Each stat is capped at 4,095; at most 255 original fighters can contribute.
                    </p>
                    <p className="text-xs text-amber-300 max-w-xs">Two wallet confirmations: first reserve the twins, then verify and complete the fusion. Only the second successful transaction burns them. You can cancel a pending request for a refund.</p>
                    <button
                      disabled={
                        safeForgeStatus !== "available" || !!pendingForge ||
                        !cardSlotA ||
                        !cardSlotB ||
                        !cardSlotA.decrypted ||
                        !cardSlotB.decrypted ||
                        [cardSlotA.id, cardSlotB.id].some(id => questLockedIds.includes(id) || forgeLobbyLockedIds.includes(id) || forgeDefenseIds.includes(id) || forgePendingIds.includes(id)) ||
                        cardSlotA.decrypted.archetypeId !== cardSlotB.decrypted.archetypeId ||
                        cardSlotA.decrypted.rarity !== cardSlotB.decrypted.rarity ||
                        (cardSlotA.decrypted.forgeGen || 1) + (cardSlotB.decrypted.forgeGen || 1) > 255
                      }
                      onClick={handleForgeTwins}
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 disabled:opacity-35 font-veil text-sm font-black uppercase tracking-wider text-white shadow-lg"
                    >
                      Fuse twins · 75 cSHARD
                    </button>
                  </div>

                  <div className="rounded-2xl border border-stone-800 bg-stone-950 p-4">
                    <div className="text-xs font-bold uppercase text-stone-400 mb-3">
                      Donor · Slot #2 {cardSlotB ? `(#${cardSlotB.id})` : ""}
                    </div>
                    {cardSlotB ? (
                      <FighterCard
                        fighter={cardSlotB}
                        compact
                        onClick={() => setForgeSlotB(null)}
                        badgeText="SLOT B"
                      />
                    ) : (
                      <div className="h-64 rounded-xl border border-dashed border-stone-800 flex items-center justify-center text-xs text-stone-500">
                        Select Matching Twin Below
                      </div>
                    )}
                  </div>
                </div>

                {/* Selectable Roster for Forge */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {fighters.filter(f => !f.burned && f.id !== forgeSlotA && f.id !== forgeSlotB && !forgePendingIds.includes(f.id) && (!cardSlotA || isTwinCompatibleWithSlotA(f))).map((f) => {
                    const compatible = isTwinCompatibleWithSlotA(f);
                    const isSelected = f.id === forgeSlotA || f.id === forgeSlotB;
                    return (
                      <FighterCard
                        key={f.id}
                        fighter={f}
                        compact
                        selected={isSelected}
                        disabled={!compatible || f.burned || questLockedIds.includes(f.id) || forgeLobbyLockedIds.includes(f.id) || forgeDefenseIds.includes(f.id) || forgePendingIds.includes(f.id)}
                        badgeText={forgePendingIds.includes(f.id) ? "IN FORGE" : questLockedIds.includes(f.id) ? "ON A QUEST" : forgeLobbyLockedIds.includes(f.id) ? "IN LOBBY" : forgeDefenseIds.includes(f.id) ? "ON GUARD" : undefined}
                        onDecryptClick={handleUnlockVeilSight}
                        onInspectClick={() => setInspectedFighter(f)}
                        onClick={() => {
                          if (f.id === forgeSlotA) setForgeSlotA(null);
                          else if (f.id === forgeSlotB) setForgeSlotB(null);
                          else if (!forgeSlotA) setForgeSlotA(f.id);
                          else if (!forgeSlotB && compatible) setForgeSlotB(f.id);
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Keep the quest controller mounted across navigation so timers and locks persist. */}
            <div style={{ display: activeTab === "ambush" ? undefined : "none" }}>
              {onchainQuestAvailable ? <OnchainQuests key={activeAccount.toLowerCase()} account={activeAccount} arena={arenaAddr} wallet={activeWalletClient} sdk={zamaSdk} fighters={fighters} squads={savedSquads}
                reservedIds={[...forgePendingIds, ...openLobbies.filter(l => l.host.toLowerCase() === activeAccount.toLowerCase()).flatMap(l => l.fighterIds), ...commanders.filter(c => c.address.toLowerCase() === activeAccount.toLowerCase() && c.hasDefenseSquad).flatMap(c => c.defenseCardIds)]}
                onLockedChange={setQuestLockedIds} onRefresh={() => { setDecryptedShardRaw(null); void refreshPlayerState(activeAccount); void refreshArenaWorld(activeAccount); }} /> :
              <div className="rounded-xl border border-amber-700 bg-black/70 p-5 text-sm text-amber-200">On-chain Shadow Quests are unavailable on this arena or cannot be checked right now. No unverified browser-only quest will be started. Check your network and refresh.</div> }
            </div>

            {/* ===============================================================
                MENU 6: SHARD SANCTUM SHOP ("shop") — ETH -> cSHARD REVENUE ENGINE
            =============================================================== */}
            {activeTab === "shop" && (
              <div className="space-y-8">
                <div className="rounded-2xl border-2 border-amber-500/50 bg-gradient-to-r from-[#170d06] via-[#120912] to-[#0a080f] p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-2xl">
                  <div className="space-y-2 max-w-2xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/90 border border-amber-400/50 text-amber-300 text-xs font-extrabold uppercase tracking-widest">
                      <ShoppingBag className="w-3.5 h-3.5" /> Shard Sanctum · Onchain Revenue Engine
                    </div>
                    <h1 className="font-veil text-3xl sm:text-4xl font-black text-white">
                      SWAP SEPOLIA ETH FOR CONFIDENTIAL cSHARD
                    </h1>
                    <p className="text-sm text-stone-300 leading-relaxed">
                      Acquire confidential <code className="text-amber-300">ERC-7984 cSHARD</code>{" "}
                      directly from <code className="text-stone-200">VeilShard.buyShards</code>.
                      Every swap mints encrypted shards into your vault, automatically approves{" "}
                      <code className="text-stone-200">VeilbornArena</code>, and accrues real
                      Sepolia ETH protocol revenue.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 w-full lg:w-auto shrink-0">
                    <div className="rounded-xl bg-black/75 border border-amber-500/40 p-4">
                      <div className="text-[10px] font-mono uppercase text-stone-400">
                        Your Decrypted Vault
                      </div>
                      <div className="font-veil text-xl font-black text-amber-300 mt-1">
                        {vaultCurrent
                          ? `${formatShards(vaultProof!.amount)} cSHARD`
                          : "Sealed"}
                      </div>
                      <div className="text-[11px] font-mono text-stone-400 mt-0.5">
                        Wallet: {ethBalance} ETH
                      </div>
                    </div>

                    <div className="rounded-xl bg-black/75 border border-emerald-500/40 p-4">
                      <div className="text-[10px] font-mono uppercase text-stone-400">
                        Protocol ETH Revenue
                      </div>
                      <div className="font-veil text-xl font-black text-emerald-400 mt-1">
                        {protocolEthRevenue} ETH
                      </div>
                      <div className="text-[11px] font-mono text-stone-400 mt-0.5">
                        Rate: 1 ETH = 1,000,000 cSHARD
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4 Tiered Shard Bundles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {SHOP_BUNDLES.map((bundle) => (
                    <div
                      key={bundle.id}
                      className={`relative rounded-2xl border-2 p-5 flex flex-col justify-between transition-all hover:-translate-y-1 ${
                        bundle.popular
                          ? "border-amber-400 bg-gradient-to-b from-amber-950/35 via-[#0e0a12] to-black shadow-[0_0_30px_-6px_rgba(251,191,36,0.45)]"
                          : "border-stone-800 hover:border-amber-500/60 bg-stone-950/90"
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                            {bundle.bonusTag}
                          </span>
                          <Coins className="w-5 h-5 text-amber-400" />
                        </div>

                        <div>
                          <h3 className="font-veil text-lg font-black text-white">{bundle.name}</h3>
                          <div className="font-veil text-3xl font-black text-amber-300 mt-1">
                            {bundle.shards}{" "}
                            <span className="text-sm font-bold text-stone-300">cSHARD</span>
                          </div>
                        </div>

                        <p className="text-xs text-stone-400 leading-relaxed">{bundle.desc}</p>
                      </div>

                      <div className="pt-5 mt-5 border-t border-stone-800/80 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-stone-400">Price:</span>
                          <span className="font-mono font-extrabold text-white">
                            {bundle.ethCost} Sepolia ETH
                          </span>
                        </div>
                        <button
                          onClick={() => handleBuyShards(bundle.ethCost)}
                          className="w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-veil text-xs font-black uppercase tracking-wider shadow-lg transition"
                        >
                          Swap {bundle.ethCost} ETH -&gt; {bundle.shards} cSHARD
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Custom ETH Swap Calculator + Starter Testnet Faucet */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 rounded-2xl border border-stone-800 bg-stone-950 p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                          Custom Sepolia ETH -&gt; Confidential cSHARD Swap
                        </span>
                        <h3 className="font-veil text-xl font-black text-white mt-0.5">
                          Instant Onchain Mint (`VeilShard.buyShards`)
                        </h3>
                      </div>
                      <span className="px-2.5 py-1 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-mono text-xs font-bold">
                        {customEthQuote.bonusLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-bold uppercase text-stone-400 mb-1.5">
                          You Pay (Sepolia ETH · Min 0.0001)
                        </label>
                        <input
                          type="number"
                          step="0.0005"
                          min="0.0001"
                          value={customEthInput}
                          onChange={(e) => setCustomEthInput(e.target.value)}
                          className="w-full rounded-xl bg-black border border-stone-700 px-4 py-3 font-mono text-base font-bold text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-stone-400 mb-1.5">
                          You Receive (Encrypted ERC-7984)
                        </label>
                        <div className="w-full rounded-xl bg-black/70 border border-amber-500/40 px-4 py-3 font-mono text-base font-black text-amber-300">
                          {customEthQuote.shards.toLocaleString()} cSHARD
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleBuyShards(customEthInput)}
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-red-600 hover:brightness-110 text-black font-veil text-sm font-black uppercase tracking-wider transition"
                    >
                      Swap {customEthInput || "0"} ETH for {customEthQuote.shards.toLocaleString()}{" "}
                      Confidential cSHARD
                    </button>
                  </div>

                  <div className="lg:col-span-5 rounded-2xl border border-stone-800 bg-stone-950 p-6 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-stone-400">
                        Free Testnet Trial Provision
                      </span>
                      <h3 className="font-veil text-xl font-black text-white">
                        500 cSHARD Starter Faucet
                      </h3>
                      <p className="text-xs text-stone-400 leading-relaxed">
                        Claim <strong className="text-amber-300">500 confidential cSHARD</strong> (enough
                        for 5 Summon Packs or 5 Veil Fight Lobby stakes) {faucetOneTime ? "once per wallet" : "once every 30 minutes"}. Sepolia ETH is required for gas.
                      </p>
                    </div>

                    <button
                      onClick={handleClaimFaucet}
                      disabled={faucetDisabled}
                      className="w-full py-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-400/50 disabled:opacity-40 text-amber-300 font-veil text-xs font-black uppercase tracking-wider transition"
                    >
                      {faucetLabel}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ===============================================================
                MENU 7: HALL OF CHAMPIONS ("leaderboard") — RANKED BY XP!
            =============================================================== */}
            {activeTab === "leaderboard" && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-r from-[#140d06] via-[#0d0811] to-black p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-amber-400">
                      <Award className="w-4 h-4" /> XP-Ranked Hall of Champions · KMS Verified
                    </div>
                    <h1 className="font-veil text-2xl sm:text-3xl font-black text-white">
                      VEILBORN HALL OF CHAMPIONS (RANKED BY XP)
                    </h1>
                    <p className="text-xs text-stone-300 max-w-2xl">
                      Both winners and challengers earn{" "}
                      <strong className="text-amber-300">XP</strong> from engaging in Veil Fight
                      Lobbies. Ranking uses on-chain XP for players; seeded champions are excluded. Ties break by wins, defenses, then wallet address. Winning awards KMS-verified bonus XP, and
                      higher-tier fights grant up to{" "}
                      <strong className="text-emerald-400">+550 XP per bout</strong>.
                    </p>
                  </div>

                  {/* Division Legend */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] shrink-0">
                    <div className="rounded-lg bg-stone-900/90 border border-stone-600/60 px-2.5 py-1.5">
                      <div className="font-black text-stone-200">Initiate</div>
                      <div className="font-mono text-[10px] text-stone-400">0–299 XP</div>
                    </div>
                    <div className="rounded-lg bg-cyan-950/70 border border-cyan-400/50 px-2.5 py-1.5">
                      <div className="font-black text-cyan-300">Blade</div>
                      <div className="font-mono text-[10px] text-cyan-200/80">300–799 XP</div>
                    </div>
                    <div className="rounded-lg bg-purple-950/70 border border-purple-400/50 px-2.5 py-1.5">
                      <div className="font-black text-purple-300">Warlord</div>
                      <div className="font-mono text-[10px] text-purple-200/80">800–1799 XP</div>
                    </div>
                    <div className="rounded-lg bg-amber-950/70 border border-amber-400/60 px-2.5 py-1.5">
                      <div className="font-black text-amber-300">Veilmaster</div>
                      <div className="font-mono text-[10px] text-amber-200/80">1800+ XP</div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-stone-800 bg-stone-950 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-black/80 border-b border-stone-800 uppercase text-stone-400 font-bold">
                        <tr>
                          <th className="py-3.5 px-4">Rank</th>
                          <th className="py-3.5 px-4">Commander</th>
                          <th className="py-3.5 px-4">Division Tier</th>
                          <th className="py-3.5 px-4">Total XP</th>
                          <th className="py-3.5 px-4">Wins</th>
                          <th className="py-3.5 px-4">Losses (Engaged)</th>
                          <th className="py-3.5 px-4">Defenses</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-900">
                        {[...commanders]
                          .filter(c => !c.isNpcGuardian)
                          .sort(
                            (a, b) =>
                              b.xp - a.xp ||
                              b.wins - a.wins ||
                              b.successfulDefenses - a.successfulDefenses ||
                              a.address.toLowerCase().localeCompare(b.address.toLowerCase()),
                          )
                          .map((c, i) => {
                            const r = getDivisionByXp(c.xp);
                            const isMe = c.address.toLowerCase() === activeAccount.toLowerCase();
                            return (
                              <tr
                                key={c.address}
                                className={
                                  isMe
                                    ? "bg-red-950/25"
                                    : "hover:bg-stone-900/40 transition-colors"
                                }
                              >
                                <td className="py-3.5 px-4 font-veil font-black text-amber-400">
                                  #{i + 1}
                                </td>
                                <td className="py-3.5 px-4 font-bold text-white">
                                  {displayNameFor(c.address, c.handle)}{" "}
                                  {isMe && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-600 text-[10px] text-white uppercase">
                                      YOU
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${r.color}`}
                                  >
                                    {r.title}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 font-mono font-black text-amber-300 text-sm">
                                  {c.xp.toLocaleString()} XP
                                </td>
                                <td className="py-3.5 px-4 font-mono font-extrabold text-emerald-400">
                                  {c.wins}
                                </td>
                                <td className="py-3.5 px-4 font-mono text-stone-300">
                                  {c.losses}
                                </td>
                                <td className="py-3.5 px-4 font-mono font-bold text-cyan-300">
                                  {c.successfulDefenses}
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* ===================================================================
          3V3 PRE-FIGHT VS SHOWDOWN & INLINE SQUAD EDITOR MODAL
      =================================================================== */}
      <VsShowdownModal
        open={Boolean(pendingShowdownTarget)}
        onClose={() => { if (!showdownBusy) setPendingShowdownTarget(null); }}
        showdown={activeShowdownInfo}
        playerHandle={
          backendUser?.username ||
          playerHandle ||
          `${activeAccount.slice(0, 6)}…${activeAccount.slice(-4)}`
        }
        playerDivisionTitle={divisionMeta.title}
        playerDivisionColor={divisionMeta.color}
        playerXp={playerXp}
        allFighters={fighters.filter(f => !questLockedIds.includes(f.id) && !forgePendingIds.includes(f.id))}
        squads={savedSquads}
        selectedSquadIds={showdownSquadIds}
        onChangeSquadIds={setShowdownSquadIds}
        busy={showdownBusy}
        status={busyMessage}
        error={showdownError}
        submitted={showdownSubmitted}
        onUnlockVeilSight={handleUnlockVeilSight}
        onGoToSummon={goToSummon}
        onRunScoutProbe={
          pendingShowdownTarget?.mode === "shadow-raid"
            ? (clueType) => handleRunScout(pendingShowdownTarget.defender, clueType)
            : undefined
        }
        onConfirmFight={() => {
          if (!pendingShowdownTarget) return;
          if (pendingShowdownTarget.mode === "challenge-lobby" && pendingShowdownTarget.requiredSquad && pendingShowdownTarget.requiredSquad.some((id,i)=>showdownSquadIds[i]!==id)) {showToast("error", "Use the exact committed tournament squad and lane order for this match."); return;}
          setAttackSquadIds(showdownSquadIds);
          if (pendingShowdownTarget.mode === "challenge-lobby") {
            void handleAcceptLobbyFight(pendingShowdownTarget.lobby, showdownSquadIds);
          } else if (pendingShowdownTarget.mode === "host-lobby") {
            void handleEnterFightLobby(showdownSquadIds);
          } else {
            void handleLaunchAmbush(pendingShowdownTarget.defender, showdownSquadIds);
          }
        }}
      />

      {/* ===================================================================
          EXPANDED COMBATANT ABILITY & ATTRIBUTE DOSSIER MODAL
      =================================================================== */}
      <FighterDetailModal
        fighter={inspectedFighter}
        onClose={() => setInspectedFighter(null)}
        inAttackSlot={inspectedFighter ? attackSquadIds.indexOf(inspectedFighter.id) : -1}
        inDefenseSlot={inspectedFighter ? defenseDraftIds.indexOf(inspectedFighter.id) : -1}
        onDecryptClick={handleUnlockVeilSight}
        onToggleDefense={
          inspectedFighter
            ? () => toggleSquadSelection(inspectedFighter.id, defenseDraftIds, setDefenseDraftIds)
            : undefined
        }
      />

      {/* ===================================================================
          PREVIEW ARCHETYPE MODAL (FROM SUMMON POOL SHOWCASE)
      =================================================================== */}
      {previewArchetype && (
        <div
          onClick={() => setPreviewArchetype(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <div
            ref={previewDialogRef} role="dialog" aria-modal="true" aria-label={`${previewArchetype.name} preview`} tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border-2 border-amber-500/60 bg-[#0b0910] overflow-hidden grid grid-cols-1 sm:grid-cols-12"
          >
            <div className="sm:col-span-5 bg-black">
              <img
                src={previewArchetype.image}
                alt={previewArchetype.name}
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="sm:col-span-7 p-6 flex flex-col justify-between space-y-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-red-400">
                  {previewArchetype.realm} Realm Combatant
                </span>
                <h3 className="font-veil text-2xl font-black text-white mt-0.5">
                  {previewArchetype.name}
                </h3>
                <p className="text-xs font-bold text-amber-400">
                  {previewArchetype.title} · {previewArchetype.weapon}
                </p>
                <div className="mt-3 rounded-xl bg-amber-950/30 border border-amber-500/40 p-3 space-y-1">
                  <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5" /> {previewArchetype.abilityName}
                  </div>
                  <div className="text-[11px] font-bold text-red-300">
                    Theme only: {previewArchetype.abilityTrigger}
                  </div>
                  <p className="text-xs text-stone-200 leading-relaxed">
                    {previewArchetype.abilityDescription}
                    <span className="block mt-2 text-amber-200">Named abilities are flavor; combat uses shared realm and speed rules.</span>
                  </p>
                </div>
                <p className="text-xs text-stone-300 mt-3 leading-relaxed italic">
                  &ldquo;{previewArchetype.lore}&rdquo;
                </p>
              </div>
              <button
                onClick={() => setPreviewArchetype(null)}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 font-bold text-xs uppercase tracking-wider text-white"
              >
                Close Dossier Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          3-ROUND BATTLE RESULT MODAL (100-SHARD LOBBY POT + TIERED XP)
          Opponent identity stays sealed — only the encrypted verdict shows.
      =================================================================== */}
      {activeBattle && (!showdownBusy || activeBattle.decrypted) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border-2 border-red-600/70 bg-[#0b0810] p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-800 pb-4">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-amber-400">
                  {activeBattle.isLobbyStakeFight
                    ? `100-Shard Veil Fight Lobby Clash · Tier ${activeBattle.boutTier}`
                    : `Shadow Raid · Tier ${activeBattle.boutTier}`}{" "}
                  · Fight ID #{activeBattle.battleId}
                </span>
                <button type="button" className="ml-2 text-xs text-amber-300 underline" onClick={()=>{if(!navigator.clipboard?.writeText){showToast("info",`Fight ID: ${activeBattle.battleId}. Copy it from this screen.`);return;}void navigator.clipboard.writeText(String(activeBattle.battleId)).then(()=>showToast("success","Fight ID copied.")).catch(()=>showToast("info",`Fight ID: ${activeBattle.battleId}. Copy it from this screen.`));}}>Copy fight ID</button>
                <h2 className="font-veil text-2xl sm:text-3xl font-black text-white mt-0.5">
                  {activeBattle.verifiedOnLeaderboard ? "VERIFIED ON-CHAIN" : activeBattle.decrypted ? "DECRYPTED · NOT YET VERIFIED" : "RESULT PROOF PENDING"}
                </h2>
              </div>
              <button
                onClick={closeBattle}
                className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800"
              >
                ✕
              </button>
            </div>

            {!activeBattle.decrypted ? (
              <div className="py-12 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-red-600 to-amber-500 flex items-center justify-center mx-auto">
                  <Swords className="w-8 h-8 text-white" />
                </div>
                <p className="font-veil text-lg font-bold text-white">
                  Evaluating Encrypted 3-Round Clash on Sepolia…
                </p>
                <p className="text-xs text-stone-400">
                  Result proof pending. You can retry verification below or search fight ID #{activeBattle.battleId} in the Veil Fight Lobby. On-chain transaction details are public.
                </p>
              </div>
            ) : (
              <>
                {activeBattle.rawMask !== undefined && (activeBattle.rawMask & 16) !== 0 ? <FightReplay lanes={activeBattle.decrypted.laneWon} battleId={activeBattle.battleId} /> : <div className="rounded-xl border border-amber-600 bg-amber-950/30 p-4 text-sm text-amber-200">The encrypted stake was not fully funded. No winner or battle XP is awarded; verify the result to record the rejection.</div>}

                {/* Victory / Defeat Shard Settlement + XP Banner */}
                {activeBattle.rawMask !== undefined && (activeBattle.rawMask & 16) !== 0 && <div
                  className={`rounded-2xl border-2 p-5 text-center space-y-2 ${
                    activeBattle.decrypted.overallWon
                      ? "bg-gradient-to-r from-emerald-950/50 via-amber-950/40 to-emerald-950/50 border-amber-400"
                      : "bg-red-950/40 border-red-600/60"
                  }`}
                >
                  <div className="font-veil text-2xl sm:text-3xl font-black text-white">
                    {activeBattle.decrypted.overallWon ? "VICTORY!" : "DEFEAT"}
                  </div>
                  <p className="text-sm font-bold text-amber-300">
                    {activeBattle.isLobbyStakeFight
                      ? activeBattle.decrypted.overallWon
                        ? "Fight outcome indicates a 200 cSHARD pot for you. Unmask your vault to check the actual balance."
                        : "Fight outcome indicates a loss of your 100 cSHARD stake. Unmask your vault to check the actual balance."
                      : activeBattle.decrypted.overallWon
                        ? "Raid outcome indicates a bounty. Unmask your vault to check the balance."
                        : "Raid outcome indicates a loss. Unmask your vault to check the balance."}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 rounded bg-black/60 border border-amber-500/40 text-amber-200 font-bold">
                      XP is awarded after proof verification, subject to daily and repeat-opponent limits.
                    </span>
                    <span className="px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-400/50 text-emerald-300 font-bold">
                      Up to {activeBattle.winnerTotalXp} XP for the winner before limits.
                    </span>
                  </div>
                </div>}

                {!activeBattle.verifiedOnLeaderboard&&<p className="rounded-lg border border-amber-600 bg-amber-950/40 p-3 text-xs text-amber-200">This result has been decrypted in your browser but is not yet verified on-chain. Submit the proof below; a wallet confirmation and gas are required.</p>}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <a
                    href={`https://sepolia.etherscan.io/tx/${activeBattle.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-mono text-stone-400 hover:text-amber-300 inline-flex items-center gap-1"
                  >
                    Sepolia Tx <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={closeBattle}
                      className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold uppercase"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </>
            )}
            <BattleRecovery key={`${arenaAddr}:${activeBattle.battleId}`} arena={arenaAddr} account={activeAccount} wallet={activeWalletClient} sdk={zamaSdk} enabled={safeSummonStatus === "available"} initialId={String(activeBattle.battleId)} lockedId onVerified={(id)=>setActiveBattle(prev=>prev&&String(prev.battleId)===id?{...prev,verifiedOnLeaderboard:true}:prev)} refresh={() => Promise.all([refreshPlayerState(activeAccount),refreshArenaWorld(activeAccount)])} />
          </div>
        </div>
      )}

      {/* Animated Radar Scout Modal */}
      {scoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-cyan-500/60 bg-[#080b12] p-6 space-y-5 shadow-[0_0_50px_-10px_rgba(34,211,238,0.5)]">
            <div className="flex items-center gap-3.5">
              <div className="relative w-14 h-14 rounded-full bg-cyan-950/80 border-2 border-cyan-400/70 flex items-center justify-center shrink-0 overflow-hidden">
                <div className="absolute inset-0 bg-[conic-gradient(from_0deg,transparent_60%,rgba(34,211,238,0.65)_100%)] animate-radar-spin" />
                <Radar className="w-6 h-6 text-cyan-200 relative z-10" />
              </div>
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                  HOMOMORPHIC FHE RADAR PROBE · 15 cSHARD
                </span>
                <h3 className="font-veil text-lg font-black text-white">
                  Sweep Encrypted Guard Squad
                </h3>
              </div>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  type: 0 as const,
                  title: "Dominant Realm Sweep",
                  desc: "Reveals if >=2 Guard combatants share Ember, Tide, Gale, or Stone.",
                },
                {
                  type: 1 as const,
                  title: "Lead Speed Comparison",
                  desc: "Reveals whether their Slot #1 Guard is faster than your Lead combatant.",
                },
                {
                  type: 2 as const,
                  title: "Total Squad Power Bracket",
                  desc: "Classifies their 3-combatant power into LOW (<450), MID, or HIGH (>750).",
                },
              ].map((q) => (
                <button
                  key={q.type}
                  onClick={() => handleRunScout(scoutTarget, q.type)}
                  className="w-full text-left rounded-xl bg-stone-950 hover:bg-cyan-950/40 border border-stone-800 hover:border-cyan-400 p-3.5 transition"
                >
                  <div className="text-xs font-bold text-cyan-300">{q.title}</div>
                  <div className="text-[11px] text-stone-400 mt-0.5">{q.desc}</div>
                </button>
              ))}
            </div>
            <button
              onClick={() => setScoutTarget(null)}
              className="w-full py-2.5 rounded-xl border border-stone-700 text-xs font-bold text-stone-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Set Handle Modal */}
      {handleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-stone-700 bg-[#0b0910] p-6 space-y-4">
            <h3 className="font-veil text-lg font-black text-white">Set Commander Callsign</h3>
            <input
              type="text"
              maxLength={24}
              value={handleDraft}
              onChange={(e) => setHandleDraft(e.target.value)}
              placeholder="e.g. SovereignKaelen"
              className="w-full rounded-xl bg-black border border-stone-700 px-3.5 py-2.5 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setHandleModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-stone-400"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveHandle}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold uppercase"
              >
                Save on Sepolia
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Claim / Edit Username Modal (backend-backed, shown in lobby + leaderboard) */}
      {usernameModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border-2 border-amber-500/60 bg-[#0b0910] p-6 space-y-4 shadow-[0_0_50px_-10px_rgba(245,158,11,0.5)] animate-clash-impact">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-red-600 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <div>
                <h3 className="font-veil text-lg font-black text-white">
                  {backendUser ? "Edit Your Username" : "Claim Your Username"}
                </h3>
                <p className="text-[11px] text-stone-400">
                  Shown on your profile and Hall of Champions; opponents stay anonymous in the lobby
                </p>
              </div>
            </div>
            <input
              type="text"
              maxLength={24}
              value={usernameDraft}
              onChange={(e) => {
                setUsernameDraft(e.target.value);
                setUsernameError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && handleSaveUsername()}
              placeholder="e.g. VeilMaster99"
              className="w-full rounded-xl bg-black border border-stone-700 focus:border-amber-400 px-3.5 py-2.5 text-sm text-white outline-none"
            />
            <p className="text-[11px] text-stone-500">
              3–24 characters · letters, numbers, underscore only
            </p>
            <p className="text-[11px] text-stone-400">{api.enabled ? (backendOnline ? "Backend reachable; profile storage depends on the server configuration." : "Backend unreachable. Saving requires a connection; try again shortly.") : "Local-only profile on this browser (no backend configured)."}</p>
            {usernameError && (
              <p className="text-xs font-bold text-red-400">{usernameError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setUsernameModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-stone-400"
              >
                {backendUser ? "Cancel" : "Skip for now"}
              </button>
              <button
                onClick={handleSaveUsername}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-red-600 to-amber-600 text-white text-xs font-bold uppercase"
              >
                {backendUser ? "Save Username" : "Claim Username"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chain View Inspector Drawer */}
      <ChainViewDrawer
        open={chainViewOpen}
        onClose={() => setChainViewOpen(false)}
        veilShardAddress={shardAddr || ""}
        arenaAddress={arenaAddr || ""}
        shardBalanceHandle={shardBalanceHandle}
        decryptedShardBalance={vaultCurrent ? formatShards(vaultProof!.amount) : null}
        playerFighters={fighters}
        sampleEnemyHandles={[]}
        latestBattleHandle={
          activeBattle
            ? {
                battleId: activeBattle.battleId,
                handle: activeBattle.resultHandle,
                decoded: activeBattle.decrypted
                  ? activeBattle.decrypted.overallWon
                    ? "VICTORY"
                    : "DEFEAT"
                  : undefined,
              }
            : null
        }
      />

      {realmEntrance && <RealmEntrance key={realmEntrance} realm={realmEntrance} onDone={closeRealmEntrance} />}
      {cinematic && <CinematicScene key={cinematic} kind={cinematic} onDone={closeCinematic} status={busyMessage} />}

      {/* Busy Overlay */}
      {busyMessage && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl bg-black/95 border-2 border-amber-500/70 px-4 py-3.5 shadow-2xl flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
          <span className="text-xs font-bold text-stone-100">{busyMessage}</span>
        </div>
      )}

      {/* Toast Banner */}
      {toast && (
        <div
          className={`fixed bottom-5 left-5 z-50 max-w-md rounded-2xl border px-4 py-3 shadow-2xl flex items-center gap-2.5 text-xs font-bold ${
            toast.type === "error"
              ? "bg-red-950/95 border-red-500 text-red-200"
              : "bg-stone-950/95 border-amber-400/70 text-amber-200"
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default App;
