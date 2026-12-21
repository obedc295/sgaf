import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// En desarrollo local con Docker el proxy apunta al servicio `app`
// (VITE_API_TARGET=http://app:8001); sin contenedor, al uvicorn del host.
const apiTarget = process.env.VITE_API_TARGET || 'http://localhost:8001'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 5174: el 5173 lo ocupa otro proyecto en esta máquina (D-031).
    port: 5174,
    proxy: {
      // En desarrollo la API corre en :8001 (uvicorn); en producción sirve
      // el mismo origen (Fase 13). Ver D-031. El prefijo general `/api`
      // cubre `/api/v1` y cualquier versión futura (D-041).
      '/api': apiTarget,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})
