import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { handleMarketRequest } from './server/marketData.js'

// Serves /api/market locally with the same handler used by the Vercel function.
function marketApiPlugin() {
  return {
    name: 'market-api',
    configureServer(server) {
      server.middlewares.use('/api/market', (req, res) => {
        Promise.resolve(handleMarketRequest(req, res)).catch((error) => {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
          }
          res.end(JSON.stringify({ error: error?.message || 'Market data unavailable' }))
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), marketApiPlugin()],
})
