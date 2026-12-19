/**
 * Acceso HTTP a mora y estado de cuenta (CU-04): una función por endpoint.
 * Solo traduce parámetros a URLs y delega en el cliente `lib/api` (token y
 * errores); ningún monto viaja calculado por el navegador.
 */

import { api } from '../../lib/api'
import type { ListadoConexiones } from '../abonados/tipos'
import type { EstadoCuenta, FiltrosMorosos, MorosoListado } from './tipos'

function consultaMorosos(filtros: FiltrosMorosos): string {
  const p = new URLSearchParams()
  if (filtros.estado) p.set('estado', filtros.estado)
  if (filtros.id_lugar) p.set('id_lugar', String(filtros.id_lugar))
  if (filtros.min_meses_vencidos !== undefined)
    p.set('min_meses_vencidos', String(filtros.min_meses_vencidos))
  if (filtros.pagina) p.set('pagina', String(filtros.pagina))
  if (filtros.por_pagina) p.set('por_pagina', String(filtros.por_pagina))
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

export function listarMorosos(filtros: FiltrosMorosos): Promise<MorosoListado> {
  return api<MorosoListado>(`/api/v1/morosos${consultaMorosos(filtros)}`)
}

export function verEstadoCuenta(idPegue: number, anio?: number): Promise<EstadoCuenta> {
  const p = new URLSearchParams({ id_pegue: String(idPegue) })
  if (anio !== undefined) p.set('anio', String(anio))
  return api<EstadoCuenta>(`/api/v1/estado-cuenta?${p.toString()}`)
}

/** Búsqueda de conexión para abrir su estado de cuenta (R3). */
export function buscarConexionesEstado(q: string): Promise<ListadoConexiones> {
  const p = new URLSearchParams({ por_pagina: '10' })
  if (q) p.set('q', q)
  return api<ListadoConexiones>(`/api/v1/estado-cuenta/conexiones?${p.toString()}`)
}
