/**
 * Acceso HTTP a cobros y recibos (CU-03): una función por endpoint. Solo
 * traduce parámetros a URLs y delega en el cliente `lib/api` (token y
 * errores); la descarga del PDF usa `lib/descargas` (blob autenticado).
 */

import { api } from '../../lib/api'
import { descargarArchivo, obtenerBlobArchivo } from '../../lib/descargas'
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
 * Descarga el PDF del recibo (ver `lib/descargas`: blob con la sesión y
 * nombre del `Content-Disposition`).
 */
export function descargarRecibo(idRecibo: number): Promise<void> {
  return descargarArchivo(`/api/v1/recibos/${idRecibo}/archivo`, `recibo_${idRecibo}.pdf`)
}

/** Obtiene el blob del PDF del recibo (para compartir vía Web Share API o descargar). */
export function obtenerPdfRecibo(
  idRecibo: number,
  numero?: number,
): Promise<{ blob: Blob; nombre: string }> {
  const etiqueta = numero !== undefined ? String(numero).padStart(6, '0') : String(idRecibo)
  return obtenerBlobArchivo(`/api/v1/recibos/${idRecibo}/archivo`, `recibo-${etiqueta}.pdf`)
}
