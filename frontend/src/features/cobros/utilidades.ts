/** Utilidades de presentación de la sección de cobros (montos y meses). */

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
