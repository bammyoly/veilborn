import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const STUBBED_OPTIONAL_PREFIXES = [
  "@coinbase/wallet-sdk",
  "@base-org/account",
  "@metamask/sdk",
  "@safe-global/safe-apps-sdk",
  "@safe-global/safe-apps-provider",
  "@gemini-wallet/core",
  "porto",
];

export default defineConfig({
  plugins: [
    react(),
    {
      name: "stub-unused-connector-sdks",
      enforce: "pre",
      resolveId(id) {
        if (
          STUBBED_OPTIONAL_PREFIXES.some(
            (prefix) => id === prefix || id.startsWith(`${prefix}/`),
          )
        ) {
          return `\0virtual:stub`;
        }
        return null;
      },
      load(id) {
        if (id === "\0virtual:stub") {
          return `
            export default {};
            export const createCoinbaseWalletSDK = () => ({ getProvider: () => ({}) });
            export const createBaseAccountSDK = () => ({ getProvider: () => ({}) });
            export const MetaMaskSDK = class {};
            export const SafeAppProvider = class {};
            export const GeminiWalletProvider = class {};
            export const Porto = { create: () => ({}) };
            export const RpcSchema = {};
            export const z = {};
          `;
        }
        return null;
      },
    },
  ],
  build: {
    reportCompressedSize: false,
  },
  optimizeDeps: {
    exclude: ["@zama-fhe/sdk", "@fhevm/sdk"],
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
});
