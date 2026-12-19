/**
 * Hooks de datos de cobros con TanStack Query: una consulta por recurso y
 * mutaciones que invalidan las claves afectadas (vista de cobro, recibos,
 * tarifas y la ficha de la conexión, que muestra el saldo).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiCobros from './api'
import type { FiltrosRecibos } from './tipos'

export const clavesCobros = {
  tarifas: ['tarifas'] as const,
  conceptos: ['conceptos'] as const,
  cobro: (id: number) => ['cobro', id] as const,
  recibos: (filtros: FiltrosRecibos) => ['recibos', filtros] as const,
}

// --------------------------------------------------------------- consultas

export function useTarifas() {
  return useQuery({ queryKey: clavesCobros.tarifas, queryFn: apiCobros.listarTarifas })
}

export function useConceptos() {
  return useQuery({ queryKey: clavesCobros.conceptos, queryFn: apiCobros.listarConceptos })
}

export function useCobro(idPegue: number) {
  return useQuery({
    queryKey: clavesCobros.cobro(idPegue),
    queryFn: () => apiCobros.verCobro(idPegue),
    enabled: Number.isFinite(idPegue) && idPegue > 0,
  })
}

export function useRecibos(filtros: FiltrosRecibos) {
  return useQuery({
    queryKey: clavesCobros.recibos(filtros),
    queryFn: () => apiCobros.buscarRecibos(filtros),
  })
}

// -------------------------------------------------------------- mutaciones

function useInvalidacion() {
  const cliente = useQueryClient()
  return () => {
    void cliente.invalidateQueries({ queryKey: ['cobro'] })
    void cliente.invalidateQueries({ queryKey: ['recibos'] })
    void cliente.invalidateQueries({ queryKey: ['tarifas'] })
    void cliente.invalidateQueries({ queryKey: ['conexion'] })
    void cliente.invalidateQueries({ queryKey: ['conexiones'] })
    void cliente.invalidateQueries({ queryKey: ['abonados'] })
    void cliente.invalidateQueries({ queryKey: ['morosos'] })
    void cliente.invalidateQueries({ queryKey: ['estado-cuenta'] })
  }
}

export function useCrearTarifa() {
  const refrescar = useInvalidacion()
  return useMutation({ mutationFn: apiCobros.crearTarifa, onSuccess: refrescar })
}

export function usePreviewGenerar() {
  return useMutation({ mutationFn: apiCobros.previewGenerar })
}

export function useGenerarMensualidades() {
  const refrescar = useInvalidacion()
  return useMutation({ mutationFn: apiCobros.generarMensualidades, onSuccess: refrescar })
}

export function usePreviewCobro() {
  return useMutation({ mutationFn: apiCobros.previewCobro })
}

export function useCobrar() {
  const refrescar = useInvalidacion()
  return useMutation({ mutationFn: apiCobros.cobrar, onSuccess: refrescar })
}

export function useCobrarConexion() {
  const refrescar = useInvalidacion()
  return useMutation({ mutationFn: apiCobros.cobrarConexion, onSuccess: refrescar })
}

export function useRegistrarTarea(idPegue: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiCobros.registrarTarea(idPegue, datos),
    onSuccess: refrescar,
  })
}

export function useReintentarArchivo() {
  const refrescar = useInvalidacion()
  return useMutation({ mutationFn: apiCobros.reintentarArchivo, onSuccess: refrescar })
}

export function useAnularIngreso() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: ({ idIngreso, datos }: { idIngreso: number; datos: unknown }) =>
      apiCobros.anularIngreso(idIngreso, datos),
    onSuccess: refrescar,
  })
}
