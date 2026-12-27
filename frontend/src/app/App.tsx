import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Router } from './router'

/**
 * Proveedor de TanStack Query:
 * - Lecturas (`queries`): `offlineFirst` + `gcTime` de 24 h para seguir
 *   mostrando los últimos datos guardados sin conexión.
 * - Escrituras (`mutations`): `online` y sin reintentos para nunca encolar
 *   cobros ni anulaciones ni fingir éxito sin red.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 24 * 60 * 60 * 1000,
      networkMode: 'offlineFirst',
      refetchOnWindowFocus: false,
    },
    mutations: {
      networkMode: 'online',
      retry: false,
    },
  },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router />
    </QueryClientProvider>
  )
}
