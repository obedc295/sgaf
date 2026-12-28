/**
 * Acceso HTTP al padrón (CU-02): una función por endpoint. Solo traduce
 * parámetros a URLs y delega en el cliente `lib/api` (token y errores).
 */

import { api } from '../../lib/api'
import type {
  AbonadoDetalle,
  AbonadoListado,
  ConexionDetalle,
  EstadoConexion,
  FiltrosPadron,
  ListadoConexiones,
  Lugar,
  PersonaListado,
  RegularizacionHistorica,
  RegularizacionHistoricaEntrada,
} from './tipos'

function consulta(filtros: FiltrosPadron): string {
  const p = new URLSearchParams()
  if (filtros.q) p.set('q', filtros.q)
  if (filtros.estado) p.set('estado', filtros.estado)
  if (filtros.id_lugar) p.set('id_lugar', String(filtros.id_lugar))
  if (filtros.sin_personas) p.set('sin_personas', 'true')
  if (filtros.cortado) p.set('cortado', 'true')
  if (filtros.pagina) p.set('pagina', String(filtros.pagina))
  if (filtros.por_pagina) p.set('por_pagina', String(filtros.por_pagina))
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

export function listarAbonados(filtros: FiltrosPadron): Promise<AbonadoListado> {
  return api<AbonadoListado>(`/api/v1/abonados${consulta(filtros)}`)
}

export function verAbonado(idPersona: number): Promise<AbonadoDetalle> {
  return api<AbonadoDetalle>(`/api/v1/abonados/${idPersona}`)
}

export function crearAbonado(datos: unknown): Promise<AbonadoDetalle> {
  return api<AbonadoDetalle>('/api/v1/abonados', { metodo: 'POST', cuerpo: datos })
}

export function modificarAbonado(
  idPersona: number,
  datos: unknown,
): Promise<AbonadoDetalle> {
  return api<AbonadoDetalle>(`/api/v1/abonados/${idPersona}`, { metodo: 'PATCH', cuerpo: datos })
}

export function listarConexiones(filtros: FiltrosPadron): Promise<ListadoConexiones> {
  return api<ListadoConexiones>(`/api/v1/conexiones${consulta(filtros)}`)
}

export function verConexion(idPegue: number): Promise<ConexionDetalle> {
  return api<ConexionDetalle>(`/api/v1/conexiones/${idPegue}`)
}

export function crearConexion(datos: unknown): Promise<ConexionDetalle> {
  return api<ConexionDetalle>('/api/v1/conexiones', { metodo: 'POST', cuerpo: datos })
}

export function modificarConexion(
  idPegue: number,
  datos: unknown,
): Promise<ConexionDetalle> {
  return api<ConexionDetalle>(`/api/v1/conexiones/${idPegue}`, { metodo: 'PATCH', cuerpo: datos })
}

export function cambiarTitular(idPegue: number, datos: unknown): Promise<ConexionDetalle> {
  return api<ConexionDetalle>(`/api/v1/conexiones/${idPegue}/titular`, {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function registrarCorte(idPegue: number, datos: unknown): Promise<ConexionDetalle> {
  return api<ConexionDetalle>(`/api/v1/conexiones/${idPegue}/corte`, {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function registrarReconexion(
  idPegue: number,
  datos: unknown,
): Promise<ConexionDetalle> {
  return api<ConexionDetalle>(`/api/v1/conexiones/${idPegue}/reconexion`, {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function listarLugares(): Promise<Lugar[]> {
  return api<Lugar[]>('/api/v1/lugares')
}

export function crearLugar(datos: unknown): Promise<Lugar> {
  return api<Lugar>('/api/v1/lugares', { metodo: 'POST', cuerpo: datos })
}

export function listarEstadosConexion(): Promise<EstadoConexion[]> {
  return api<EstadoConexion[]>('/api/v1/estados-conexion')
}

export function buscarPersonas(q: string): Promise<PersonaListado> {
  const p = q ? `?q=${encodeURIComponent(q)}` : ''
  return api<PersonaListado>(`/api/v1/personas${p}`)
}

export function listarRegularizaciones(idPegue: number): Promise<RegularizacionHistorica[]> {
  return api<RegularizacionHistorica[]>(`/api/v1/conexiones/${idPegue}/regularizaciones`)
}

export function crearRegularizacion(
  idPegue: number,
  datos: RegularizacionHistoricaEntrada,
): Promise<RegularizacionHistorica> {
  return api<RegularizacionHistorica>(`/api/v1/conexiones/${idPegue}/regularizaciones`, {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function anularRegularizacion(
  idPegue: number,
  idRegularizacion: number,
  motivo: string,
): Promise<RegularizacionHistorica> {
  return api<RegularizacionHistorica>(
    `/api/v1/conexiones/${idPegue}/regularizaciones/${idRegularizacion}/anular`,
    {
      metodo: 'POST',
      cuerpo: { motivo },
    },
  )
}
