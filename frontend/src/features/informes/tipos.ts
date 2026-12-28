/** Tipos de informes y exportaciones (Fase 10: RF-11…RF-14). */

import type { MovimientosPeriodo, ResumenAbonados } from '../contabilidad/tipos'

export interface TotalConcepto {
  id_concepto: number
  concepto: string
  monto: string
  cantidad: number
}

/** Tablero de Inicio: mes en curso y estado de abonados (RF-12). */
export interface ResumenInicio {
  periodo: string
  ingresos: MovimientosPeriodo
  egresos: MovimientosPeriodo
  saldo_inicial: string | null
  saldo_final: string | null
  abonados: ResumenAbonados
}

/** Informe Financiero General del período (RF-12). */
export interface InformeFinanciero {
  anio: number
  mes: number
  periodo: string
  estado: 'ABIERTO' | 'CERRADO'
  cerrado_en: string | null
  notas_aclaratorias: string | null
  saldo_inicial: string | null
  saldo_final: string | null
  ingresos: MovimientosPeriodo
  ingresos_por_concepto: TotalConcepto[]
  egresos: MovimientosPeriodo
  egresos_por_concepto: TotalConcepto[]
  abonados: ResumenAbonados
}

/** Vista previa de la conciliación de talonarios (CU-05 2f, RF-14). */
export interface ConciliacionPreview {
  fecha_desde: string
  fecha_hasta: string
  total_sistema: string
  vigentes_cantidad: number
  anulados_cantidad: number
  anulados_monto: string
  numeros_faltantes: number[]
  ultima_conciliacion: string | null
}

export interface Conciliacion {
  id_conciliacion: number
  fecha_desde: string
  fecha_hasta: string
  total_sistema: string
  total_talonarios: string
  diferencia: string
  observaciones: string | null
  creado_en: string
}

export interface ConciliacionListado {
  items: Conciliacion[]
  total: number
}

export interface DatosConciliacion {
  fecha_desde: string
  fecha_hasta: string
  total_talonarios: string
  observaciones?: string
}

export interface FiltrosRegularizaciones {
  estado?: 'ACTIVA' | 'ANULADA' | ''
  fecha_desde?: string
  fecha_hasta?: string
}

export interface RegularizacionReporteFila {
  id: number
  id_pegue: number
  titular_nombre: string | null
  periodo_desde: string
  periodo_hasta: string
  meses_cubiertos: number
  monto_estimado: string
  referencia_documento: string
  fecha_documento: string
  motivo: string
  estado: 'ACTIVA' | 'ANULADA'
  creado_en: string
  anulado_en: string | null
  motivo_anulacion: string | null
}

export interface RegularizacionesReporte {
  items: RegularizacionReporteFila[]
  total_registros: number
  total_activos: number
  total_meses_cubiertos: number
  monto_estimado_total: string
}
