import { useState } from 'react'
import { usePersonas } from '../hooks'
import type { Persona } from '../tipos'
import { CLASE_INPUT } from './campos'

/**
 * Buscador de personas existentes (GET /api/v1/personas): sirve para elegir la
 * persona que será titular de una conexión adicional o del cambio de titular.
 */
export function BuscadorPersonas({
  valor,
  onSeleccionar,
  etiqueta = 'Buscar persona por nombre, identidad o clave',
  error,
  idCampo = 'persona',
  excluirId,
}: {
  valor: Persona | null
  onSeleccionar: (persona: Persona | null) => void
  etiqueta?: string
  error?: string
  idCampo?: string
  excluirId?: number
}) {
  const [q, setQ] = useState('')
  const activo = q.trim().length >= 2
  const { data, isPending } = usePersonas(q.trim(), activo)

  if (valor) {
    return (
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-slate-700">{etiqueta}</span>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">
              {valor.nombre_completo}
            </p>
            <p className="text-xs text-slate-500">
              {valor.clave}
              {valor.identidad ? ` · identidad ${valor.identidad}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setQ('')
              onSeleccionar(null)
            }}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cambiar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${idCampo}-buscar`} className="text-sm font-medium text-slate-700">
        {etiqueta}
      </label>
      <input
        id={`${idCampo}-buscar`}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Escribe al menos 2 caracteres…"
        aria-invalid={!!error}
        className={CLASE_INPUT}
      />
      {activo && (
        <div className="flex flex-col gap-1">
          {isPending && <p className="text-xs text-slate-500">Buscando…</p>}
          {data && data.items.length === 0 && (
            <p className="text-xs text-slate-500">No se encontraron personas.</p>
          )}
          <ul className="flex flex-col divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
            {(data?.items ?? [])
              .filter((p) => p.id_persona !== excluirId)
              .map((p) => (
                <li key={p.id_persona}>
                  <button
                    type="button"
                    onClick={() => onSeleccionar(p)}
                    className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="text-sm font-medium text-slate-800">
                      {p.nombre_completo}
                    </span>
                    <span className="text-xs text-slate-500">
                      {p.clave}
                      {p.identidad ? ` · identidad ${p.identidad}` : ''}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
      {error && (
        <p id={`error-${idCampo}`} role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
