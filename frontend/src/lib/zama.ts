import {
  ZamaSDK,
  createConfig,
  memoryStorage,
  ZERO_ENCRYPTED_VALUE,
  isEncryptedValueZero,
} from "@zama-fhe/sdk";
import { ViemProvider, ViemSigner } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import {
  createPublicClient,
  createWalletClient,
  custom,
  fallback,
  getAddress,
  http,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { sepolia as viemSepolia } from "viem/chains";

export const SEPOLIA_RPC_PRIMARY = "https://ethereum-sepolia-rpc.publicnode.com";
export const SEPOLIA_RPC_FALLBACK = "https://1rpc.io/sepolia";

export const sepoliaPublicClient: PublicClient = createPublicClient({
  chain: viemSepolia,
  transport: fallback([http(SEPOLIA_RPC_PRIMARY), http(SEPOLIA_RPC_FALLBACK)]),
});

// Shared session-persistent storage in memory so iframe sandboxes never fail on blocked IndexedDB
const sharedCredentialStorage = memoryStorage;

export function buildZamaSDK(walletClient?: WalletClient, ethereumProvider?: EIP1193Provider): ZamaSDK {
  const provider = new ViemProvider({ publicClient: sepoliaPublicClient });
  const signer = walletClient
    ? new ViemSigner({ walletClient, ethereum: ethereumProvider })
    : undefined;

  const config = createConfig({
    chains: [zamaSepolia],
    provider,
    signer,
    storage: sharedCredentialStorage,
    permitStorage: sharedCredentialStorage,
    clearCredentialsOnWalletChange: false,
    relayers: {
      [zamaSepolia.id]: web({
        offloadEncrypt: false,
      }),
    },
    runtime: {
      wasmAssetLoadMode: "auto",
      singleThread: true,
    },
  });

  return new ZamaSDK(config);
}

// Targeted eviction of an unrecognized decrypt result. SDK 3.8's documented
// plaintext cache is keyed by requester, contract and handle; credentials are
// stored separately and are deliberately left untouched. If the SDK changes,
// keep this helper in sync with its cache key format.
export async function forgetBadDecrypt(account: Address, contract: Address, handle: Hex): Promise<void> {
  await sharedCredentialStorage.delete(`zama:decrypt:${getAddress(account)}:${getAddress(contract)}:${handle.toLowerCase()}`);
}

// ---------------------------------------------------------------------------
// Wallet Helpers (Browser Extension EIP-1193 + Disposable Sepolia Key Mode)
// ---------------------------------------------------------------------------

export async function connectInjectedWallet(): Promise<{
  walletClient: WalletClient;
  address: Address;
  ethereum: EIP1193Provider;
}> {
  const eth = (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
  if (!eth) {
    throw new Error(
      "No browser wallet detected in this window/iframe. Open the preview in a full browser tab for MetaMask/Rabby, or use 'Testnet Burner Key' mode right here!",
    );
  }

  const accounts = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accounts || accounts.length === 0) {
    throw new Error("No wallet accounts authorized.");
  }

  // Ensure wallet is on Sepolia (0xaa36a7 = 11155111)
  const currentChainHex = (await eth.request({ method: "eth_chainId" })) as string;
  if (parseInt(currentChainHex, 16) !== viemSepolia.id) {
    try {
      await eth.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xaa36a7" }],
      });
    } catch (switchErr: unknown) {
      const code = (switchErr as { code?: number })?.code;
      if (code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: "0xaa36a7",
              chainName: "Ethereum Sepolia",
              nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
              rpcUrls: [SEPOLIA_RPC_PRIMARY],
              blockExplorerUrls: ["https://sepolia.etherscan.io"],
            },
          ],
        });
      } else {
        throw switchErr;
      }
    }
  }

  const walletClient = createWalletClient({
    account: accounts[0],
    chain: viemSepolia,
    transport: custom(eth),
  });

  return { walletClient, address: accounts[0], ethereum: eth };
}

export function connectPrivateKeyWallet(rawPrivateKey: string): {
  walletClient: WalletClient;
  address: Address;
  normalizedKey: Hex;
} {
  const trimmed = rawPrivateKey.trim();
  const normalizedKey = (trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`) as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalizedKey)) {
    throw new Error("Invalid private key format — expected 64 hex characters.");
  }

  const account = privateKeyToAccount(normalizedKey);
  const walletClient = createWalletClient({
    account,
    chain: viemSepolia,
    transport: fallback([http(SEPOLIA_RPC_PRIMARY), http(SEPOLIA_RPC_FALLBACK)]),
  });

  return { walletClient, address: account.address, normalizedKey };
}

export function createFreshBurnerKey(): Hex {
  return generatePrivateKey();
}

export { ZERO_ENCRYPTED_VALUE, isEncryptedValueZero };
