import type { QueryClient, QueryKey } from '@tanstack/react-query'

/**
 * Persistencia ligera solo-lectura para TanStack Query (sin dependencias extra).
 * Guarda únicamente consultas GET clave aisladas por `junta_id` en localStorage.
 * Nunca persiste tokens ni mutaciones.
 */

const PREFIJO_STORAGE = 'sgaf_cache_lectura_v1:'
const MAX_ENTRADAS = 40
const MAX_EDAD_MS = 24 * 60 * 60 * 1000

const CLAVES_PERSISTIBLES = new Set([
  'abonados',
  'abonado',
  'conexiones',
  'conexion',
  'tarifas',
  'recibos',
  'lugares',
  'estados-conexion',
])

interface EntradaCache {
  queryKey: QueryKey
  data: unknown
  dataUpdatedAt: number
}

function esClavePersistible(queryKey: QueryKey): boolean {
  const raiz = queryKey[0]
  return typeof raiz === 'string' && CLAVES_PERSISTIBLES.has(raiz)
}

function claveStorage(juntaId: number): string {
  return `${PREFIJO_STORAGE}${juntaId}`
}

export function hidratarCacheLectura(queryClient: QueryClient, juntaId: number): void {
  try {
    const bruto = localStorage.getItem(claveStorage(juntaId))
    if (!bruto) return
    const parsed = JSON.parse(bruto) as unknown
    if (!Array.isArray(parsed)) return

    const ahora = Date.now()
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const entrada = item as Partial<EntradaCache>
      if (
        !Array.isArray(entrada.queryKey) ||
        !esClavePersistible(entrada.queryKey) ||
        entrada.data === undefined ||
        typeof entrada.dataUpdatedAt !== 'number'
      ) {
        continue
      }
      if (ahora - entrada.dataUpdatedAt > MAX_EDAD_MS) continue
      queryClient.setQueryData(entrada.queryKey, entrada.data, {
        updatedAt: entrada.dataUpdatedAt,
      })
    }
  } catch {
    // Si localStorage no está disponible o el JSON está corrupto, se ignora.
  }
}

export function guardarCacheLectura(queryClient: QueryClient, juntaId: number): void {
  try {
    const ahora = Date.now()
    const filtradas = queryClient
      .getQueryCache()
      .getAll()
      .filter(
        (q) =>
          q.state.status === 'success' &&
          q.state.data !== undefined &&
          esClavePersistible(q.queryKey) &&
          ahora - q.state.dataUpdatedAt <= MAX_EDAD_MS,
      )
    const entradas: EntradaCache[] = [...filtradas]
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
      .slice(0, MAX_ENTRADAS)
      .map((q) => ({
        queryKey: q.queryKey,
        data: q.state.data,
        dataUpdatedAt: q.state.dataUpdatedAt,
      }))

    localStorage.setItem(claveStorage(juntaId), JSON.stringify(entradas))
  } catch {
    // Cuota llena o storage restringido: no interrumpir el uso de la app.
  }
}

export function suscribirCacheLectura(queryClient: QueryClient, juntaId: number): () => void {
  hidratarCacheLectura(queryClient, juntaId)

  let temporizador: ReturnType<typeof setTimeout> | null = null
  const cancelar = queryClient.getQueryCache().subscribe((evento) => {
    if (evento.type !== 'updated') return
    if (!esClavePersistible(evento.query.queryKey)) return
    if (evento.query.state.status !== 'success') return

    if (temporizador) clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      guardarCacheLectura(queryClient, juntaId)
    }, 300)
  })

  return () => {
    cancelar()
    if (temporizador) clearTimeout(temporizador)
  }
}
