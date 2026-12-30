/** Tipos de contabilidad (CU-05 2d–2e): control mensual y cierres. */

export interface MovimientosPeriodo {
  vigentes_cantidad: number
  vigentes_monto: string
  anulados_cantidad: number
  anulados_monto: string
}

/** Fila del Control de Ingresos y Egresos (RF-11), numerada por el servidor. */
export interface MovimientoControl {
  numero: number
  fecha: string
  tipo: 'INGRESO' | 'EGRESO'
  descripcion: string
  monto: string
  anulado: boolean
  referencia: string | null
}

export interface ResumenAbonados {
  total_conexiones: number
  al_dia: number
  moroso: number
  cortada: number
  monto_adeudado: string
}

export interface ControlMensual {
  anio: number
  mes: number
  periodo: string
  estado: 'ABIERTO' | 'CERRADO'
  saldo_inicial: string | null
  ingresos: MovimientosPeriodo
  egresos: MovimientosPeriodo
  saldo_final: string | null
  cerrado_en: string | null
  notas_aclaratorias: string | null
  abonados: ResumenAbonados
  movimientos: MovimientoControl[]
  contabilidad_inicio_anio?: number | null
  contabilidad_inicio_mes?: number | null
  es_previo_inicio?: boolean
  es_primer_periodo?: boolean
  puede_editar_saldo_inicial?: boolean
  puede_cambiar_inicio?: boolean
  mes_finalizado?: boolean
  mes_anterior_cerrado?: boolean
  mes_anterior_periodo?: string | null
  motivo_bloqueo_cierre?: string | null
  puede_reabrir?: boolean
  motivo_bloqueo_reapertura?: string | null
}

export interface EstadoMes {
  anio: number
  mes: number
  estado: 'ABIERTO' | 'CERRADO'
  cerrado_en: string | null
  es_previo_inicio?: boolean
}

export interface EstadosMeses {
  anio: number
  contabilidad_inicio_anio?: number | null
  contabilidad_inicio_mes?: number | null
  puede_cambiar_inicio?: boolean
  meses: EstadoMes[]
}

export interface CierreSalida {
  id_cierre: number
  anio: number
  mes: number
  saldo_inicial: string
  saldo_final: string
  notas_aclaratorias: string | null
  cerrado_en: string
  trasladado_a: string | null
}

export interface SaldoInicial {
  anio: number
  mes: number
  saldo: string
}

export interface DatosCierre {
  anio: number
  mes: number
  notas_aclaratorias?: string
}

export interface DatosReapertura {
  anio: number
  mes: number
  motivo: string
}

export interface ReaperturaSalida {
  id_cierre: number
  anio: number
  mes: number
  periodo: string
  estado: 'ABIERTO'
  saldo_final_anterior: string | null
  motivo: string
}
