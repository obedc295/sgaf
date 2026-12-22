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
  /** true si aún debe cambiar la contraseña (alta o restablecimiento). */
  debe_cambiar_password?: boolean
}

export interface SesionInfo {
  usuario: UsuarioInfo
  junta: JuntaInfo | null
  expira_en: string
  debe_cambiar_password?: boolean
}

/** Miembro de la junta activa (gestión de usuarios, Fase 14). */
export interface UsuarioJunta {
  id_usuario: number
  nombre_usuario: string
  nombre_persona: string | null
  rol: string
  /** Estado de la membresía en esta junta. */
  estado: string
  /** Estado de la cuenta global. */
  activo: boolean
  debe_cambiar_password: boolean
}

export interface Perfil {
  id_usuario: number
  nombre_usuario: string
  nombre: string | null
  junta: string | null
  codigo_junta: string | null
  rol: string | null
}

/** Sesión guardada en sessionStorage (D-031). */
export interface SesionLocal {
  token: string
  expira_en: string
  usuario: UsuarioInfo
  membresias: Membresia[]
}
