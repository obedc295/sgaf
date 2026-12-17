import type { SesionLocal } from './tipos'

/** D-031: token en sessionStorage (se limpia al cerrar la pestaña). */
const CLAVE = 'sgaf_sesion'

export function leerSesion(): SesionLocal | null {
  const bruto = sessionStorage.getItem(CLAVE)
  if (!bruto) return null
  try {
    const datos = JSON.parse(bruto) as SesionLocal
    if (!datos.token || !datos.usuario) return null
    return datos
  } catch {
    return null
  }
}

export function guardarSesion(sesion: SesionLocal): void {
  sessionStorage.setItem(CLAVE, JSON.stringify(sesion))
}

export function borrarSesion(): void {
  sessionStorage.removeItem(CLAVE)
}
