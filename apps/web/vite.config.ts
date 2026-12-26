/// <reference types="vitest/config" />
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

function stripWebOnlyAssetsPlugin(isAndroid: boolean): Plugin {
  return {
    name: 'mapera-strip-web-only-assets',
    closeBundle() {
      if (!isAndroid) return
      rmSync(resolve(__dirname, 'dist/assets/sql-wasm.wasm'), { force: true })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), stripWebOnlyAssetsPlugin(mode === 'android')],
  build: {
    target: ['chrome107', 'safari16'],
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/vue/') ||
            id.includes('node_modules/@vue/') ||
            id.includes('node_modules/vue-router/') ||
            id.includes('node_modules/pinia/')
          ) {
            return 'vue-vendor'
          }
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    execArgv: ['--no-experimental-webstorage'],
  },
}))
