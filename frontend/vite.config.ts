import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // 5174: el 5173 lo ocupa otro proyecto en esta máquina (D-031).
    port: 5174,
    proxy: {
      // En desarrollo la API corre en :8001 (uvicorn); en producción sirve
      // el mismo origen (Fase 13). Ver D-031. El prefijo general `/api`
      // cubre `/api/v1` y cualquier versión futura (D-041).
      '/api': 'http://localhost:8001',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})
