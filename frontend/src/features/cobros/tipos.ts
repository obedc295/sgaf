/** Contratos de la API de cobros (CU-03), espejo de los schemas del backend. */

import type { Persona } from '../abonados/tipos'

export interface Tarifa {
  id_tarifa: number
  descripcion: string
  cargo_base: string
  valor_x_persona: string
  vigente_desde: string
  activa: boolean
}

export interface MensualidadPendiente {
  id_mensualidad: number
  anio: number
  mes: number
  monto: string
}

export interface PeriodoMonto {
  anio: number
  mes: number
  monto: string
}

/** Pantalla de cobro de una conexión (pendientes, saldo y tarifa). */
export interface CobroConexionVista {
  id_pegue: number
  estado: string
  cortada: boolean
  num_personas: number | null
  ubicacion: string | null
  costo_conexion: string
  saldo_conexion: string
  titular: Persona | null
  tarifa: Tarifa | null
  pendientes: MensualidadPendiente[]
  total_pendiente: string
  ultimo_mes_pagado: { anio: number; mes: number } | null
}

export interface CobroPreview {
  mensualidades: PeriodoMonto[]
  adelantados: PeriodoMonto[]
  total: string
}

export interface IngresoSalida {
  id_ingreso: number
  fecha: string
  monto: string
  concepto: string
  nombre_pagador: string
  id_pegue: number | null
  anulado: boolean
}

export interface ReciboDetalle {
  id_recibo: number
  id_ingreso: number
  numero: number
  fecha_emision: string
  nombre_pagador: string
  monto: string
  concepto: string
  id_pegue: number | null
  archivo_disponible: boolean
  anulado: boolean
  motivo_anulacion: string | null
  mensualidades: PeriodoMonto[]
  codigo_verificacion?: string | null
  titular_id_persona?: number | null
  titular_nombre?: string | null
  titular_telefono?: string | null
}

export interface CobroResultado {
  ingreso: IngresoSalida
  recibo: ReciboDetalle
  archivo_disponible: boolean
}

export interface ReciboFila {
  id_recibo: number
  id_ingreso: number
  numero: number
  fecha_emision: string
  nombre_pagador: string
  monto: string
  concepto: string
  archivo_disponible: boolean
  anulado: boolean
  motivo_anulacion: string | null
  codigo_verificacion?: string | null
  titular_id_persona?: number | null
  titular_nombre?: string | null
  titular_telefono?: string | null
}

/** Resultado de anular un ingreso: el movimiento se conserva (RF-14). */
export interface AnulacionSalida {
  id_ingreso: number
  fecha: string
  monto: string
  anulado_en: string
  motivo_anulacion: string
  mensualidades_liberadas: number
}

export interface ReciboListado {
  items: ReciboFila[]
  total: number
}

export interface GeneracionPreview {
  anio: number
  mes: number
  a_crear: number
  ya_existentes: number
  sin_personas: number
  anteriores_al_alta: number
  total: string
  monto_minimo: string | null
  monto_maximo: string | null
}

export interface GeneracionResultado {
  anio: number
  mes: number
  creadas: number
  ya_existentes: number
  sin_personas: number
  anteriores_al_alta: number
  total: string
}

export interface Concepto {
  id_concepto: number
  nombre: string
}

export interface ArchivoRecibo {
  id_recibo: number
  numero: number
  archivo_disponible: boolean
}

/** Filtros del listado de recibos (CU-03 2e). */
export interface FiltrosRecibos {
  q?: string
  fecha?: string
  pagina?: number
  por_pagina?: number
}
