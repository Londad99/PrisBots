import { hostname } from 'node:os'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Igual que server/src/access/network.ts: este equipo o la red de Tailscale (la operadora). */
function allowedClient(address: string | undefined): boolean {
  const plain = (address ?? '').toLowerCase().replace(/^::ffff:/, '')
  if (plain === '::1' || /^127\.\d+\.\d+\.\d+$/.test(plain) || plain.startsWith('fd7a:115c:a1e0:')) return true
  const second = Number(plain.match(/^100\.(\d+)\.\d+\.\d+$/)?.[1] ?? -1)
  return second >= 64 && second <= 127
}

/** Escucha en todas las interfaces para Tailscale, pero la wifi de la casa o cualquier otra red recibe 403. */
const onlyThisPcAndTailscale: Plugin = {
  name: 'prisbots-only-tailscale',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (allowedClient(req.socket.remoteAddress)) return next()
      res.statusCode = 403
      res.end('PrisBots solo se abre desde este equipo o por Tailscale.')
    })
  },
}

export default defineConfig({
  plugins: [react(), onlyThisPcAndTailscale],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // App local: el paquete se sirve desde el propio equipo, así que su tamaño no afecta.
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    host: '0.0.0.0',
    port: 5180,
    // La operadora puede entrar con el nombre MagicDNS (pc.tailnet.ts.net) o el nombre corto del equipo.
    allowedHosts: ['.ts.net', hostname().toLowerCase()],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4500',
        // La API solo escucha en este equipo: así sabe quién pidió de verdad. setHeader pisa lo que mande el navegador.
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => proxyReq.setHeader('x-prisbots-client', req.socket.remoteAddress ?? ''))
        },
      },
    },
  },
})
