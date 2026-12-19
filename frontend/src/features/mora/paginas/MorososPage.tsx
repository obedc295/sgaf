import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useLugares } from '../../abonados/hooks'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { EtiquetaMora } from '../componentes/EtiquetaMora'
import { useMorosos } from '../hooks'
import { formatoMonto } from '../../cobros/utilidades'
import { CLASE_BOTON_SECUNDARIO, CLASE_INPUT } from '../../abonados/componentes/campos'

const POR_PAGINA = 20

const ESTADOS: { valor: string; texto: string }[] = [
  { valor: 'MOROSO', texto: 'Morosos' },
  { valor: 'AL_DIA', texto: 'Al día (con deuda)' },
  { valor: 'CORTADA', texto: 'Cortadas' },
  { valor: '', texto: 'Todos con deuda' },
]

/**
 * Listado de morosos (CU-04 pasos 1–5): meses vencidos y monto adeudado
 * calculados por el servidor desde las mensualidades pendientes, con filtros
 * por estado, lugar y mínimo de meses vencidos.
 */
export function MorososPage() {
  const [estado, setEstado] = useState('MOROSO')
  const [idLugar, setIdLugar] = useState('')
  const [minMeses, setMinMeses] = useState('')
  const [pagina, setPagina] = useState(1)

  const { data: lugares } = useLugares()

  const filtros = useMemo(
    () => ({
      estado: estado || undefined,
      id_lugar: idLugar ? Number(idLugar) : undefined,
      min_meses_vencidos: minMeses === '' ? undefined : Number(minMeses),
      pagina,
      por_pagina: POR_PAGINA,
    }),
    [estado, idLugar, minMeses, pagina],
  )
  const { data, isPending, isError, refetch } = useMorosos(filtros)

  const alLimpiar = (e: FormEvent) => {
    e.preventDefault()
    setEstado('MOROSO')
    setIdLugar('')
    setMinMeses('')
    setPagina(1)
  }

  const totalPaginas = Math.max(1, Math.ceil((data?.total ?? 0) / POR_PAGINA))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Mora y estado de cuenta</h1>
          {data && (
            <p className="mt-1 text-sm text-slate-600">
              Moroso desde {data.umbral_meses} meses vencidos · período actual:{' '}
              {data.periodo_actual}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className={CLASE_BOTON_SECUNDARIO}
        >
          Imprimir listado
        </button>
      </div>

      <form
        onSubmit={(e) => e.preventDefault()}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="min-w-44">
          <label htmlFor="filtro-estado" className="mb-1 block text-sm font-medium text-slate-700">
            Estado
          </label>
          <select
            id="filtro-estado"
            value={estado}
            onChange={(e) => {
              setEstado(e.target.value)
              setPagina(1)
            }}
            className={CLASE_INPUT}
          >
            {ESTADOS.map((e) => (
              <option key={e.valor} value={e.valor}>
                {e.texto}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-52">
          <label htmlFor="filtro-lugar" className="mb-1 block text-sm font-medium text-slate-700">
            Lugar
          </label>
          <select
            id="filtro-lugar"
            value={idLugar}
            onChange={(e) => {
              setIdLugar(e.target.value)
              setPagina(1)
            }}
            className={CLASE_INPUT}
          >
            <option value="">Todos los lugares</option>
            {(lugares ?? []).map((l) => (
              <option key={l.id_lugar} value={l.id_lugar}>
                {l.ubicacion}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-40">
          <label htmlFor="filtro-meses" className="mb-1 block text-sm font-medium text-slate-700">
            Mínimo de meses vencidos
          </label>
          <input
            id="filtro-meses"
            type="number"
            min={0}
            max={600}
            placeholder="Sin mínimo"
            value={minMeses}
            onChange={(e) => {
              setMinMeses(e.target.value)
              setPagina(1)
            }}
            className={CLASE_INPUT}
          />
        </div>

        <div className="flex gap-2 pb-1">
          <button type="button" onClick={alLimpiar} className={CLASE_BOTON_SECUNDARIO}>
            Limpiar filtros
          </button>
        </div>
      </form>

      {data && (
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <dt className="text-slate-500">Conexiones en la vista</dt>
            <dd className="mt-1 text-lg font-semibold text-slate-900">{data.total}</dd>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <dt className="text-amber-800">Morosas</dt>
            <dd className="mt-1 text-lg font-semibold text-amber-900">{data.total_morosos}</dd>
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
            <dt className="text-teal-700">Deuda total de la vista</dt>
            <dd className="mt-1 text-lg font-semibold text-teal-900">
              {formatoMonto(data.total_adeudado)}
            </dd>
          </div>
        </dl>
      )}

      {isPending && <EstadoCarga texto="Calculando mora…" />}
      {isError && (
        <EstadoError
          mensaje="No se pudo calcular el listado de mora."
          onReintentar={() => void refetch()}
        />
      )}
      {data && data.items.length === 0 && (
        <EstadoVacio
          titulo="Sin conexiones con deuda"
          mensaje="Ninguna conexión activa tiene mensualidades pendientes con estos filtros. Cambie el estado, el lugar o limpie los filtros."
        />
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Conexiones con deuda ordenadas de mayor a menor monto adeudado
            </caption>
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Clave</th>
                <th className="px-4 py-3">Titular</th>
                <th className="px-4 py-3">Teléfono</th>
                <th className="px-4 py-3">Lugar</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Meses vencidos</th>
                <th className="px-4 py-3 text-right">Monto adeudado</th>
                <th className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((f) => (
                <tr key={f.id_pegue} className="align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {f.clave ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {f.titular?.nombre_completo ?? 'Sin titular'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {f.titular?.telefono ?? '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{f.ubicacion ?? 'Sin lugar'}</td>
                  <td className="px-4 py-3">
                    <EtiquetaMora estado={f.estado} />
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700">{f.meses_vencidos}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    {formatoMonto(f.monto_adeudado)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/mora/estado/${f.id_pegue}`}
                      className="font-medium text-teal-700 hover:underline"
                    >
                      Estado de cuenta
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > POR_PAGINA && (
        <nav aria-label="Paginación" className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <button
            type="button"
            className={CLASE_BOTON_SECUNDARIO}
            disabled={pagina <= 1}
            onClick={() => setPagina((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span>
            Página {pagina} de {totalPaginas} ({data.total} resultados)
          </span>
          <button
            type="button"
            className={CLASE_BOTON_SECUNDARIO}
            disabled={pagina >= totalPaginas}
            onClick={() => setPagina((p) => p + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
    </div>
  )
}
