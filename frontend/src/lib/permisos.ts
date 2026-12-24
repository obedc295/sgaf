/** Mapa menú → permiso (D-033). El backend sigue siendo la autoridad. */

export interface SeccionMenu {
  ruta: string
  titulo: string
  /** null = visible con solo tener sesión. */
  permiso: string | null
  /** Fase que implementará la vista completa. */
  fase: string
}

export const SECCIONES: SeccionMenu[] = [
  { ruta: '/inicio', titulo: 'Inicio', permiso: null, fase: '05' },
  {
    ruta: '/abonados',
    titulo: 'Abonados y conexiones',
    permiso: 'ver_abonados_conexiones',
    fase: '06',
  },
  { ruta: '/cobros', titulo: 'Cobros y recibos', permiso: 'registrar_cobros', fase: '07' },
  {
    ruta: '/mora',
    titulo: 'Mora y estado de cuenta',
    permiso: 'ver_estado_cuenta',
    fase: '08',
  },
  { ruta: '/egresos', titulo: 'Egresos', permiso: 'gestionar_egresos', fase: '09' },
  {
    ruta: '/contabilidad',
    titulo: 'Contabilidad y cierres',
    permiso: 'gestionar_cierres',
    fase: '09',
  },
  { ruta: '/informes', titulo: 'Informes y exportaciones', permiso: 'ver_informes', fase: '10' },
  { ruta: '/documentos', titulo: 'Documentos', permiso: 'gestionar_documentos', fase: '11' },
  {
    ruta: '/administracion',
    titulo: 'Usuarios y roles',
    permiso: 'gestionar_usuarios',
    fase: '14',
  },
]

export function puede(permisos: readonly string[], codigo: string | null): boolean {
  if (codigo === null) return true
  return permisos.includes(codigo)
}

export function seccionesPermitidas(permisos: readonly string[]): SeccionMenu[] {
  return SECCIONES.filter((s) => puede(permisos, s.permiso))
}
