/** Contratos de la API de mora y estado de cuenta (CU-04), espejo de los schemas. */

import type { Persona } from '../abonados/tipos'

export type EstadoMora = 'CORTADA' | 'MOROSO' | 'AL_DIA'

/** Conexión con deuda: lo que muestra el listado de morosos (CU-04 paso 4). */
export interface MorosoFila {
  id_pegue: number
  clave: string | null
  titular: Persona | null
  ubicacion: string | null
  estado: EstadoMora
  meses_vencidos: number
  monto_adeudado: string
}

export interface MorosoListado {
  items: MorosoFila[]
  total: number
  total_adeudado: string
  total_morosos: number
  /** Meses vencidos que vuelven moroso a un abonado (D-049). */
  umbral_meses: number
  /** Período en curso usado para calcular la mora, legible. */
  periodo_actual: string
}

export interface FiltrosMorosos {
  estado?: string
  id_lugar?: number
  min_meses_vencidos?: number
  pagina?: number
  por_pagina?: number
}

export interface TitularEstadoCuenta {
  persona: Persona
  fecha_inicio: string
  fecha_fin: string | null
  vigente: boolean
  motivo: string | null
}

export interface TareaEstadoCuenta {
  descripcion: string
  valor_equivalente: string
  fecha: string
}

export interface CorteEstadoCuenta {
  fecha_corte: string
  motivo: string | null
  fecha_reconexion: string | null
}

export type EstadoMes = 'PAGADA' | 'PENDIENTE' | 'SIN_GENERAR'

/** Casilla de la cuadrícula del Libro de Recaudaciones (CU-04 1a). */
export interface MesEstadoCuenta {
  mes: number
  estado: EstadoMes
  monto: string | null
  fecha_pago: string | null
  numero_recibo: number | null
  anulado: boolean
}

export interface ResumenEstadoCuenta {
  pagado_en_anio: string
  pendiente_en_anio: string
  adeudado_total: string
  meses_vencidos: number
  generado_hasta: string | null
  ultimo_mes_pagado: { anio: number; mes: number } | null
}

export interface EstadoCuenta {
  id_pegue: number
  clave: string | null
  anio: number
  estado: EstadoMora
  cortada: boolean
  ubicacion: string | null
  num_personas: number | null
  costo_conexion: string
  saldo_conexion: string
  tareas: TareaEstadoCuenta[]
  titulares: TitularEstadoCuenta[]
  cortes: CorteEstadoCuenta[]
  meses: MesEstadoCuenta[]
  resumen: ResumenEstadoCuenta
  umbral_meses: number
}
