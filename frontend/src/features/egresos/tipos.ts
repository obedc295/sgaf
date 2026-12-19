/** Tipos del módulo de egresos (CU-05): comprobantes y gastos. */

export interface TipoComprobante {
  id_tipo_comprobante: number
  nombre: string
}

export interface Comprobante {
  id_comprobante: number
  id_tipo_comprobante: number
  tipo: string
  numero_documento: string | null
  proveedor: string | null
  fecha: string
  archivo: boolean
  creado_en: string
  creado_por: number
}

export interface ComprobanteListado {
  items: Comprobante[]
  total: number
}

export interface Egreso {
  id_egreso: number
  id_concepto: number
  concepto: string
  id_comprobante: number
  comprobante: Comprobante
  monto: string
  fecha: string
  descripcion: string
  beneficiario: string | null
  autorizado_por: number
  autorizado_por_nombre: string | null
  creado_en: string
  creado_por: number
  anulado_en: string | null
  anulado_por: number | null
  motivo_anulacion: string | null
  vigente: boolean
}

export interface FiltrosEgresos {
  fecha_desde?: string
  fecha_hasta?: string
  id_concepto?: number
  proveedor?: string
  id_comprobante?: number
  pagina?: number
  por_pagina?: number
}

export interface TotalConcepto {
  id_concepto: number
  concepto: string
  monto: string
  cantidad: number
}

export interface ListadoEgresos {
  items: Egreso[]
  total: number
  total_vigentes: string
  total_anulados: string
  totales_por_concepto: TotalConcepto[]
}

export interface AnulacionEgresoSalida {
  id_egreso: number
  fecha: string
  monto: string
  anulado_en: string
  motivo_anulacion: string
}

export interface ArchivoComprobante {
  id_comprobante: number
  archivo: boolean
  nombre_archivo: string | null
}
