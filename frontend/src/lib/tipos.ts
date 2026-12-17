/** Tipos compartidos entre features (contratos de la API, Fase 04). */

export interface UsuarioInfo {
  id_usuario: number
  nombre_usuario: string
}

export interface Membresia {
  junta_id: number
  codigo: string
  nombre: string
  rol: string
  estado: string
}

export interface JuntaInfo {
  junta_id: number
  codigo: string
  nombre: string
  rol: string
  permisos: string[]
}

export interface LoginRespuesta {
  token: string
  expira_en: string
  usuario: UsuarioInfo
  membresias: Membresia[]
}

export interface SesionInfo {
  usuario: UsuarioInfo
  junta: JuntaInfo | null
  expira_en: string
}

/** Sesión guardada en sessionStorage (D-031). */
export interface SesionLocal {
  token: string
  expira_en: string
  usuario: UsuarioInfo
  membresias: Membresia[]
}
