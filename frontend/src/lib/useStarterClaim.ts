import { useCallback, useEffect, useRef, useState } from 'react';
import type { Address } from 'viem';
import { VEIL_SHARD_ABI } from '../contracts';
import { sepoliaPublicClient } from './zama';

type Reader = (account: Address, token: Address, blockNumber?: bigint) => Promise<boolean>;
type Check = { scope: string; value: boolean | null; failed: boolean };
const readStarter: Reader = async (account, token, blockNumber) => {
  // Pin the read to a fresh block, rather than an RPC's potentially cached latest.
  const block = blockNumber ?? await sepoliaPublicClient.getBlockNumber({cacheTime: 0});
  return await sepoliaPublicClient.readContract({address: token, abi: VEIL_SHARD_ABI, functionName:'starterClaimed', args:[account], blockNumber:block}) as boolean;
};

/** Account + token scoped; once a claim is confirmed, older RPC results cannot undo it. */
export function useStarterClaim(account: Address | null, token: Address | undefined, enabled: boolean, reader: Reader = readStarter) {
  const scope = enabled && account && token ? `${token.toLowerCase()}:${account.toLowerCase()}` : '';
  const scopeRef = useRef(scope); scopeRef.current = scope;
  const seq = useRef(0);
  const confirmed = useRef(new Set<string>());
  const [check, setCheck] = useState<Check | null>(null);
  const refresh = useCallback(async (blockNumber?: bigint) => {
    if (!scope || !account || !token) throw new Error('Connect your wallet before checking the starter claim.');
    const request = ++seq.current;
    try {
      const value = await reader(account, token, blockNumber);
      if (scopeRef.current !== scope || seq.current !== request) throw new Error('Wallet or starter claim status changed. Please retry.');
      if (value) confirmed.current.add(scope);
      const safeValue = value || confirmed.current.has(scope);
      setCheck({scope, value:safeValue, failed:false});
      return safeValue;
    } catch (error) {
      if (scopeRef.current === scope && seq.current === request) {
        const known = confirmed.current.has(scope);
        setCheck({scope, value:known ? true : null, failed:!known});
      }
      throw error;
    }
  }, [scope, account, token, reader]);
  const markClaimed = useCallback(() => {
    if (!scope || scopeRef.current !== scope) return;
    ++seq.current;
    confirmed.current.add(scope);
    setCheck({scope, value:true, failed:false});
  }, [scope]);
  useEffect(() => {
    if (!scope) return;
    let alive = true;
    const update = () => { if (alive && document.visibilityState !== 'hidden') void refresh().catch(() => {}); };
    update();
    const timer=window.setInterval(update,15000);
    const visible=()=>{if(document.visibilityState==='visible')update();};
    document.addEventListener('visibilitychange',visible);
    return () => { alive=false; ++seq.current; window.clearInterval(timer); document.removeEventListener('visibilitychange',visible); };
  }, [scope, refresh]);
  const matching = check?.scope === scope ? check : null;
  return { claimed: matching?.value ?? null, checkFailed: matching?.failed ?? false, refresh, markClaimed };
}
