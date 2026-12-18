import { useEffect, type ReactNode } from 'react'
import { IconoCerrar } from '../../../components/iconos'

/**
 * Diálogo modal accesible: cierra con Escape o al pulsar fuera y declara el
 * papel de diálogo con la etiqueta nativa `<dialog>`.
 */
export function Modal({
  titulo,
  onCerrar,
  children,
  ancho = 'max-w-lg',
}: {
  titulo: string
  onCerrar: () => void
  children: ReactNode
  ancho?: string
}) {
  useEffect(() => {
    const alEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar()
    }
    window.addEventListener('keydown', alEscape)
    return () => window.removeEventListener('keydown', alEscape)
  }, [onCerrar])

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 pt-14 sm:pt-20"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar()
      }}
    >
      <dialog
        open
        aria-label={titulo}
        className={` relative m-0 block w-full ${ancho} rounded-xl border border-slate-200 bg-white p-5 shadow-xl`}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <IconoCerrar className="size-5" />
          </button>
        </div>
        {children}
      </dialog>
    </div>
  )
}
