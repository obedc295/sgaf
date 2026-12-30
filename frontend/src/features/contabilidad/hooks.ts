/**
 * Hooks de datos de contabilidad con TanStack Query: el control mensual y
 * el estado de los meses se invalidan juntos al guardar un saldo inicial
 * o al cerrar un período (el traslado crea el mes siguiente).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiContabilidad from './api'
import type { DatosCierre, DatosReapertura, SaldoInicial } from './tipos'

export const clavesContabilidad = {
  meses: (anio: number) => ['estados-meses', anio] as const,
  control: (anio: number, mes: number) => ['control-mensual', anio, mes] as const,
}

function useInvalidacion() {
  const cliente = useQueryClient()
  return () => {
    void cliente.invalidateQueries({ queryKey: ['estados-meses'] })
    void cliente.invalidateQueries({ queryKey: ['control-mensual'] })
  }
}

export function useEstadosMeses(anio: number) {
  return useQuery({
    queryKey: clavesContabilidad.meses(anio),
    queryFn: () => apiContabilidad.estadosMeses(anio),
  })
}

export function useControlMensual(anio: number, mes: number | null) {
  return useQuery({
    queryKey: clavesContabilidad.control(anio, mes ?? 0),
    queryFn: () => apiContabilidad.controlMensual(anio, mes as number),
    enabled: mes !== null && mes >= 1 && mes <= 12,
  })
}

export function useEstablecerSaldoInicial() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiContabilidad.establecerSaldoInicial,
    onSuccess: refrescar,
  })
}

export function useCambiarInicioContable() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiContabilidad.cambiarInicioContable,
    onSuccess: refrescar,
  })
}

export function useCerrarMes() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiContabilidad.cerrarMes,
    onSuccess: refrescar,
  })
}

export function useReabrirMes() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiContabilidad.reabrirMes,
    onSuccess: refrescar,
  })
}

export type { DatosCierre, DatosReapertura, SaldoInicial }
