import React, { useEffect, useState } from 'react';
import { formatEther, type Address } from 'viem';
import { VEIL_SHARD_ABI } from '../contracts';
import { sepoliaPublicClient } from '../lib/zama';

type Props = { account: Address | null; shard: Address | undefined; refreshKey?: number };
type Snapshot = { account: string; shard: string; wei: bigint };

/** Presentation-only filter. Ownership and purchase totals are public on-chain. */
export function OwnerPurchaseTotal({ account, shard, refreshKey = 0 }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    let cancelled = false;
    let sequence = 0;
    setSnapshot(null);
    if (!account || !shard) return;
    const refresh = async () => {
      const request = ++sequence;
      try {
        // Both reads use the same Sepolia block, avoiding a mismatched ownership snapshot.
        const blockNumber = await sepoliaPublicClient.getBlockNumber({ cacheTime: 0 });
        const owner = await sepoliaPublicClient.readContract({ address: shard, abi: VEIL_SHARD_ABI, functionName: 'owner', blockNumber }) as Address;
        if (cancelled || request !== sequence) return;
        if (owner.toLowerCase() !== account.toLowerCase()) { setSnapshot(null); return; }
        const wei = await sepoliaPublicClient.readContract({ address: shard, abi: VEIL_SHARD_ABI, functionName: 'totalEthRevenue', blockNumber }) as bigint;
        if (!cancelled && request === sequence) setSnapshot({ account: account.toLowerCase(), shard: shard.toLowerCase(), wei });
      } catch {
        if (!cancelled && request === sequence) setSnapshot(null);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [account, shard, refreshKey]);
  if (!account || !shard || !snapshot || snapshot.account !== account.toLowerCase() || snapshot.shard !== shard.toLowerCase()) return null;
  return <div className="min-w-[180px] flex-1 rounded-xl bg-black/75 border border-emerald-500/40 p-4">
    <div className="text-[10px] font-mono uppercase text-stone-400">Cumulative Sepolia ETH purchases</div>
    <div className="font-veil text-xl font-black text-emerald-400 mt-1 break-all">{formatEther(snapshot.wei)} ETH</div>
    <div className="text-[11px] text-stone-400 mt-1">Owner view · Public on-chain. Cumulative purchases, not the current treasury balance.</div>
  </div>;
}
