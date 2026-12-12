import React from "react";
import { X, Eye, Lock, ExternalLink, ShieldCheck, Cpu } from "lucide-react";
import type { FighterItem } from "./FighterCard";

interface ChainViewDrawerProps {
  open: boolean;
  onClose: () => void;
  veilShardAddress: string;
  arenaAddress: string;
  shardBalanceHandle: string | null;
  decryptedShardBalance: string | null;
  playerFighters: FighterItem[];
  sampleEnemyHandles: Array<{ guardian: string; cardId: number; handle: string }>;
  latestBattleHandle?: { battleId: number; handle: string; decoded?: string } | null;
}

export const ChainViewDrawer: React.FC<ChainViewDrawerProps> = ({
  open,
  onClose,
  veilShardAddress,
  arenaAddress,
  shardBalanceHandle,
  decryptedShardBalance,
  playerFighters,
  sampleEnemyHandles,
  latestBattleHandle,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-[#09070d] border-l border-red-900/50 h-full flex flex-col shadow-2xl">
        <div className="p-5 border-b border-stone-800 flex items-center justify-between bg-black/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-veil text-base font-black text-white flex items-center gap-2">
                CHAIN VIEW INSPECTOR
                <span className="px-2 py-0.5 text-[10px] rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-mono">
                  SEPOLIA FHEVM
                </span>
              </h2>
              <p className="text-xs text-stone-400">
                What Etherscan &amp; rivals see vs. what your wallet decrypts via Zama KMS.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="rounded-xl bg-stone-950 border border-stone-800 p-4 space-y-2 text-xs">
            <div className="font-bold text-stone-200 mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-400" /> Live Sepolia Confidential Contracts
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
              <span className="text-stone-400">VeilShard (ERC-7984 cSHARD + Shop):</span>
              <a
                href={`https://sepolia.etherscan.io/address/${veilShardAddress}`}
                target="_blank"
                rel="noreferrer"
                className="text-amber-300 hover:underline inline-flex items-center gap-1"
              >
                {veilShardAddress.slice(0, 10)}…{veilShardAddress.slice(-8)}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
              <span className="text-stone-400">VeilbornArena (FHEVM + XP):</span>
              <a
                href={`https://sepolia.etherscan.io/address/${arenaAddress}`}
                target="_blank"
                rel="noreferrer"
                className="text-amber-300 hover:underline inline-flex items-center gap-1"
              >
                {arenaAddress.slice(0, 10)}…{arenaAddress.slice(-8)}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* 1. ERC-7984 Balance */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
              1. Confidential `cSHARD` Vault &amp; 100-Shard Veil Fight Lobby Stakes (`ERC-7984`)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-xl bg-black/70 border border-stone-800 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-400 mb-1.5">
                  <Lock className="w-3.5 h-3.5" /> Public Explorer View
                </div>
                <p className="font-mono text-[11px] text-stone-400 break-all">
                  {shardBalanceHandle ||
                    "0x0000000000000000000000000000000000000000000000000000000000000000"}
                </p>
              </div>
              <div className="rounded-xl bg-amber-950/20 border border-amber-500/30 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 mb-1.5">
                  <Eye className="w-3.5 h-3.5" /> Your Decrypted Vault
                </div>
                <p className="font-mono text-lg font-extrabold text-white">
                  {decryptedShardBalance !== null ? `${decryptedShardBalance} cSHARD` : "Locked"}
                </p>
              </div>
            </div>
          </div>

          {/* 2. Named Combatants */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
              2. Your Summoned Combatants (`euint64` Bit-Packed)
            </h3>
            {playerFighters.length === 0 ? (
              <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 text-xs text-stone-400">
                Summon fighters to compare raw `bytes32` ciphertext handles against decrypted warriors.
              </div>
            ) : (
              <div className="space-y-2.5">
                {playerFighters.slice(0, 5).map((f) => (
                  <div
                    key={f.id}
                    className="grid grid-cols-1 md:grid-cols-2 gap-2 rounded-xl bg-stone-950 border border-stone-800 p-3 text-xs"
                  >
                    <div>
                      <span className="text-[10px] font-mono text-stone-500">
                        COMBATANT #{f.id} ONCHAIN CIPHERTEXT
                      </span>
                      <p className="font-mono text-[10px] text-red-300 break-all mt-0.5">{f.handle}</p>
                    </div>
                    <div className="md:border-l md:border-stone-800 md:pl-3 flex flex-col justify-center">
                      <span className="text-[10px] font-mono text-amber-400">YOUR PRIVATE VIEW</span>
                      {f.decrypted ? (
                        <p className="text-xs font-bold text-white mt-0.5">
                          [{f.decrypted.rarity}] {f.decrypted.name} ({f.decrypted.abilityName}) · ATK{" "}
                          {f.decrypted.attack} / DEF {f.decrypted.defense} / SPD {f.decrypted.speed}
                        </p>
                      ) : (
                        <p className="text-xs text-stone-500 mt-0.5">Encrypted</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Rival Lobby / Defense Squads */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
              3. Rival Veil Fight Lobby Squads (Undecryptable Before &amp; After Combat!)
            </h3>
            <div className="rounded-xl bg-stone-950 border border-red-900/40 p-3.5 space-y-2">
              {sampleEnemyHandles.slice(0, 3).map((item) => (
                <div
                  key={item.cardId}
                  className="rounded-lg bg-black/60 border border-stone-800 p-2.5 font-mono text-[10px]"
                >
                  <div className="flex justify-between text-stone-400 mb-0.5">
                    <span>
                      {item.guardian} — Combatant #{item.cardId}
                    </span>
                    <span className="text-red-400 font-bold">ACL: DENIED</span>
                  </div>
                  <div className="text-stone-500 break-all">{item.handle}</div>
                </div>
              ))}
            </div>
          </div>

          {latestBattleHandle && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                4. Latest Clash Outcome (`euint8` 4-Bit Mask)
              </h3>
              <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/30 p-3.5 text-xs space-y-1">
                <div className="font-mono text-[11px] text-emerald-300">
                  Battle #{latestBattleHandle.battleId} Mask Handle:
                </div>
                <div className="font-mono text-[10px] text-stone-300 break-all">
                  {latestBattleHandle.handle}
                </div>
                {latestBattleHandle.decoded && (
                  <div className="pt-1 font-bold text-white">Result: {latestBattleHandle.decoded}</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
