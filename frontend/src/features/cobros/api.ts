/**
 * Acceso HTTP a cobros y recibos (CU-03): una función por endpoint. Solo
 * traduce parámetros a URLs y delega en el cliente `lib/api` (token y
 * errores); la descarga del PDF usa `fetch` con la sesión porque necesita
 * la cabecera de autorización.
 */

import { api, ErrorApi } from '../../lib/api'
import { leerSesion } from '../../lib/sesion'
import type {
  AnulacionSalida,
  ArchivoRecibo,
  CobroConexionVista,
  CobroPreview,
  CobroResultado,
  Concepto,
  FiltrosRecibos,
  GeneracionPreview,
  GeneracionResultado,
  ReciboDetalle,
  ReciboListado,
  Tarifa,
} from './tipos'

// ------------------------------------------------------------------ tarifas

export function listarTarifas(): Promise<Tarifa[]> {
  return api<Tarifa[]>('/api/v1/tarifas')
}

export function crearTarifa(datos: unknown): Promise<Tarifa> {
  return api<Tarifa>('/api/v1/tarifas', { metodo: 'POST', cuerpo: datos })
}

export function listarConceptos(): Promise<Concepto[]> {
  return api<Concepto[]>('/api/v1/conceptos')
}

// ------------------------------------------------------- mensualidades (2a)

export function previewGenerar(datos: unknown): Promise<GeneracionPreview> {
  return api<GeneracionPreview>('/api/v1/mensualidades/generar/preview', {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function generarMensualidades(datos: unknown): Promise<GeneracionResultado> {
  return api<GeneracionResultado>('/api/v1/mensualidades/generar', { metodo: 'POST', cuerpo: datos })
}

// ------------------------------------------------------------------- cobro

export function verCobro(idPegue: number): Promise<CobroConexionVista> {
  return api<CobroConexionVista>(`/api/v1/cobros/pendientes?id_pegue=${idPegue}`)
}

export function previewCobro(datos: unknown): Promise<CobroPreview> {
  return api<CobroPreview>('/api/v1/cobros/preview', { metodo: 'POST', cuerpo: datos })
}

export function cobrar(datos: unknown): Promise<CobroResultado> {
  return api<CobroResultado>('/api/v1/cobros', { metodo: 'POST', cuerpo: datos })
}

export function cobrarConexion(datos: unknown): Promise<CobroResultado> {
  return api<CobroResultado>('/api/v1/cobros/conexion', { metodo: 'POST', cuerpo: datos })
}

export function registrarTarea(idPegue: number, datos: unknown): Promise<unknown> {
  return api<unknown>(`/api/v1/conexiones/${idPegue}/tareas`, { metodo: 'POST', cuerpo: datos })
}

/**
 * Anula un ingreso registrado por error (CU-03 2d): no borra nada, solo
 * marca el ingreso y devuelve las mensualidades a pendientes.
 */
export function anularIngreso(idIngreso: number, datos: unknown): Promise<AnulacionSalida> {
  return api<AnulacionSalida>(`/api/v1/ingresos/${idIngreso}/anular`, {
    metodo: 'POST',
    cuerpo: datos,
  })
}

// ----------------------------------------------------------------- recibos

function consultaRecibos(filtros: FiltrosRecibos): string {
  const p = new URLSearchParams()
  if (filtros.q) p.set('q', filtros.q)
  if (filtros.fecha) p.set('fecha', filtros.fecha)
  if (filtros.pagina) p.set('pagina', String(filtros.pagina))
  if (filtros.por_pagina) p.set('por_pagina', String(filtros.por_pagina))
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

export function buscarRecibos(filtros: FiltrosRecibos): Promise<ReciboListado> {
  return api<ReciboListado>(`/api/v1/recibos${consultaRecibos(filtros)}`)
}

export function verRecibo(idRecibo: number): Promise<ReciboDetalle> {
  return api<ReciboDetalle>(`/api/v1/recibos/${idRecibo}`)
}

export function reintentarArchivo(idRecibo: number): Promise<ArchivoRecibo> {
  return api<ArchivoRecibo>(`/api/v1/recibos/${idRecibo}/archivo`, { metodo: 'POST' })
}

/**
 * Descarga el PDF del recibo: el endpoint exige autorización, así que se
 * trae el archivo como blob y se dispara la descarga en el navegador.
 */
export async function descargarRecibo(idRecibo: number): Promise<void> {
  const token = leerSesion()?.token
  let respuesta: Response
  try {
    respuesta = await fetch(`/api/v1/recibos/${idRecibo}/archivo`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }
  if (!respuesta.ok) {
    let detalle = `Error del servidor (${respuesta.status})`
    try {
      const datos = (await respuesta.json()) as { detail?: unknown }
      if (datos?.detail) detalle = String(datos.detail)
    } catch {
      // sin cuerpo JSON: se conserva el mensaje genérico
    }
    throw new ErrorApi(respuesta.status, detalle)
  }
  const blob = await respuesta.blob()
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ??
    `recibo_${idRecibo}.pdf`
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}
