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
  fallback,
  getAddress,
  http,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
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

export { ZERO_ENCRYPTED_VALUE, isEncryptedValueZero };
