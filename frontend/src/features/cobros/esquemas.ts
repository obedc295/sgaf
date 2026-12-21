/**
 * Validaciones Zod de los formularios de cobros (CU-03).
 *
 * Los montos llegan del formulario como texto; aquí se validan y en las
 * funciones `aPayload*` se convierten al contrato de la API. La selección
 * de mensualidades vive en el estado de la pantalla (nunca se envía un
 * monto arbitrario: el servidor recalcula el total).
 */

import { z } from 'zod'

const MONTO_POSITIVO = 'Ingrese un monto mayor a cero'
const MONTO_NO_NEGATIVO = 'Debe ser un monto mayor o igual a cero'

function decimalPositivo(valor: string): boolean {
  const n = Number(valor)
  return valor.trim() !== '' && !Number.isNaN(n) && n > 0
}

function decimalNoNegativo(valor: string): boolean {
  if (valor.trim() === '') return true
  const n = Number(valor)
  return !Number.isNaN(n) && n >= 0
}

/** Generación de mensualidades del período (CU-03 2a). Solo hasta el mes actual. */
export const esquemaGeneracion = z
  .object({
    anio: z.string().refine((v) => /^\d{4}$/.test(v.trim()) && Number(v) >= 1900 && Number(v) <= 2200, 'Año fuera de rango'),
    mes: z
      .string()
      .refine((v) => /^\d{1,2}$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 12, 'Mes entre 1 y 12'),
    dia: z.string().refine((v: string): boolean => /^\d{1,2}$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 31, 'Día entre 1 y 31'),
  })
  .superRefine((datos, contexto) => {
    const anio = Number(datos.anio.trim())
    const mes = Number(datos.mes.trim())
    const dia = Number(datos.dia.trim())
    const valido =
      /^\d{4}$/.test(datos.anio.trim()) && /^\d{1,2}$/.test(datos.mes.trim()) && /^\d{1,2}$/.test(datos.dia.trim())
    if (!valido) return

    // Validar existencia de la fecha en el calendario
    const fecha = new Date(anio, mes - 1, dia)
    if (fecha.getFullYear() !== anio || fecha.getMonth() !== mes - 1 || fecha.getDate() !== dia) {
      contexto.addIssue({
        code: 'custom',
        path: ['dia'],
        message: 'La fecha no existe en el calendario',
      })
      return
    }

    const hoy = new Date()
    hoy.setHours(0, 0, 0, 0)
    if (fecha > hoy) {
      contexto.addIssue({
        code: 'custom',
        path: ['anio'],
        message: 'No se pueden generar meses futuros',
      })
    }
  })

/** Nueva tarifa vigente (RF-02). */
export const esquemaTarifa = z.object({
  descripcion: z.string().trim().min(1, 'Ingrese una descripción'),
  cargo_base: z.string().refine(decimalNoNegativo, MONTO_NO_NEGATIVO),
  valor_x_persona: z.string().refine(decimalNoNegativo, MONTO_NO_NEGATIVO),
  vigente_desde: z.string().min(1, 'Ingrese la fecha de vigencia'),
})

/** Datos del pago: pagador y fecha (la selección de meses va por separado). */
export const esquemaPago = z.object({
  nombre_pagador: z.string().trim().min(1, 'Indique quién paga'),
  fecha: z.string().min(1, 'Ingrese la fecha'),
})

/** Cobro en efectivo de conexión o reconexión (CU-03 2b). */
export const esquemaPagoConexion = z.object({
  id_concepto: z.string().refine((v) => v !== '', 'Seleccione el concepto'),
  monto: z.string().refine(decimalPositivo, MONTO_POSITIVO),
  nombre_pagador: z.string().trim().min(1, 'Indique quién paga'),
  fecha: z.string().min(1, 'Ingrese la fecha'),
})

/** Pago en especie del costo de conexión (CU-03 2c). */
export const esquemaTarea = z.object({
  descripcion: z.string().trim().min(1, 'Describa la tarea o aporte'),
  valor_equivalente: z.string().refine(decimalPositivo, MONTO_POSITIVO),
  fecha: z.string().min(1, 'Ingrese la fecha'),
})

export type DatosGeneracion = z.infer<typeof esquemaGeneracion>
export type DatosTarifa = z.infer<typeof esquemaTarifa>
export type DatosPago = z.infer<typeof esquemaPago>
export type DatosPagoConexion = z.infer<typeof esquemaPagoConexion>
export type DatosTarea = z.infer<typeof esquemaTarea>
export type DatosAnulacion = z.infer<typeof esquemaAnulacion>

/** Anulación de un ingreso registrado por error (CU-03 2d, RF-14). */
export const esquemaAnulacion = z.object({
  motivo: z
    .string()
    .trim()
    .min(3, 'Explique el motivo de la anulación (mínimo 3 caracteres)'),
})

function aEntero(texto: string): number {
  return Number(texto.trim())
}

/** Convierte el formulario al cuerpo de `POST /api/v1/mensualidades/generar`. */
export function aPayloadGeneracion(datos: DatosGeneracion): Record<string, unknown> {
  return { anio: aEntero(datos.anio), mes: aEntero(datos.mes), dia: aEntero(datos.dia) }
}

/** Convierte el formulario al cuerpo de `POST /api/v1/tarifas`. */
export function aPayloadTarifa(datos: DatosTarifa): Record<string, unknown> {
  return {
    descripcion: datos.descripcion,
    cargo_base: datos.cargo_base.trim() === '' ? '0' : datos.cargo_base,
    valor_x_persona: datos.valor_x_persona.trim() === '' ? '0' : datos.valor_x_persona,
    vigente_desde: datos.vigente_desde,
  }
}

/** Convierte el pago al cuerpo de `POST /api/v1/cobros`. */
export function aPayloadCobro(
  datos: DatosPago,
  idPegue: number,
  mensualidades: number[],
  adelantados: number,
): Record<string, unknown> {
  return {
    id_pegue: idPegue,
    mensualidades,
    adelantados,
    nombre_pagador: datos.nombre_pagador,
    fecha: datos.fecha,
  }
}

/** Convierte el formulario al cuerpo de `POST /api/v1/cobros/conexion`. */
export function aPayloadPagoConexion(
  datos: DatosPagoConexion,
  idPegue: number,
): Record<string, unknown> {
  return {
    id_pegue: idPegue,
    id_concepto: Number(datos.id_concepto),
    monto: datos.monto,
    nombre_pagador: datos.nombre_pagador,
    fecha: datos.fecha,
  }
}

/** Convierte el formulario al cuerpo de `POST /conexiones/{id}/tareas`. */
export function aPayloadTarea(datos: DatosTarea): Record<string, unknown> {
  return {
    descripcion: datos.descripcion,
    valor_equivalente: datos.valor_equivalente,
    fecha: datos.fecha,
  }
}
