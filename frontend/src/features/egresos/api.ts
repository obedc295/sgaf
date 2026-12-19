/**
 * Acceso HTTP a egresos y comprobantes (CU-05): una función por endpoint.
 * Solo traduce parámetros a URLs y delega en el cliente `lib/api` (token y
 * errores); la subida y descarga de adjuntos usan `fetch` con la sesión
 * porque necesitan multipart o una cabecera de autorización (D-021).
 */

import { api, ErrorApi } from '../../lib/api'
import { leerSesion } from '../../lib/sesion'
import type {
  AnulacionEgresoSalida,
  ArchivoComprobante,
  ComprobanteListado,
  Egreso,
  FiltrosEgresos,
  ListadoEgresos,
  TipoComprobante,
} from './tipos'
import type { Concepto } from '../cobros/tipos'

function consulta(filtros: FiltrosEgresos): string {
  const p = new URLSearchParams()
  if (filtros.fecha_desde) p.set('fecha_desde', filtros.fecha_desde)
  if (filtros.fecha_hasta) p.set('fecha_hasta', filtros.fecha_hasta)
  if (filtros.id_concepto) p.set('id_concepto', String(filtros.id_concepto))
  if (filtros.proveedor) p.set('proveedor', filtros.proveedor)
  if (filtros.id_comprobante) p.set('id_comprobante', String(filtros.id_comprobante))
  if (filtros.pagina) p.set('pagina', String(filtros.pagina))
  if (filtros.por_pagina) p.set('por_pagina', String(filtros.por_pagina))
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

// ------------------------------------------------------------- catálogos

export function listarTiposComprobante(): Promise<TipoComprobante[]> {
  return api<TipoComprobante[]>('/api/v1/comprobantes/tipos')
}

export function listarConceptosEgreso(): Promise<Concepto[]> {
  return api<Concepto[]>('/api/v1/egresos/conceptos')
}

export function listarComprobantes(q?: string): Promise<ComprobanteListado> {
  const p = q ? `?q=${encodeURIComponent(q)}` : ''
  return api<ComprobanteListado>(`/api/v1/comprobantes${p}`)
}

// --------------------------------------------------------------- egresos

export function listarEgresos(filtros: FiltrosEgresos): Promise<ListadoEgresos> {
  return api<ListadoEgresos>(`/api/v1/egresos${consulta(filtros)}`)
}

export function crearEgreso(datos: unknown): Promise<Egreso> {
  return api<Egreso>('/api/v1/egresos', { metodo: 'POST', cuerpo: datos })
}

export function anularEgreso(idEgreso: number, motivo: string): Promise<AnulacionEgresoSalida> {
  return api<AnulacionEgresoSalida>(`/api/v1/egresos/${idEgreso}/anular`, {
    metodo: 'POST',
    cuerpo: { motivo },
  })
}

// -------------------------------------------------------------- adjuntos

/** Sube el archivo del comprobante en multipart con la sesión vigente. */
export async function subirArchivoComprobante(
  idComprobante: number,
  archivo: File,
): Promise<ArchivoComprobante> {
  const token = leerSesion()?.token
  const cuerpo = new FormData()
  cuerpo.append('archivo', archivo)
  let respuesta: Response
  try {
    respuesta = await fetch(`/api/v1/comprobantes/${idComprobante}/archivo`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: cuerpo,
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, await detalleError(respuesta))
  }
  return (await respuesta.json()) as ArchivoComprobante
}

/** Descarga el adjunto del comprobante (privado, verifica junta). */
export async function descargarArchivoComprobante(idComprobante: number): Promise<void> {
  const token = leerSesion()?.token
  let respuesta: Response
  try {
    respuesta = await fetch(`/api/v1/comprobantes/${idComprobante}/archivo`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, await detalleError(respuesta))
  }
  const blob = await respuesta.blob()
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ??
    `comprobante_${idComprobante}`
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}

async function detalleError(respuesta: Response): Promise<string> {
  try {
    const datos = (await respuesta.json()) as { detail?: unknown }
    if (datos?.detail) return String(datos.detail)
  } catch {
    // sin cuerpo JSON: se conserva el mensaje genérico
  }
  return `Error del servidor (${respuesta.status})`
}
