/** Utilidades de presentación de la sección de cobros (montos, meses y WhatsApp). */

import { dispararDescarga } from '../../lib/descargas'
import { obtenerPdfRecibo } from './api'

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const

export function nombreMes(mes: number): string {
  return MESES[mes - 1] ?? String(mes)
}

/** Monto en lempiras con dos decimales y separador de miles (HNL). */
export function formatoMonto(valor: string | number): string {
  const n = typeof valor === 'string' ? Number(valor) : valor
  if (Number.isNaN(n)) return `L ${valor}`
  return `L ${n.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Periodo legible: «octubre de 2026». */
export function formatoPeriodo(anio: number, mes: number): string {
  return `${nombreMes(mes)} de ${anio}`
}

/** Convierte una fecha ISO (`YYYY-MM-DD` o con hora) a formato `DD/MM/YYYY`. */
export function formatoFechaDMY(fecha: string): string {
  const parte = fecha.slice(0, 10)
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parte)
  if (!coincidencia) return fecha
  const [, anio, mes, dia] = coincidencia
  return `${dia}/${mes}/${anio}`
}

/**
 * Normaliza un número telefónico de Honduras para enlaces de WhatsApp:
 * elimina espacios, guiones y caracteres no numéricos, y antepone `504`
 * cuando tiene exactamente 8 dígitos (ej. `8293-7920` -> `50482937920`).
 */
export function normalizarTelefonoHN(tel: string): string {
  const digitos = tel.replace(/\D/g, '')
  if (digitos.length === 8) return `504${digitos}`
  return digitos
}

/** Construye el mensaje prellenado de comprobante de pago para WhatsApp. */
export function construirMensajeWhatsAppRecibo(params: {
  nombreJunta?: string
  nombreTitular: string
  numeroRecibo: number
  fechaEmision?: string
  monto: string | number
  detalleConcepto: string
  codigoVerificacion?: string | null
}): string {
  const junta = params.nombreJunta || 'Junta de Agua Aldea Guadalajara'
  const numeroFmt = String(params.numeroRecibo).padStart(6, '0')
  const lineas = [
    `*${junta}*`,
    'Comprobante de pago',
    '',
    `Titular: ${params.nombreTitular}`,
    `Recibo No.: ${numeroFmt}`,
  ]
  if (params.fechaEmision) {
    lineas.push(`Fecha: ${params.fechaEmision}`)
  }
  lineas.push(
    `Monto total: ${formatoMonto(params.monto)}`,
    `Concepto: ${params.detalleConcepto}`,
  )
  if (params.codigoVerificacion) {
    lineas.push('', `Verificar: https://sgaf-agua.duckdns.org/verificar/${params.codigoVerificacion}`)
  }
  lineas.push('', 'Conserve este mensaje como comprobante.')
  return lineas.join('\n')
}

/** Abre WhatsApp Web o la app con el mensaje prellenado (sin costo de API). */
export function abrirWhatsAppRecibo(mensaje: string, telefono?: string | null): void {
  const texto = encodeURIComponent(mensaje)
  const normalizado = telefono ? normalizarTelefonoHN(telefono) : ''
  const url = normalizado
    ? `https://wa.me/${normalizado}?text=${texto}`
    : `https://wa.me/?text=${texto}`
  window.open(url, '_blank', 'noopener,noreferrer')
}

/**
 * Descarga el PDF del recibo y lo comparte mediante la Web Share API cuando
 * el navegador lo soporta; de lo contrario, dispara una descarga normal.
 */
export async function compartirODescargarPdfRecibo(
  idRecibo: number,
  numero: number,
): Promise<void> {
  const numeroFmt = String(numero).padStart(6, '0')
  const nombreArchivo = `recibo-${numeroFmt}.pdf`
  const { blob } = await obtenerPdfRecibo(idRecibo, numero)
  const archivo = new File([blob], nombreArchivo, { type: 'application/pdf' })

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [archivo] })
  ) {
    try {
      await navigator.share({
        files: [archivo],
        title: `Recibo No. ${numeroFmt}`,
      })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      // Si falla el compartido nativo, se descarga como respaldo.
    }
  }

  dispararDescarga(blob, nombreArchivo)
}
