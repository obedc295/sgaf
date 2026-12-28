/**
 * Acceso HTTP a informes y exportaciones (Fase 10: RF-11…RF-14): una
 * función por endpoint. Los totales los calcula el servidor (D-011); aquí
 * solo se traducen parámetros a URLs. Los PDF/CSV usan `lib/descargas`
 * porque el navegador necesita el Bearer de la sesión.
 */

import { api } from '../../lib/api'
import { descargarArchivo } from '../../lib/descargas'
import type {
  Conciliacion,
  ConciliacionListado,
  ConciliacionPreview,
  DatosConciliacion,
  FiltrosRegularizaciones,
  InformeFinanciero,
  RegularizacionesReporte,
  ResumenInicio,
} from './tipos'

export function resumenInicio(): Promise<ResumenInicio> {
  return api<ResumenInicio>('/api/v1/informes/resumen')
}

export function informeFinanciero(anio: number, mes: number): Promise<InformeFinanciero> {
  return api<InformeFinanciero>(`/api/v1/informes/financiero?anio=${anio}&mes=${mes}`)
}

// ------------------------------------------------------------ exportaciones

export function descargarInformeFinanciero(anio: number, mes: number): Promise<void> {
  return descargarArchivo(
    `/api/v1/informes/financiero/archivo?anio=${anio}&mes=${mes}`,
    `informe_financiero_${anio}-${String(mes).padStart(2, '0')}.pdf`,
  )
}

export function descargarControl(anio: number, mes: number): Promise<void> {
  return descargarArchivo(
    `/api/v1/informes/control/archivo?anio=${anio}&mes=${mes}`,
    `control_ingresos_egresos_${anio}-${String(mes).padStart(2, '0')}.pdf`,
  )
}

function consultaAbonados(filtros: Record<string, string | undefined>): string {
  const p = new URLSearchParams()
  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor) p.set(clave, valor)
  }
  const texto = p.toString()
  return texto ? `?${texto}` : ''
}

export function descargarAbonadosCsv(filtros: Record<string, string | undefined> = {}): Promise<void> {
  return descargarArchivo(
    `/api/v1/informes/abonados.csv${consultaAbonados(filtros)}`,
    'abonados.csv',
  )
}

export function descargarMorososCsv(filtros: Record<string, string | undefined> = {}): Promise<void> {
  return descargarArchivo(
    `/api/v1/informes/morosos.csv${consultaAbonados(filtros)}`,
    'morosos.csv',
  )
}

// ----------------------------------------------------------- conciliación

export function previewConciliacion(
  fechas?: { fecha_desde: string; fecha_hasta: string },
): Promise<ConciliacionPreview> {
  const p = new URLSearchParams()
  if (fechas) {
    p.set('fecha_desde', fechas.fecha_desde)
    p.set('fecha_hasta', fechas.fecha_hasta)
  }
  const texto = p.toString()
  return api<ConciliacionPreview>(`/api/v1/conciliaciones/preview${texto ? `?${texto}` : ''}`)
}

export function listarConciliaciones(): Promise<ConciliacionListado> {
  return api<ConciliacionListado>('/api/v1/conciliaciones')
}

export function crearConciliacion(datos: DatosConciliacion): Promise<Conciliacion> {
  return api<Conciliacion>('/api/v1/conciliaciones', { metodo: 'POST', cuerpo: datos })
}

// ---------------------------------------------- regularizaciones históricas

export function listarReporteRegularizaciones(
  filtros: FiltrosRegularizaciones = {},
): Promise<RegularizacionesReporte> {
  const p = new URLSearchParams()
  if (filtros.estado) p.set('estado', filtros.estado)
  if (filtros.fecha_desde) p.set('fecha_desde', filtros.fecha_desde)
  if (filtros.fecha_hasta) p.set('fecha_hasta', filtros.fecha_hasta)
  const texto = p.toString()
  return api<RegularizacionesReporte>(
    `/api/v1/contabilidad/regularizaciones${texto ? `?${texto}` : ''}`,
  )
}
