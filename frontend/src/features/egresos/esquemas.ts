/**
 * Validaciones Zod de los formularios de egresos (CU-05).
 *
 * Los montos llegan como texto y se validan aquí; el payload lo construye
 * `aPayloadEgreso` (exactamente uno de los dos caminos del comprobante).
 */

import { z } from 'zod'

const MONTO_POSITIVO = 'Ingrese un monto mayor a cero'

function decimalPositivo(valor: string): boolean {
  const n = Number(valor)
  return valor.trim() !== '' && !Number.isNaN(n) && n > 0
}

function fechaValida(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor.trim())
}

function noFutura(valor: string): boolean {
  if (!fechaValida(valor)) return true
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  return new Date(`${valor}T00:00:00`) <= hoy
}

/** Registro de egreso con comprobante nuevo o reutilizado (CU-05 3–6). */
export const esquemaEgreso = z
  .object({
    modo: z.enum(['nuevo', 'existente']),
    id_concepto: z
      .string()
      .refine((v) => /^\d+$/.test(v.trim()) && Number(v) > 0, 'Elija un tipo de gasto'),
    monto: z.string().refine(decimalPositivo, MONTO_POSITIVO),
    fecha: z
      .string()
      .refine(fechaValida, 'Indique la fecha del egreso')
      .refine(noFutura, 'La fecha no puede ser futura'),
    descripcion: z
      .string()
      .trim()
      .min(1, 'Describa en qué se gastó el dinero')
      .max(500, 'Máximo 500 caracteres'),
    beneficiario: z.string().max(200, 'Máximo 200 caracteres').optional(),
    id_comprobante: z.string().optional(),
    id_tipo_comprobante: z.string().optional(),
    numero_documento: z.string().max(50, 'Máximo 50 caracteres').optional(),
    proveedor: z.string().max(200, 'Máximo 200 caracteres').optional(),
    comprobante_fecha: z.string().optional(),
  })
  .superRefine((datos, contexto) => {
    if (datos.modo === 'existente') {
      if (!datos.id_comprobante || !/^\d+$/.test(datos.id_comprobante.trim())) {
        contexto.addIssue({
          code: 'custom',
          path: ['id_comprobante'],
          message: 'Elija el comprobante que respalda el gasto',
        })
      }
      return
    }
    if (!datos.id_tipo_comprobante || !/^\d+$/.test(datos.id_tipo_comprobante.trim())) {
      contexto.addIssue({
        code: 'custom',
        path: ['id_tipo_comprobante'],
        message: 'Elija el tipo de comprobante',
      })
    }
    if (!datos.comprobante_fecha || !fechaValida(datos.comprobante_fecha)) {
      contexto.addIssue({
        code: 'custom',
        path: ['comprobante_fecha'],
        message: 'Indique la fecha del comprobante',
      })
    } else if (!noFutura(datos.comprobante_fecha)) {
      contexto.addIssue({
        code: 'custom',
        path: ['comprobante_fecha'],
        message: 'La fecha no puede ser futura',
      })
    }
  })

export type DatosEgreso = z.infer<typeof esquemaEgreso>

/** Convierte el formulario al contrato de la API (exactamente un comprobante). */
export function aPayloadEgreso(datos: DatosEgreso): unknown {
  const base = {
    id_concepto: Number(datos.id_concepto),
    monto: datos.monto.trim(),
    fecha: datos.fecha,
    descripcion: datos.descripcion.trim(),
    beneficiario: datos.beneficiario?.trim() || undefined,
  }
  if (datos.modo === 'existente') {
    return { ...base, id_comprobante: Number(datos.id_comprobante) }
  }
  return {
    ...base,
    comprobante: {
      id_tipo_comprobante: Number(datos.id_tipo_comprobante),
      numero_documento: datos.numero_documento?.trim() || undefined,
      proveedor: datos.proveedor?.trim() || undefined,
      fecha: datos.comprobante_fecha,
    },
  }
}

/** Motivo obligatorio para anular un egreso (CU-05 2a). */
export const esquemaAnulacionEgreso = z.object({
  motivo: z
    .string()
    .trim()
    .min(3, 'El motivo debe tener al menos 3 caracteres')
    .max(300, 'Máximo 300 caracteres'),
})

export type DatosAnulacionEgreso = z.infer<typeof esquemaAnulacionEgreso>
