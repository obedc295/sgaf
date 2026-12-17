import type { ReactNode } from 'react'

/** Estados de interfaz pedidos por la guía: carga, vacío y error (con texto). */

export function EstadoCarga({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <output
      aria-live="polite"
      className="flex flex-col items-center gap-3 py-10"
    >
      <span
        aria-hidden="true"
        className="size-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent"
      />
      <p className="text-sm text-slate-600">{texto}</p>
    </output>
  )
}

export function EstadoVacio({
  titulo,
  mensaje,
  children,
}: {
  titulo: string
  mensaje: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="size-10 text-slate-400"
      >
        <path d="M20 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1Z" />
        <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      </svg>
      <h2 className="text-base font-semibold text-slate-700">{titulo}</h2>
      <p className="max-w-md text-sm text-slate-500">{mensaje}</p>
      {children}
    </div>
  )
}

export function EstadoError({
  mensaje,
  onReintentar,
}: {
  mensaje: string
  onReintentar?: () => void
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="size-8 text-red-600"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </svg>
      <p className="text-sm font-medium text-red-800">{mensaje}</p>
      {onReintentar && (
        <button
          type="button"
          onClick={onReintentar}
          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
        >
          Reintentar
        </button>
      )}
    </div>
  )
}

/** Vista base de una sección aún no implementada (honesto, sin datos falsos). */
export function SeccionEnConstruccion({
  titulo,
  fase,
}: {
  titulo: string
  fase: string
}) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">{titulo}</h1>
      <EstadoVacio
        titulo="Módulo en construcción"
        mensaje={`Esta sección se implementa en la Fase ${fase}. Aquí aparecerán sus datos, filtros y acciones.`}
      />
    </div>
  )
}
