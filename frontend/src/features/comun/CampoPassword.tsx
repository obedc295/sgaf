import { useState } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { IconoOjo, IconoOjoCerrado } from '../../components/iconos'
import { CLASE_ERROR, CLASE_INPUT } from '../abonados/componentes/campos'

/**
 * Campo de contraseña con botón de ojo para mostrar/ocultar (Fase 14).
 * Funciona con react-hook-form (`registro`) y deja el error junto al campo.
 */
export function CampoPassword({
  id,
  etiqueta,
  autoComplete = 'current-password',
  error,
  registro,
  placeholder,
}: {
  id: string
  etiqueta: string
  autoComplete?: string
  error?: string | undefined
  registro?: UseFormRegisterReturn
  placeholder?: string
}) {
  const [visible, setVisible] = useState(false)
  const idError = `${id}-error`

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {etiqueta}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={!!error}
          aria-describedby={error ? idError : undefined}
          className={`${CLASE_INPUT} pr-12`}
          {...registro}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex min-h-[44px] min-w-[44px] items-center justify-center px-3 text-slate-500 transition-colors hover:text-slate-700"
        >
          {visible ? <IconoOjoCerrado className="size-5" /> : <IconoOjo className="size-5" />}
        </button>
      </div>
      {error && (
        <p id={idError} role="alert" className={CLASE_ERROR}>
          {error}
        </p>
      )}
    </div>
  )
}
