/**
 * Hooks de datos de mora con TanStack Query: una consulta por recurso y
 * claves compartidas para que un cobro o una anulación refresquen también
 * estos listados.
 */

import { useQuery } from '@tanstack/react-query'
import * as apiMora from './api'
import type { FiltrosMorosos } from './tipos'

export const clavesMora = {
  morosos: (filtros: FiltrosMorosos) => ['morosos', filtros] as const,
  estadoCuenta: (id: number, anio: number) => ['estado-cuenta', id, anio] as const,
  conexionesEstado: (q: string) => ['conexiones-estado', q] as const,
}

export function useMorosos(filtros: FiltrosMorosos) {
  return useQuery({
    queryKey: clavesMora.morosos(filtros),
    queryFn: () => apiMora.listarMorosos(filtros),
  })
}

export function useEstadoCuenta(idPegue: number, anio: number) {
  return useQuery({
    queryKey: clavesMora.estadoCuenta(idPegue, anio),
    queryFn: () => apiMora.verEstadoCuenta(idPegue, anio),
    enabled: Number.isFinite(idPegue) && idPegue > 0,
  })
}

export function useBusquedaConexionesEstado(q: string) {
  return useQuery({
    queryKey: clavesMora.conexionesEstado(q),
    queryFn: () => apiMora.buscarConexionesEstado(q),
    enabled: q.trim().length >= 2,
  })
}
