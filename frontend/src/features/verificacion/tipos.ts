/** Contrato del endpoint público de verificación de recibos (D-086). */

export interface PeriodoMonto {
  anio: number
  mes: number
  monto: string
}

/** Lo mismo que va impreso en el recibo, sin identidad ni teléfono. */
export interface VerificacionRecibo {
  estado: 'VIGENTE' | 'ANULADO'
  numero: number
  fecha_emision: string
  monto: string
  concepto: string
  mensualidades: PeriodoMonto[]
  nombre_pagador: string
  nombre_titular: string | null
}
