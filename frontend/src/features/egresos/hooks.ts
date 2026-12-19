/**
 * Hooks de datos de egresos con TanStack Query: una consulta por recurso y
 * mutaciones que invalidan el listado (el total y los totales por tipo
 * cambian con cada alta o anulación).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiEgresos from './api'
import type { FiltrosEgresos } from './tipos'

export const clavesEgresos = {
  listado: (filtros: FiltrosEgresos) => ['egresos', filtros] as const,
  tipos: ['tipos-comprobante'] as const,
  conceptos: ['conceptos-egreso'] as const,
  comprobantes: (q: string) => ['comprobantes', q] as const,
}

function useInvalidacion() {
  const cliente = useQueryClient()
  return () => {
    void cliente.invalidateQueries({ queryKey: ['egresos'] })
    void cliente.invalidateQueries({ queryKey: ['comprobantes'] })
  }
}

// --------------------------------------------------------------- consultas

export function useEgresos(filtros: FiltrosEgresos) {
  return useQuery({
    queryKey: clavesEgresos.listado(filtros),
    queryFn: () => apiEgresos.listarEgresos(filtros),
  })
}

export function useTiposComprobante() {
  return useQuery({
    queryKey: clavesEgresos.tipos,
    queryFn: apiEgresos.listarTiposComprobante,
  })
}

export function useConceptosEgreso() {
  return useQuery({
    queryKey: clavesEgresos.conceptos,
    queryFn: apiEgresos.listarConceptosEgreso,
  })
}

export function useComprobantes(q: string) {
  return useQuery({
    queryKey: clavesEgresos.comprobantes(q),
    queryFn: () => apiEgresos.listarComprobantes(q || undefined),
  })
}

// -------------------------------------------------------------- mutaciones

export function useCrearEgreso() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiEgresos.crearEgreso,
    onSuccess: refrescar,
  })
}

export function useAnularEgreso() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: ({ idEgreso, motivo }: { idEgreso: number; motivo: string }) =>
      apiEgresos.anularEgreso(idEgreso, motivo),
    onSuccess: refrescar,
  })
}
