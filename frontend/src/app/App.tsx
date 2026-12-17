import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Router } from './router'

/** Proveedor de TanStack Query listo para los datos de negocio (Fase 06+). */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
  },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Router />
    </QueryClientProvider>
  )
}
