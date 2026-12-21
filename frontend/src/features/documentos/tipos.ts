/** Tipos de documentos e importación de padrón (Fase 11: RF-15). */

export interface TipoDocumento {
  id_tipo_documento: number
  nombre: string
}

export interface Documento {
  id_documento: number
  id_tipo_documento: number
  tipo: string
  numero: string | null
  titulo: string
  fecha_documento: string | null
  descripcion: string | null
  archivo: boolean
  nombre_archivo: string | null
  creado_en: string
  creado_por: number
}

export interface ListadoDocumentos {
  items: Documento[]
  total: number
}

/** Metadatos que el formulario envía en alta o edición. */
export interface MetadatosDocumento {
  id_tipo_documento: number
  titulo: string
  numero: string | null
  fecha_documento: string | null
  descripcion: string | null
}

// ------------------------------------------------------------- importación

/** `campo del padrón` → nombre de la columna del archivo (null = no importar). */
export type MapeoColumnas = Record<string, string | null>

export type EstadoFila = 'lista' | 'duplicada' | 'error'

export interface FilaImportacion {
  fila: number
  estado: EstadoFila
  datos: Record<string, string | null>
  mensajes: string[]
}

export interface ColumnasImportacion {
  archivo_nombre: string
  columnas: string[]
  mapeo: MapeoColumnas
}

export interface VistaPreviaImportacion {
  archivo_nombre: string
  columnas: string[]
  mapeo: MapeoColumnas
  filas_total: number
  listas: number
  duplicadas: number
  con_error: number
  filas: FilaImportacion[]
}

export interface ResultadoImportacion {
  archivo_nombre: string
  archivo_origen: string
  filas_total: number
  insertadas: number
  duplicadas: number
  con_error: number
  filas: FilaImportacion[]
}

/** Campos que el archivo puede aportar y su etiqueta en la interfaz. */
export const CAMPOS_PADRON: { campo: string; etiqueta: string; obligatorio: boolean }[] = [
  { campo: 'nombre_completo', etiqueta: 'Nombre completo', obligatorio: true },
  { campo: 'lugar', etiqueta: 'Lugar o sector', obligatorio: true },
  { campo: 'identidad', etiqueta: 'Identidad', obligatorio: false },
  { campo: 'telefono', etiqueta: 'Teléfono', obligatorio: false },
  { campo: 'num_personas', etiqueta: 'Número de personas', obligatorio: false },
  { campo: 'costo_conexion', etiqueta: 'Costo de conexión', obligatorio: false },
  { campo: 'fecha_instalacion', etiqueta: 'Fecha de instalación', obligatorio: false },
]
