import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { EstadoCarga, EstadoError } from '../../comun/estados'
import { EtiquetaCorte } from '../../abonados/componentes/Etiquetas'
import { EtiquetaMora } from '../componentes/EtiquetaMora'
import { useBusquedaConexionesEstado, useEstadoCuenta } from '../hooks'
import type { MesEstadoCuenta } from '../tipos'
import { formatoMonto, formatoPeriodo, nombreMes } from '../../cobros/utilidades'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 11 }, (_, i) => ANIO_ACTUAL - i)

/**
 * Estado de cuenta de una conexión (CU-04 flujo 1a): titular vigente y
 * anteriores, saldo de conexión con sus tareas, cortes y la cuadrícula del
 * año como el Libro de Recaudaciones. Todo lo calcula el servidor.
 */
export function EstadoCuentaPage() {
  const { id_pegue: idParam } = useParams<{ id_pegue: string }>()
  const idPegue = Number(idParam)
  const navigate = useNavigate()

  const [anio, setAnio] = useState<number>(ANIO_ACTUAL)
  const [busqueda, setBusqueda] = useState('')
  const [q, setQ] = useState('')

  const { data, isPending, isError, refetch } = useEstadoCuenta(idPegue, anio)
  const conexiones = useBusquedaConexionesEstado(q)

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setQ(busqueda.trim())
  }

  if (!Number.isFinite(idPegue) || idPegue <= 0) {
    return <EstadoError mensaje="Conexión inválida." />
  }

  if (isPending) return <EstadoCarga texto="Cargando estado de cuenta…" />
  if (isError) {
    return (
      <div className="flex flex-col gap-4">
        <EstadoError
          mensaje="No se pudo cargar el estado de cuenta. Puede que la conexión ya no exista."
          onReintentar={() => void refetch()}
        />
        <div>
          <Link to="/mora" className={CLASE_BOTON_SECUNDARIO}>
            Volver al listado de mora
          </Link>
        </div>
      </div>
    )
  }

  const { resumen, titulares, tareas, cortes, meses } = data

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <Link
            to="/mora"
            aria-label="Volver"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Volver
          </Link>
          <div className="min-w-0">
            <p className="font-mono text-xs text-slate-500">
              {data.clave ?? 'Sin clave'} · conexión #{data.id_pegue}
            </p>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900 sm:text-2xl">
              {data.ubicacion ?? 'Sin lugar'}
              <EtiquetaMora estado={data.estado} />
              {data.estado !== 'CORTADA' && <EtiquetaCorte cortada={data.cortada} />}
            </h1>
          </div>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1 sm:flex-none">
            <label htmlFor="estado-cuenta-anio" className="mb-1 block text-sm font-medium text-slate-700">
              Año
            </label>
            <select
              id="estado-cuenta-anio"
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
              className={`${CLASE_INPUT} sm:w-32`}
            >
              {ANIOS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={() => window.print()} className={CLASE_BOTON_SECUNDARIO}>
            Imprimir
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase text-slate-500">
          Buscar otra conexión
        </h2>
        <form onSubmit={alBuscar} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0 flex-1 sm:min-w-56">
            <label htmlFor="buscar-estado-cuenta" className="mb-1 block text-sm font-medium text-slate-700">
              Abonado, clave o identidad
            </label>
            <input
              id="buscar-estado-cuenta"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Ej. María, 0801…, A-00001"
              className={CLASE_INPUT}
            />
          </div>
          <button type="submit" className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}>
            Buscar
          </button>
        </form>
        {q && (
          <div className="mt-3">
            {conexiones.isPending && <EstadoCarga texto="Buscando conexiones…" />}
            {conexiones.isError && (
              <p role="alert" className="text-sm text-red-700">
                No se pudo buscar. Intente de nuevo.
              </p>
            )}
            {conexiones.data && conexiones.data.items.length === 0 && (
              <p className="text-sm text-slate-600">Ninguna conexión coincide con «{q}».</p>
            )}
            {conexiones.data && conexiones.data.items.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm">
                {conexiones.data.items.map((c) => (
                  <li key={c.id_pegue}>
                    <button
                      type="button"
                      onClick={() => navigate(`/mora/estado/${c.id_pegue}`)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <span>
                        <span className="font-medium text-slate-900">
                          {c.titular?.nombre_completo ?? 'Sin titular'}
                        </span>{' '}
                        <span className="font-mono text-xs text-slate-500">
                          {c.titular?.clave ?? `#${c.id_pegue}`}
                        </span>
                      </span>
                      <span className="text-slate-600">{c.ubicacion ?? 'Sin lugar'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Pagado en {data.anio}</dt>
          <dd className={`mt-1 text-lg font-semibold text-slate-900 ${CLASE_MONTO}`}>
            {formatoMonto(resumen.pagado_en_anio)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Pendiente en {data.anio}</dt>
          <dd className={`mt-1 text-lg font-semibold text-slate-900 ${CLASE_MONTO}`}>
            {formatoMonto(resumen.pendiente_en_anio)}
          </dd>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <dt className="text-amber-800">Deuda total (todos los años)</dt>
          <dd className={`mt-1 text-lg font-semibold text-amber-900 ${CLASE_MONTO}`}>
            {formatoMonto(resumen.adeudado_total)}
          </dd>
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
          <dt className="text-teal-700">Saldo de conexión</dt>
          <dd className={`mt-1 text-lg font-semibold text-teal-900 ${CLASE_MONTO}`}>
            {formatoMonto(data.saldo_conexion)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Último mes pagado</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {resumen.ultimo_mes_pagado
              ? formatoPeriodo(resumen.ultimo_mes_pagado.anio, resumen.ultimo_mes_pagado.mes)
              : 'Sin pagos'}
          </dd>
        </div>
      </dl>

      <p className="text-sm text-slate-600">
        Meses vencidos: <strong>{resumen.meses_vencidos}</strong> (moroso desde{' '}
        {data.umbral_meses}) · costo de conexión{' '}
        <span className={CLASE_MONTO}>{formatoMonto(data.costo_conexion)}</span> ·{' '}
        {resumen.generado_hasta
          ? `mensualidades generadas hasta ${resumen.generado_hasta}`
          : 'aún no se han generado mensualidades'}
        .
      </p>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
          Pagos del año ({data.anio})
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {meses.map((m) => (
            <CuadriculaMes key={m.mes} mes={m} />
          ))}
        </ul>
        <p className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
          <span>Pendiente: mensualidad generada sin pagar.</span>
          <span>Sin generar: la junta aún no creó ese mes.</span>
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
            Titulares (RF-04)
          </h2>
          {titulares.length === 0 ? (
            <p className="text-sm text-slate-600">Sin titularidades registradas.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {titulares.map((t) => (
                <li
                  key={`${t.persona.id_persona}-${t.fecha_inicio}`}
                  className={`rounded-lg border p-3 ${
                    t.vigente ? 'border-teal-300 bg-teal-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">
                      {t.persona.nombre_completo}
                    </span>
                    <span className="font-mono text-xs text-slate-500">{t.persona.clave}</span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {t.fecha_inicio} → {t.fecha_fin ?? 'vigente'}
                    {t.vigente ? ' (titular vigente)' : ''}
                  </p>
                  {t.motivo && <p className="text-xs text-slate-500">Motivo: {t.motivo}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
              Cortes anteriores
            </h2>
            {cortes.length === 0 ? (
              <p className="text-sm text-slate-600">Sin cortes registrados.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm text-slate-700">
                {cortes.map((c) => (
                  <li key={c.fecha_corte} className="rounded-lg border border-slate-200 p-3">
                    <p>
                      Cortado el <strong>{c.fecha_corte}</strong>
                      {c.fecha_reconexion ? ` · reconectado el ${c.fecha_reconexion}` : ' · sigue cortado'}
                    </p>
                    {c.motivo && <p className="text-xs text-slate-500">Motivo: {c.motivo}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
              Tareas en especie
            </h2>
            {tareas.length === 0 ? (
              <p className="text-sm text-slate-600">Sin tareas registradas.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm text-slate-700">
                {tareas.map((t, i) => (
                  <li
                    key={`${t.fecha}-${i}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                  >
                    <span>
                      {t.descripcion}
                      <span className="block text-xs text-slate-500">{t.fecha}</span>
                    </span>
                    <span className={`font-semibold ${CLASE_MONTO}`}>
                      {formatoMonto(t.valor_equivalente)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}

/** Una casilla de la cuadrícula: pagada con recibo, pendiente o sin generar. */
function CuadriculaMes({ mes }: { mes: MesEstadoCuenta }) {
  const clases =
    mes.estado === 'PAGADA'
      ? 'border-teal-300 bg-teal-50'
      : mes.estado === 'PENDIENTE'
        ? 'border-amber-300 bg-amber-50'
        : 'border-dashed border-slate-200 bg-slate-50'

  return (
    <li className={`flex min-h-28 flex-col gap-1 rounded-lg border p-3 ${clases}`}>
      <p className="text-xs font-semibold uppercase text-slate-500">{nombreMes(mes.mes)}</p>
      {mes.estado === 'SIN_GENERAR' && (
        <p className="text-sm text-slate-500">Sin generar</p>
      )}
      {mes.estado === 'PENDIENTE' && (
        <>
          <p className="text-sm font-medium text-amber-900">Pendiente</p>
          <p className={`text-sm font-semibold text-amber-900 ${CLASE_MONTO}`}>
            {formatoMonto(mes.monto ?? '0')}
          </p>
        </>
      )}
      {mes.estado === 'PAGADA' && (
        <>
          <p className={`text-sm font-semibold text-teal-900 ${CLASE_MONTO}`}>
            {formatoMonto(mes.monto ?? '0')}
          </p>
          <p className="text-xs text-teal-800">{mes.fecha_pago}</p>
          <p className="font-mono text-xs text-teal-800">
            Recibo {String(mes.numero_recibo ?? 0).padStart(6, '0')}
          </p>
          {mes.anulado && (
            <span className="text-xs font-semibold text-red-700">Recibo anulado</span>
          )}
        </>
      )}
    </li>
  )
}
