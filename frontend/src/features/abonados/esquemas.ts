/**
 * Validaciones Zod de los formularios del padrón (CU-02).
 *
 * Los campos numéricos llegan del formulario como texto; aquí se validan y
 * en las funciones `aPayload*` se convierten al contrato de la API.
 */

import { z } from 'zod'

const NUMERO_ENTERO_POSITIVO = 'Debe ser un número entero mayor a cero'
const NUMERO_NO_NEGATIVO = 'Debe ser un número mayor o igual a cero'

function enteroOPcional(valor: string): boolean {
  if (valor.trim() === '') return true
  return /^\d+$/.test(valor.trim()) && Number(valor) >= 1
}

function decimalOPcional(valor: string): boolean {
  if (valor.trim() === '') return true
  const n = Number(valor)
  return !Number.isNaN(n) && n >= 0
}

const camposLugar = {
  modoLugar: z.enum(['existente', 'nuevo']),
  id_lugar: z.string(),
  ubicacion_lugar: z.string().trim(),
  padre_lugar: z.string(),
}

type DatosLugar = {
  modoLugar: 'existente' | 'nuevo'
  id_lugar: string
  ubicacion_lugar: string
}

function validarLugar(datos: DatosLugar, contexto: z.RefinementCtx): void {
  if (datos.modoLugar === 'existente' && !datos.id_lugar) {
    contexto.addIssue({ code: 'custom', path: ['id_lugar'], message: 'Seleccione un lugar' })
  }
  if (datos.modoLugar === 'nuevo' && !datos.ubicacion_lugar) {
    contexto.addIssue({
      code: 'custom',
      path: ['ubicacion_lugar'],
      message: 'Ingrese la ubicación del lugar',
    })
  }
}

const camposConexionBase = {
  num_personas: z.string().refine(enteroOPcional, NUMERO_ENTERO_POSITIVO),
  costo_conexion: z.string().refine(decimalOPcional, NUMERO_NO_NEGATIVO),
  ...camposLugar,
}

/** Alta en un paso: persona + conexión + titular vigente. */
export const esquemaAltaAbonado = z
  .object({
    nombre_completo: z.string().trim().min(1, 'Ingrese el nombre completo'),
    identidad: z.string().trim().max(30, 'Máximo 30 caracteres'),
    telefono: z.string().trim().max(30, 'Máximo 30 caracteres'),
    fecha_instalacion: z.string(),
    ...camposConexionBase,
  })
  .superRefine(validarLugar)

/** Edición de los datos personales del abonado. */
export const esquemaPersona = z.object({
  nombre_completo: z.string().trim().min(1, 'Ingrese el nombre completo'),
  identidad: z.string().trim().max(30, 'Máximo 30 caracteres'),
  telefono: z.string().trim().max(30, 'Máximo 30 caracteres'),
})

/** Conexión adicional para una persona ya registrada (CU-02 4a). */
export const esquemaConexionNueva = z
  .object({
    fecha_instalacion: z.string(),
    ...camposConexionBase,
  })
  .superRefine(validarLugar)

/** Edición de una conexión existente (CU-02 2a). El lugar es opcional:
 * vacío = no cambiar el lugar. */
export const esquemaConexionEdicion = z
  .object({
    estado: z.string(),
    confirmar: z.boolean(),
    ...camposConexionBase,
  })
  .superRefine((datos, contexto) => {
    if (datos.modoLugar === 'nuevo' && !datos.ubicacion_lugar) {
      contexto.addIssue({
        code: 'custom',
        path: ['ubicacion_lugar'],
        message: 'Ingrese la ubicación del lugar',
      })
    }
  })

/** Cambio de titular (CU-02 2b). `id_persona` llega del buscador como número. */
export const esquemaTitular = z.object({
  id_persona: z.number().int().min(1, 'Seleccione la nueva persona'),
  fecha: z.string().min(1, 'Ingrese la fecha'),
  motivo: z.string().trim().min(1, 'Ingrese el motivo del cambio'),
})

/** Corte (CU-02 2c): evento con fecha y motivo. */
export const esquemaCorte = z.object({
  fecha: z.string().min(1, 'Ingrese la fecha'),
  motivo: z.string().trim().min(1, 'Ingrese el motivo'),
})

/** Reconexión (CU-02 2c): solo fecha; el motivo ya está en el corte. */
export const esquemaReconexion = z.object({
  fecha: z.string().min(1, 'Ingrese la fecha'),
})

export type DatosAltaAbonado = z.infer<typeof esquemaAltaAbonado>
export type DatosPersona = z.infer<typeof esquemaPersona>
export type DatosConexionNueva = z.infer<typeof esquemaConexionNueva>
export type DatosConexionEdicion = z.infer<typeof esquemaConexionEdicion>
export type DatosTitular = z.infer<typeof esquemaTitular>
export type DatosCorte = z.infer<typeof esquemaCorte>
export type DatosReconexion = z.infer<typeof esquemaReconexion>

type DatosLugarPayload = {
  modoLugar: 'existente' | 'nuevo'
  id_lugar: string
  ubicacion_lugar: string
  padre_lugar: string
}

function aPayloadLugar(
  datos: DatosLugarPayload,
): { id_lugar: number | null; lugar_nuevo?: { ubicacion: string; id_lugar_padre: number | null } } {
  if (datos.modoLugar === 'nuevo') {
    return {
      id_lugar: null,
      lugar_nuevo: {
        ubicacion: datos.ubicacion_lugar,
        id_lugar_padre: datos.padre_lugar ? Number(datos.padre_lugar) : null,
      },
    }
  }
  return { id_lugar: Number(datos.id_lugar) }
}

function aNumero(texto: string): number | null {
  return texto.trim() === '' ? null : Number(texto)
}

/** Convierte el formulario de alta al cuerpo de `POST /api/v1/abonados`. */
export function aPayloadAlta(datos: DatosAltaAbonado): Record<string, unknown> {
  return {
    nombre_completo: datos.nombre_completo,
    identidad: datos.identidad || null,
    telefono: datos.telefono || null,
    num_personas: aNumero(datos.num_personas),
    costo_conexion: datos.costo_conexion.trim() === '' ? '0' : datos.costo_conexion,
    fecha_instalacion: datos.fecha_instalacion || null,
    ...aPayloadLugar(datos),
  }
}

/** Convierte el formulario al cuerpo de `POST /api/v1/conexiones`. */
export function aPayloadConexionNueva(
  datos: DatosConexionNueva,
  idPersona: number,
): Record<string, unknown> {
  return {
    id_persona: idPersona,
    num_personas: aNumero(datos.num_personas),
    costo_conexion: datos.costo_conexion.trim() === '' ? '0' : datos.costo_conexion,
    fecha_instalacion: datos.fecha_instalacion || null,
    ...aPayloadLugar(datos),
  }
}

/** Convierte el formulario al cuerpo de `PATCH /api/v1/conexiones/{id}`. */
export function aPayloadConexionEdicion(
  datos: DatosConexionEdicion,
): Record<string, unknown> {
  const cuerpo: Record<string, unknown> = {
    num_personas: aNumero(datos.num_personas),
    ...(datos.costo_conexion.trim() === '' ? {} : { costo_conexion: datos.costo_conexion }),
    estado: datos.estado,
    confirmar: datos.confirmar,
  }
  if (datos.modoLugar === 'nuevo') {
    cuerpo['lugar_nuevo'] = {
      ubicacion: datos.ubicacion_lugar,
      id_lugar_padre: datos.padre_lugar ? Number(datos.padre_lugar) : null,
    }
  } else if (datos.id_lugar) {
    cuerpo['id_lugar'] = Number(datos.id_lugar)
  }
  return cuerpo
}
