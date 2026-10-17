import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // App local: el paquete se sirve desde el propio equipo, así que su tamaño no afecta.
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    host: '127.0.0.1',
    port: 5180,
    proxy: { '/api': 'http://127.0.0.1:4500' },
  },
})
