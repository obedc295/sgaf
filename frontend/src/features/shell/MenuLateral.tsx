import { NavLink } from 'react-router-dom'
import { seccionesPermitidas } from '../../lib/permisos'
import { ICONOS_SECCION, IconoCerrar } from '../../components/iconos'

/**
 * Menú lateral: en escritorio siempre visible; en móvil se abre como
 * cajón (drawer) desde el botón del encabezado.
 */
const TITULOS_INFERIORES = new Set(['Documentos', 'Usuarios y roles'])

export function MenuLateral({
  permisos,
  abierto,
  onCerrar,
}: {
  permisos: readonly string[]
  abierto: boolean
  onCerrar: () => void
}) {
  const secciones = seccionesPermitidas(permisos)
  const principales = secciones.filter((s) => !TITULOS_INFERIORES.has(s.titulo))
  const inferiores = secciones.filter((s) => TITULOS_INFERIORES.has(s.titulo))

  const renderItem = (s: (typeof secciones)[number]) => {
    const Icono = ICONOS_SECCION[s.titulo]
    return (
      <li key={s.ruta}>
        <NavLink
          to={s.ruta}
          end={s.ruta === '/'}
          onClick={onCerrar}
          className={({ isActive }) =>
            `flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-teal-700 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`
          }
        >
          {Icono && <Icono className="size-5 shrink-0" />}
          <span>{s.titulo}</span>
        </NavLink>
      </li>
    )
  }

  return (
    <>
      {abierto && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-slate-900/40 md:hidden print:hidden"
          onClick={onCerrar}
        />
      )}
      <nav
        aria-label="Menú principal"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 transform flex-col border-r border-slate-200 bg-white transition-transform duration-200 md:static md:z-auto md:translate-x-0 print:hidden ${
          abierto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 px-4 md:hidden">
          <span className="text-sm font-semibold text-slate-700">Menú</span>
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={onCerrar}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <IconoCerrar className="size-5" />
          </button>
        </div>
        <div className="flex flex-1 flex-col justify-between overflow-y-auto">
          <ul className="flex flex-col gap-1 p-3">{principales.map(renderItem)}</ul>
          {inferiores.length > 0 && (
            <ul className="flex flex-col gap-1 border-t border-slate-200 p-3">
              {inferiores.map(renderItem)}
            </ul>
          )}
        </div>
      </nav>
    </>
  )
}
