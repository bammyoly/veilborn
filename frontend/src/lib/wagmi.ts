import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, fallback, http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { SEPOLIA_RPC_FALLBACK, SEPOLIA_RPC_PRIMARY } from "./zama";

// Note: RainbowKit automatically detects MetaMask, Rabby, Phantom, Coinbase Extension & Brave via EIP-6963!
const connectors = connectorsForWallets(
  [
    {
      groupName: "Veilborn Arena Wallets",
      wallets: [injectedWallet, rabbyWallet, rainbowWallet, walletConnectWallet],
    },
  ],
  {
    appName: "VEILBORN — Confidential Arena Fighter",
    projectId: "3a8170812b534d0ff9d794f19a901d64",
  },
);

export const wagmiConfig = createConfig({
  connectors,
  chains: [sepolia],
  transports: {
    [sepolia.id]: fallback([http(SEPOLIA_RPC_PRIMARY), http(SEPOLIA_RPC_FALLBACK)]),
  },
  ssr: false,
});
