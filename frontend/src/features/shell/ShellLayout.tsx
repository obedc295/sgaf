import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { EstadoCarga } from '../comun/estados'
import { MenuLateral } from './MenuLateral'
import { IconoGota, IconoMenu, IconoSalir, IconoUsuario } from '../../components/iconos'
import { suscribirCacheLectura } from '../../lib/cacheOffline'

function useEnLinea(): boolean {
  const [enLinea, setEnLinea] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  useEffect(() => {
    const marcarEnLinea = () => setEnLinea(true)
    const marcarSinConexion = () => setEnLinea(false)
    window.addEventListener('online', marcarEnLinea)
    window.addEventListener('offline', marcarSinConexion)
    return () => {
      window.removeEventListener('online', marcarEnLinea)
      window.removeEventListener('offline', marcarSinConexion)
    }
  }, [])

  return enLinea
}

/**
 * Armazón de la aplicación: encabezado con contexto de junta (D-030),
 * menú condicionado por permisos (D-033), cajón en móvil y contenido.
 * El nombre de usuario lleva a «Mi perfil» (Fase 14).
 */
export function ShellLayout() {
  const { sesion, junta, cargando, salir, cambioPasswordPendiente } = useAuth()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const enLinea = useEnLinea()
  const juntaId = junta?.junta_id

  useEffect(() => {
    if (!juntaId) return
    return suscribirCacheLectura(queryClient, juntaId)
  }, [queryClient, juntaId])

  if (!sesion) return <Navigate to="/login" replace />
  if (cambioPasswordPendiente) return <Navigate to="/cambiar-password" replace />
  if (cargando && !junta) return <EstadoCarga texto="Cargando sesión…" />
  if (!junta) return <Navigate to="/seleccionar-junta" replace />

  const alSalir = async () => {
    await salir()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 print:min-h-0 print:bg-white">
      <a
        href="#contenido"
        className="sr-only rounded-lg bg-teal-700 px-3 py-2 text-sm text-white focus:not-sr-only focus:absolute focus:left-2 focus:top-2 print:hidden"
      >
        Saltar al contenido
      </a>

      <header className="flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-3 md:px-4 print:hidden">
        <button
          type="button"
          aria-label="Abrir menú"
          aria-expanded={menuAbierto}
          onClick={() => setMenuAbierto(true)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 md:hidden"
        >
          <IconoMenu className="size-5" />
        </button>

        <Link
          to="/inicio"
          title="Ir a Inicio"
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 pr-2 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
            <IconoGota className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{junta.nombre}</p>
            <p className="truncate text-xs text-slate-500">
              {junta.codigo} · Rol: {junta.rol}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => navigate('/perfil')}
          aria-label={`Mi perfil de ${sesion.usuario.nombre_usuario}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-sm text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <IconoUsuario className="size-5 shrink-0" />
          <span className="hidden max-w-[10rem] truncate sm:inline">{sesion.usuario.nombre_usuario}</span>
        </button>
        {sesion.membresias.length > 1 && (
          <button
            type="button"
            onClick={() => navigate('/seleccionar-junta')}
            className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cambiar junta
          </button>
        )}
        <button
          type="button"
          onClick={() => void alSalir()}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200"
        >
          <IconoSalir className="size-4" />
          <span className="hidden sm:inline">Cerrar sesión</span>
          <span className="sr-only sm:hidden">Cerrar sesión</span>
        </button>
      </header>

      {!enLinea && (
        <output
          aria-live="polite"
          className="block border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900 print:hidden"
        >
          Sin conexión (mostrando datos guardados)
        </output>
      )}

      <div className="flex flex-1 print:block">
        <MenuLateral
          permisos={junta.permisos}
          abierto={menuAbierto}
          onCerrar={() => setMenuAbierto(false)}
        />
        <main id="contenido" className="min-w-0 flex-1 px-4 py-6 md:px-8 print:px-0 print:py-0">
          <div className="mx-auto max-w-6xl print:max-w-none">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
