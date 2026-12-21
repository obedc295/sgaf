/** Validaciones Zod del formulario de documentos (RF-15). */

import { z } from 'zod'
import type { MetadatosDocumento } from './tipos'

export const esquemaDocumento = z.object({
  id_tipo_documento: z.string().min(1, 'Seleccione el tipo de documento'),
  titulo: z.string().trim().min(1, 'Ingrese el título').max(200, 'Máximo 200 caracteres'),
  numero: z.string().trim().max(50, 'Máximo 50 caracteres'),
  fecha_documento: z.string(),
  descripcion: z.string().trim().max(1000, 'Máximo 1000 caracteres'),
})

export type DatosDocumento = z.infer<typeof esquemaDocumento>

/** Convierte el formulario al contrato de la API (vacíos → null). */
export function aMetadatos(datos: DatosDocumento): MetadatosDocumento {
  return {
    id_tipo_documento: Number(datos.id_tipo_documento),
    titulo: datos.titulo.trim(),
    numero: datos.numero.trim() || null,
    fecha_documento: datos.fecha_documento || null,
    descripcion: datos.descripcion.trim() || null,
  }
}
