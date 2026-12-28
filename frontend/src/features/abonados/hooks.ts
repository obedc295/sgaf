/**
 * Hooks de datos del padrón con TanStack Query: una consulta por recurso y
 * mutaciones que invalidan las claves afectadas para refrescar la vista.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiPadron from './api'
import type { FiltrosPadron, RegularizacionHistoricaEntrada } from './tipos'

export const clavesPadron = {
  abonados: (filtros: FiltrosPadron) => ['abonados', filtros] as const,
  abonado: (id: number) => ['abonado', id] as const,
  conexiones: (filtros: FiltrosPadron) => ['conexiones', filtros] as const,
  conexion: (id: number) => ['conexion', id] as const,
  regularizaciones: (id: number) => ['regularizaciones', id] as const,
  lugares: ['lugares'] as const,
  estados: ['estados-conexion'] as const,
  personas: (q: string) => ['personas', q] as const,
}

// --------------------------------------------------------------- consultas

export function useAbonados(filtros: FiltrosPadron) {
  return useQuery({
    queryKey: clavesPadron.abonados(filtros),
    queryFn: () => apiPadron.listarAbonados(filtros),
  })
}

export function useAbonado(idPersona: number) {
  return useQuery({
    queryKey: clavesPadron.abonado(idPersona),
    queryFn: () => apiPadron.verAbonado(idPersona),
    enabled: Number.isFinite(idPersona),
  })
}

export function useConexiones(filtros: FiltrosPadron) {
  return useQuery({
    queryKey: clavesPadron.conexiones(filtros),
    queryFn: () => apiPadron.listarConexiones(filtros),
  })
}

export function useConexion(idPegue: number) {
  return useQuery({
    queryKey: clavesPadron.conexion(idPegue),
    queryFn: () => apiPadron.verConexion(idPegue),
    enabled: Number.isFinite(idPegue),
  })
}

export function useRegularizaciones(idPegue: number) {
  return useQuery({
    queryKey: clavesPadron.regularizaciones(idPegue),
    queryFn: () => apiPadron.listarRegularizaciones(idPegue),
    enabled: Number.isFinite(idPegue),
  })
}

export function useLugares() {
  return useQuery({
    queryKey: clavesPadron.lugares,
    queryFn: apiPadron.listarLugares,
  })
}

export function useEstadosConexion() {
  return useQuery({
    queryKey: clavesPadron.estados,
    queryFn: apiPadron.listarEstadosConexion,
  })
}

export function usePersonas(q: string, activo = true) {
  return useQuery({
    queryKey: clavesPadron.personas(q),
    queryFn: () => apiPadron.buscarPersonas(q),
    enabled: activo,
  })
}

// -------------------------------------------------------------- mutaciones

function useInvalidacion() {
  const cliente = useQueryClient()
  return () => {
    void cliente.invalidateQueries({ queryKey: ['abonados'] })
    void cliente.invalidateQueries({ queryKey: ['abonado'] })
    void cliente.invalidateQueries({ queryKey: ['conexiones'] })
    void cliente.invalidateQueries({ queryKey: ['conexion'] })
    void cliente.invalidateQueries({ queryKey: ['personas'] })
    void cliente.invalidateQueries({ queryKey: ['lugares'] })
  }
}

export function useCrearAbonado() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiPadron.crearAbonado,
    onSuccess: refrescar,
  })
}

export function useModificarAbonado(idPersona: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiPadron.modificarAbonado(idPersona, datos),
    onSuccess: refrescar,
  })
}

export function useCrearConexion() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiPadron.crearConexion,
    onSuccess: refrescar,
  })
}

export function useModificarConexion(idPegue: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiPadron.modificarConexion(idPegue, datos),
    onSuccess: refrescar,
  })
}

export function useCambiarTitular(idPegue: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiPadron.cambiarTitular(idPegue, datos),
    onSuccess: refrescar,
  })
}

export function useRegistrarCorte(idPegue: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiPadron.registrarCorte(idPegue, datos),
    onSuccess: refrescar,
  })
}

export function useRegistrarReconexion(idPegue: number) {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: (datos: unknown) => apiPadron.registrarReconexion(idPegue, datos),
    onSuccess: refrescar,
  })
}

export function useCrearLugar() {
  const refrescar = useInvalidacion()
  return useMutation({
    mutationFn: apiPadron.crearLugar,
    onSuccess: refrescar,
  })
}

export function useCrearRegularizacion(idPegue: number) {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (datos: RegularizacionHistoricaEntrada) =>
      apiPadron.crearRegularizacion(idPegue, datos),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesPadron.conexion(idPegue) })
      void cliente.invalidateQueries({ queryKey: clavesPadron.regularizaciones(idPegue) })
      void cliente.invalidateQueries({ queryKey: ['morosos'] })
      void cliente.invalidateQueries({ queryKey: ['estado-cuenta'] })
      void cliente.invalidateQueries({ queryKey: ['conexiones-estado'] })
      void cliente.invalidateQueries({ queryKey: ['regularizaciones-reporte'] })
    },
  })
}

export function useAnularRegularizacion(idPegue: number) {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: ({ idRegularizacion, motivo }: { idRegularizacion: number; motivo: string }) =>
      apiPadron.anularRegularizacion(idPegue, idRegularizacion, motivo),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesPadron.conexion(idPegue) })
      void cliente.invalidateQueries({ queryKey: clavesPadron.regularizaciones(idPegue) })
      void cliente.invalidateQueries({ queryKey: ['morosos'] })
      void cliente.invalidateQueries({ queryKey: ['estado-cuenta'] })
      void cliente.invalidateQueries({ queryKey: ['conexiones-estado'] })
      void cliente.invalidateQueries({ queryKey: ['regularizaciones-reporte'] })
    },
  })
}
