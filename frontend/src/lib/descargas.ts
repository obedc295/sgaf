import { ErrorApi } from './api'
import { leerSesion } from './sesion'

/**
 * Descarga de archivos protegidos (PDF/CSV): el endpoint exige
 * autorización, así que se trae el contenido como blob con el Bearer de
 * la sesión y se dispara la descarga en el navegador con el nombre que
 * indique el servidor (`Content-Disposition`).
 */
export async function obtenerBlobArchivo(
  ruta: string,
  nombrePorDefecto: string,
): Promise<{ blob: Blob; nombre: string }> {
  const token = leerSesion()?.token
  let respuesta: Response
  try {
    respuesta = await fetch(ruta, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }
  if (!respuesta.ok) {
    let detalle = `Error del servidor (${respuesta.status})`
    try {
      const datos = (await respuesta.json()) as { detail?: unknown }
      if (datos?.detail) detalle = String(datos.detail)
    } catch {
      // sin cuerpo JSON: se conserva el mensaje genérico
    }
    throw new ErrorApi(respuesta.status, detalle)
  }
  const blob = await respuesta.blob()
  const nombre =
    /filename="([^"]+)"/.exec(respuesta.headers.get('content-disposition') ?? '')?.[1] ??
    nombrePorDefecto
  return { blob, nombre }
}

export async function descargarArchivo(ruta: string, nombrePorDefecto: string): Promise<void> {
  const { blob, nombre } = await obtenerBlobArchivo(ruta, nombrePorDefecto)
  dispararDescarga(blob, nombre)
}

/** Crea un object URL, dispara el enlace de descarga y lo libera. */
export function dispararDescarga(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  URL.revokeObjectURL(url)
}
