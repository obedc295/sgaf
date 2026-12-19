import { defineConfig } from '@playwright/test'

/**
 * E2E contra el stack real: Vite (:5174, con proxy /api → :8001) y
 * uvicorn (:8001) con la base de desarrollo. Se reutiliza si ya corren.
 * Los puertos 5173/8000 están ocupados por otro proyecto en esta máquina.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    locale: 'es-HN',
  },
  webServer: [
    {
      command: 'npm run dev -- --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: '../.venv/bin/python3 -m uvicorn app.main:app --port 8001',
      url: 'http://localhost:8001/api/v1/salud',
      reuseExistingServer: true,
      timeout: 60_000,
      cwd: '../backend',
    },
  ],
})
