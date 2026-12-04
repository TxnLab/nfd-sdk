import { fileURLToPath } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      globals: {
        Buffer: true,
      },
    }),
  ],
  define: {
    global: 'globalThis',
  },
  resolve: {
    alias: {
      // The polyfill plugin adds a Buffer shim import to every module that
      // uses Buffer, including the workspace-linked SDK's dist. Vite resolves
      // it from the SDK's directory, where the plugin isn't installed, so both
      // the dev server and the build failed. Point it at this example's copy.
      // This replaces the build-only `external` workaround for plugin issue #81,
      // which left a bare import the browser could not load.
      'vite-plugin-node-polyfills/shims/buffer': fileURLToPath(
        import.meta.resolve('vite-plugin-node-polyfills/shims/buffer'),
      ),
    },
  },
})
