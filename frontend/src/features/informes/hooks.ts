/**
 * Hooks de informes con TanStack Query: el resumen del tablero y el
 * informe del período se leen por separado (Inicio vs. informes); la
 * conciliación se invalida al registrar una nueva para refrescar el
 * listado y la vista previa.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiInformes from './api'

export const clavesInformes = {
  resumen: ['informe-resumen'] as const,
  financiero: (anio: number, mes: number) => ['informe-financiero', anio, mes] as const,
  conciliaciones: ['conciliaciones'] as const,
  conciliacionPreview: ['conciliacion-preview'] as const,
}

export function useResumenInicio() {
  return useQuery({
    queryKey: clavesInformes.resumen,
    queryFn: apiInformes.resumenInicio,
  })
}

export function useInformeFinanciero(anio: number, mes: number | null) {
  return useQuery({
    queryKey: clavesInformes.financiero(anio, mes ?? 0),
    queryFn: () => apiInformes.informeFinanciero(anio, mes as number),
    enabled: mes !== null && mes >= 1 && mes <= 12,
  })
}

export function useConciliaciones() {
  return useQuery({
    queryKey: clavesInformes.conciliaciones,
    queryFn: apiInformes.listarConciliaciones,
  })
}

export function usePreviewConciliacion() {
  return useQuery({
    queryKey: clavesInformes.conciliacionPreview,
    queryFn: () => apiInformes.previewConciliacion(),
  })
}

export function useCrearConciliacion() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: apiInformes.crearConciliacion,
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesInformes.conciliaciones })
      void cliente.invalidateQueries({ queryKey: clavesInformes.conciliacionPreview })
    },
  })
}
