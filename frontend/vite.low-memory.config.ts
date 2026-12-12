import { mergeConfig, defineConfig } from 'vite';
import base from './vite.config';
// Keep the preview responsive in memory-limited sandboxes without scanning the
// entire wallet dependency tree. Explicit CommonJS entry points are prebundled.
export default mergeConfig(base, defineConfig({
  optimizeDeps: {
    noDiscovery: true,
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'use-sync-external-store/shim', 'use-sync-external-store/shim/with-selector', 'use-sync-external-store/shim/with-selector.js', 'use-sync-external-store/shim/index.js', 'scheduler', 'buffer', 'events', 'eventemitter3'],
  },
}));
