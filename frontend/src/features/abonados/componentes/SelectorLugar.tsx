import { useLugares } from '../hooks'
import { EstadoCarga } from '../../comun/estados'
import { CLASE_ERROR, CLASE_INPUT } from './campos'

/** Estado controlado del campo de lugar en los formularios del padrón. */
export interface ValorLugar {
  modoLugar: 'existente' | 'nuevo'
  id_lugar: string
  ubicacion_lugar: string
  padre_lugar: string
}

/**
 * Selector de lugar con alta en línea: por defecto elige entre los existentes
 * y, con «＋ Nuevo lugar», crea un sector (D-009: solo hojas nuevas).
 *
 * `existenteObligatorio = false` se usa al editar una conexión: dejar el
 * lugar vacío significa «no cambiar el lugar».
 */
export function SelectorLugar({
  valor,
  cambiar,
  error,
  idCampo = 'lugar',
  etiqueta = 'Lugar de la conexión',
  existenteObligatorio = true,
}: {
  valor: ValorLugar
  cambiar: (valor: ValorLugar) => void
  error?: string
  idCampo?: string
  etiqueta?: string
  existenteObligatorio?: boolean
}) {
  const { data: lugares, isPending, isError, refetch } = useLugares()

  const placeholder = existenteObligatorio ? '— Seleccione un lugar —' : '— Sin cambios —'

  if (isPending) return <EstadoCarga texto="Cargando lugares…" />
  if (isError) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
        <p className="text-sm text-red-800">No se pudieron cargar los lugares.</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-1 text-xs font-medium text-red-700 underline"
        >
          Reintentar
        </button>
      </div>
    )
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-slate-700">{etiqueta}</legend>

      <select
        id={`${idCampo}-select`}
        aria-label={etiqueta}
        aria-invalid={!!error}
        className={CLASE_INPUT}
        value={valor.modoLugar === 'nuevo' ? '__nuevo__' : valor.id_lugar}
        onChange={(e) => {
          const v = e.target.value
          if (v === '__nuevo__') {
            cambiar({ ...valor, modoLugar: 'nuevo', id_lugar: '' })
          } else {
            cambiar({ ...valor, modoLugar: 'existente', id_lugar: v, ubicacion_lugar: '' })
          }
        }}
      >
        <option value="">{placeholder}</option>
        {(lugares ?? []).map((l) => (
          <option key={l.id_lugar} value={String(l.id_lugar)}>
            {l.ubicacion} ({l.tipo_lugar.toLowerCase()})
          </option>
        ))}
        <option value="__nuevo__">＋ Nuevo lugar…</option>
      </select>

      {valor.modoLugar === 'nuevo' && (
        <div className="flex flex-col gap-2 rounded-lg border border-teal-100 bg-teal-50/50 p-3">
          <div>
            <label
              htmlFor={`${idCampo}-ubicacion`}
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Ubicación del lugar nuevo (sectores se crean como hoja)
            </label>
            <input
              id={`${idCampo}-ubicacion`}
              type="text"
              value={valor.ubicacion_lugar}
              onChange={(e) => cambiar({ ...valor, ubicacion_lugar: e.target.value })}
              placeholder="Ej. Aldea Guadalajara – Barrio El Centro"
              className={CLASE_INPUT}
            />
          </div>
          <div>
            <label
              htmlFor={`${idCampo}-padre`}
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Ubicado dentro de (opcional)
            </label>
            <select
              id={`${idCampo}-padre`}
              value={valor.padre_lugar}
              onChange={(e) => cambiar({ ...valor, padre_lugar: e.target.value })}
              className={CLASE_INPUT}
            >
              <option value="">— Sin padre (sector nuevo) —</option>
              {(lugares ?? []).map((l) => (
                <option key={l.id_lugar} value={String(l.id_lugar)}>
                  {l.ubicacion}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {error && (
        <p id={`error-${idCampo}`} role="alert" className={CLASE_ERROR}>
          {error}
        </p>
      )}
    </fieldset>
  )
}
