import { useEffect, useState } from 'react';
import type { ZamaSDK } from '@zama-fhe/sdk';
import type { Address, EIP1193Provider, WalletClient } from 'viem';
import { SEPOLIA_CHAIN_ID } from '../contracts';
import { buildZamaSDK } from './zama';

type SelectedConnector = { getProvider: () => Promise<unknown> };
type Binding = { sdk: ZamaSDK; wallet: WalletClient; connector: SelectedConnector; account: string; chainId: number };
export const WALLET_SYNC_MESSAGE = 'Wallet is not ready for decryption. Connect the selected wallet on Sepolia, then retry. No new summon or payment is needed.';

/** Reject stale wallet clients or a client on a different chain; never infer a signer. */
export function walletClientMatches(wallet: WalletClient | null | undefined, account: Address | null | undefined, chainId: number | undefined): boolean {
  return !!(wallet?.account && account && wallet.chain && chainId === SEPOLIA_CHAIN_ID && wallet.chain.id === SEPOLIA_CHAIN_ID && wallet.account.address.toLowerCase() === account.toLowerCase());
}
function eventProvider(value: unknown): EIP1193Provider | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const p = value as { request?: unknown; on?: unknown; removeListener?: unknown };
  return typeof p.request === 'function' && typeof p.on === 'function' && typeof p.removeListener === 'function' ? value as EIP1193Provider : undefined;
}

/** Rebuild on wagmi's selected wallet/account/chain, not window.ethereum. */
export function useZamaWallet(account: Address | null, wallet: WalletClient | null, connector: SelectedConnector | undefined, chainId: number | undefined) {
  const [readOnly] = useState(() => buildZamaSDK());
  const [binding, setBinding] = useState<Binding | null>(null);
  useEffect(() => {
    let cancelled = false;
    let created: ZamaSDK | undefined;
    setBinding(null);
    if (!connector || !wallet || !account || !walletClientMatches(wallet, account, chainId)) return;
    const initialize = async () => {
      // Signing uses the selected wagmi WalletClient. The same connector's raw
      // provider is optional and is used only for SDK lifecycle events.
      let raw: unknown;
      try { raw = await connector.getProvider(); } catch { raw = undefined; }
      if (cancelled) return;
      try {
        created = buildZamaSDK(wallet, eventProvider(raw));
        const snapshot = created.signer?.walletAccount.getSnapshot();
        if (!snapshot || snapshot.address.toLowerCase() !== account.toLowerCase() || snapshot.chainId !== SEPOLIA_CHAIN_ID) throw new Error(WALLET_SYNC_MESSAGE);
        if (!cancelled) setBinding({ sdk: created, wallet, connector, account: account.toLowerCase(), chainId: SEPOLIA_CHAIN_ID });
      } catch {
        created?.terminate(); created = undefined;
        if (!cancelled) setBinding(null);
      }
    };
    void initialize();
    return () => { cancelled = true; created?.terminate(); };
  }, [account, wallet, connector, chainId]);
  const ready = !!(binding && account && binding.account === account.toLowerCase() && binding.wallet === wallet && binding.connector === connector && binding.chainId === chainId && walletClientMatches(wallet, account, chainId));
  return { sdk: ready ? binding!.sdk : readOnly, ready };
}

/** Check the live SDK snapshot immediately before a private decryption. */
export function requireZamaWallet(sdk: ZamaSDK, ready: boolean, account: Address | null): void {
  const current = sdk.signer?.walletAccount.getSnapshot();
  if (!ready || !account || !current || current.chainId !== SEPOLIA_CHAIN_ID || current.address.toLowerCase() !== account.toLowerCase()) throw new Error(WALLET_SYNC_MESSAGE);
}
