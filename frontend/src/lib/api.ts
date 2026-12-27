import { borrarSesion, leerSesion } from './sesion'

/** Evento emitido cuando el servidor responde 401 (sesión inválida). */
export const EVENTO_401 = 'sgaf:401'

export class ErrorApi extends Error {
  readonly status: number

  constructor(status: number, mensaje: string) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.status = status
  }
}

interface OpcionesApi {
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  cuerpo?: unknown
  /** Token explícito (útil tras login, antes de persistir la sesión). */
  token?: string
}

/**
 * Cliente mínimo de la API: base relativa (proxy de Vite en desarrollo,
 * mismo origen en producción), Bearer desde la sesión y manejo unificado
 * de errores. El `junta_id` nunca se envía desde aquí: vive en el servidor.
 */
export async function api<T>(ruta: string, opciones: OpcionesApi = {}): Promise<T> {
  const { metodo = 'GET', cuerpo, token } = opciones
  if (
    metodo !== 'GET' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    throw new ErrorApi(
      0,
      'Sin conexión a internet. No se puede realizar esta operación hasta recuperar la red.',
    )
  }

  const sesion = leerSesion()
  const encabezados: Record<string, string> = {}
  if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json'
  const bearer = token ?? sesion?.token
  if (bearer) encabezados['Authorization'] = `Bearer ${bearer}`

  let respuesta: Response
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: encabezados,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    })
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Revise su conexión.')
  }

  if (respuesta.status === 401) {
    borrarSesion()
    window.dispatchEvent(new Event(EVENTO_401))
  }

  let datos: unknown = null
  const texto = await respuesta.text()
  if (texto) {
    try {
      datos = JSON.parse(texto)
    } catch {
      datos = null
    }
  }

  if (!respuesta.ok) {
    const detalle =
      datos && typeof datos === 'object' && 'detail' in datos
        ? String((datos as { detail: unknown }).detail)
        : `Error del servidor (${respuesta.status})`
    throw new ErrorApi(respuesta.status, detalle)
  }
  return datos as T
}
