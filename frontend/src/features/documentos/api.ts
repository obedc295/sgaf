/**
 * Acceso HTTP a documentos (RF-15) e importación de padrón (Fase 11).
 * La subida usa `fetch` con la sesión vigente porque es multipart; la
 * descarga reutiliza `lib/descargas` (D-021: sin URLs públicas).
 */

import { api, ErrorApi } from '../../lib/api'
import { descargarArchivo } from '../../lib/descargas'
import { leerSesion } from '../../lib/sesion'
import type {
  ColumnasImportacion,
  Documento,
  ListadoDocumentos,
  MetadatosDocumento,
  MapeoColumnas,
  ResultadoImportacion,
  TipoDocumento,
  VistaPreviaImportacion,
} from './tipos'

async function enviarArchivo<T>(
  ruta: string,
  archivo: File,
  campos: Record<string, string>,
): Promise<T> {
  const token = leerSesion()?.token
  const cuerpo = new FormData()
  cuerpo.append('archivo', archivo)
  for (const [clave, valor] of Object.entries(campos)) cuerpo.append(clave, valor)
  let respuesta: Response
  try {
    respuesta = await fetch(ruta, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: cuerpo,
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }
  if (!respuesta.ok) {
    let detalle = `Error del servidor (${respuesta.status})`
    try {
      const datos = (await respuesta.json()) as { detail?: unknown }
      if (typeof datos.detail === 'string') detalle = datos.detail
    } catch {
      // sin cuerpo JSON: se conserva el mensaje genérico
    }
    throw new ErrorApi(respuesta.status, detalle)
  }
  return (await respuesta.json()) as T
}

// -------------------------------------------------------------- documentos

export function listarTiposDocumento(): Promise<TipoDocumento[]> {
  return api<TipoDocumento[]>('/api/v1/documentos/tipos')
}

export function listarDocumentos(q?: string, idTipoDocumento?: number): Promise<ListadoDocumentos> {
  const p = new URLSearchParams()
  if (q) p.set('q', q)
  if (idTipoDocumento) p.set('id_tipo_documento', String(idTipoDocumento))
  const consulta = p.toString()
  return api<ListadoDocumentos>(`/api/v1/documentos${consulta ? `?${consulta}` : ''}`)
}

export function crearDocumento(metadatos: MetadatosDocumento, archivo: File): Promise<Documento> {
  return enviarArchivo<Documento>('/api/v1/documentos', archivo, {
    datos: JSON.stringify(metadatos),
  })
}

export function modificarDocumento(id: number, metadatos: MetadatosDocumento): Promise<Documento> {
  return api<Documento>(`/api/v1/documentos/${id}`, { metodo: 'PATCH', cuerpo: metadatos })
}

export function reemplazarArchivo(id: number, archivo: File): Promise<Documento> {
  return enviarArchivo<Documento>(`/api/v1/documentos/${id}/archivo`, archivo, {})
}

export function descargarDocumento(idDocumento: number): Promise<void> {
  return descargarArchivo(`/api/v1/documentos/${idDocumento}/archivo`, 'documento')
}

// ------------------------------------------------------------ importación

export function columnasImportacion(archivo: File): Promise<ColumnasImportacion> {
  return enviarArchivo<ColumnasImportacion>('/api/v1/importaciones/padron/columnas', archivo, {})
}

export function vistaPreviasImportacion(
  archivo: File,
  mapeo: MapeoColumnas,
): Promise<VistaPreviaImportacion> {
  return enviarArchivo<VistaPreviaImportacion>(
    '/api/v1/importaciones/padron/vista-previa',
    archivo,
    { mapeo: JSON.stringify({ mapeo }) },
  )
}

export function importarPadron(archivo: File, mapeo: MapeoColumnas): Promise<ResultadoImportacion> {
  return enviarArchivo<ResultadoImportacion>('/api/v1/importaciones/padron', archivo, {
    mapeo: JSON.stringify({ mapeo }),
    confirmar: 'true',
  })
}
