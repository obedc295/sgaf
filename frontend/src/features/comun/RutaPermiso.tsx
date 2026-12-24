import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { EstadoCarga } from './estados'
import { puede } from '../../lib/permisos'

/**
 * Ruta protegida por permiso de junta (D-033): sin junta activa se redirige
 * al selector; sin el permiso requerido se vuelve al inicio. El backend sigue
 * siendo la autoridad: esto solo evita mostrar botones/vistas inútiles.
 */
export function RutaPermiso({ codigo, children }: { codigo: string; children: ReactNode }) {
  const { junta, cargando } = useAuth()

  if (cargando) return <EstadoCarga texto="Cargando sesión…" />
  if (!junta) return <Navigate to="/seleccionar-junta" replace />
  if (!puede(junta.permisos, codigo)) return <Navigate to="/inicio" replace />
  return <>{children}</>
}
