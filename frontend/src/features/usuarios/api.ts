/** Contratos de la API de gestión de usuarios (Fase 14). */

import { api } from '../../lib/api'
import type { UsuarioJunta } from '../../lib/tipos'

export interface Rol {
  nombre: string
  descripcion: string | null
}

export interface UsuarioCreado {
  usuario: UsuarioJunta
  password_temporal: string
  mensaje: string
}

export interface PasswordTemporal {
  password_temporal: string
  mensaje: string
}

export function listarUsuarios(): Promise<UsuarioJunta[]> {
  return api<UsuarioJunta[]>('/api/v1/usuarios')
}

export function listarRoles(): Promise<Rol[]> {
  return api<Rol[]>('/api/v1/roles')
}

export function crearUsuario(datos: {
  nombre_usuario: string
  password?: string
  rol: string
}): Promise<UsuarioCreado> {
  return api<UsuarioCreado>('/api/v1/usuarios', { metodo: 'POST', cuerpo: datos })
}

export function editarUsuario(
  id: number,
  datos: { rol?: string; estado?: string },
): Promise<UsuarioJunta> {
  return api<UsuarioJunta>(`/api/v1/usuarios/${id}`, { metodo: 'PATCH', cuerpo: datos })
}

export function restablecerPassword(id: number): Promise<PasswordTemporal> {
  return api<PasswordTemporal>(`/api/v1/usuarios/${id}/password`, { metodo: 'POST' })
}
