import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAbonados, useEstadosConexion, useLugares } from '../hooks'
import type { FiltrosPadron } from '../tipos'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../componentes/Modal'
import { EtiquetaEstadoConexion } from '../componentes/Etiquetas'
import { FormAltaAbonado } from '../formularios/FormAltaAbonado'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { descargarAbonadosCsv } from '../../informes/api'
import { AlertaError } from '../componentes/AlertaError'
import {
  CLASE_BOTON_ACCION_TARJETA,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../componentes/campos'

const POR_PAGINA = 20

/**
 * Listado de abonados y conexiones (CU-02 1): búsqueda, filtros, totales y
 * alta en un paso. Las acciones de escritura exigen `gestionar_datos_maestros`.
 */
export function AbonadosPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeGestionar = puede(permisos, 'gestionar_datos_maestros')
  const puedeExportar = puede(permisos, 'exportar_informes')

  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  const [estado, setEstado] = useState('')
  const [idLugar, setIdLugar] = useState('')
  const [sinPersonas, setSinPersonas] = useState(false)
  const [cortado, setCortado] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false)
  const [altaAbierta, setAltaAbierta] = useState(false)
  const [errorExportar, setErrorExportar] = useState<string | null>(null)

  const { data: estados } = useEstadosConexion()
  const { data: lugares } = useLugares()

  const filtros = useMemo<FiltrosPadron>(
    () => ({
      q: q || undefined,
      estado: estado || undefined,
      id_lugar: idLugar ? Number(idLugar) : undefined,
      sin_personas: sinPersonas || undefined,
      cortado: cortado || undefined,
      pagina,
      por_pagina: POR_PAGINA,
    }),
    [q, estado, idLugar, sinPersonas, cortado, pagina],
  )

  const { data, isPending, isError, refetch } = useAbonados(filtros)

  const totalPaginas = Math.max(1, Math.ceil((data?.total ?? 0) / POR_PAGINA))
  const cantidadFiltrosAvanzados =
    (estado ? 1 : 0) + (idLugar ? 1 : 0) + (sinPersonas ? 1 : 0) + (cortado ? 1 : 0)
  const hayFiltros = Boolean(q || cantidadFiltrosAvanzados > 0)

  const limpiar = () => {
    setTexto('')
    setQ('')
    setEstado('')
    setIdLugar('')
    setSinPersonas(false)
    setCortado(false)
    setPagina(1)
  }

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setQ(texto.trim())
    setPagina(1)
  }

  const alExportar = async () => {
    setErrorExportar(null)
    try {
      await descargarAbonadosCsv({
        q: q || undefined,
        estado: estado || undefined,
        id_lugar: idLugar || undefined,
        sin_personas: sinPersonas ? 'true' : undefined,
        cortado: cortado ? 'true' : undefined,
      })
    } catch (err) {
      setErrorExportar(
        err instanceof ErrorApi ? err.message : 'No se pudo exportar el listado de abonados.',
      )
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Abonados y conexiones</h1>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {puedeExportar && (
            <button
              type="button"
              onClick={() => void alExportar()}
              className={CLASE_BOTON_SECUNDARIO}
            >
              Exportar CSV
            </button>
          )}
          {puedeGestionar && (
            <button type="button" onClick={() => setAltaAbierta(true)} className={CLASE_BOTON_PRIMARIO}>
              Nuevo abonado
            </button>
          )}
        </div>
      </div>

      <AlertaError mensaje={errorExportar} />

      <form
        onSubmit={alBuscar}
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <label htmlFor="buscar" className="sr-only">
              Buscar por nombre, identidad o clave
            </label>
            <input
              id="buscar"
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por nombre, identidad o clave…"
              className={CLASE_INPUT}
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className={`${CLASE_BOTON_PRIMARIO} flex-1 sm:flex-none`}>
              Buscar
            </button>
            <button
              type="button"
              aria-expanded={filtrosAbiertos}
              onClick={() => setFiltrosAbiertos((abierto) => !abierto)}
              className={`${CLASE_BOTON_SECUNDARIO} inline-flex items-center gap-1.5 whitespace-nowrap`}
            >
              Filtros
              {cantidadFiltrosAvanzados > 0 && (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-teal-700 text-[11px] font-semibold text-white">
                  {cantidadFiltrosAvanzados}
                </span>
              )}
            </button>
          </div>
        </div>

        {filtrosAbiertos && (
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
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
                  <option value="">Todos</option>
                  {(estados ?? []).map((e) => (
                    <option key={e.id_estado_pegue} value={e.nombre}>
                      {e.nombre === 'ACTIVO' ? 'Activas' : 'Inactivas'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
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
                  <option value="">Todos</option>
                  {(lugares ?? []).map((l) => (
                    <option key={l.id_lugar} value={String(l.id_lugar)}>
                      {l.ubicacion}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <label className="flex min-h-[36px] items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={sinPersonas}
                    onChange={(e) => {
                      setSinPersonas(e.target.checked)
                      setPagina(1)
                    }}
                  />
                  Sin personas registradas
                </label>
                <label className="flex min-h-[36px] items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0"
                    checked={cortado}
                    onChange={(e) => {
                      setCortado(e.target.checked)
                      setPagina(1)
                    }}
                  />
                  Con corte abierto
                </label>
              </div>

              <button
                type="button"
                onClick={limpiar}
                className={CLASE_BOTON_SECUNDARIO}
                disabled={!hayFiltros}
              >
                Limpiar filtros
              </button>
            </div>
          </div>
        )}
      </form>

      {data && data.totales && (
        <ul className="flex flex-nowrap gap-2 overflow-x-auto whitespace-nowrap pb-1 text-sm">
          <li className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700">
            <strong>{data.totales.personas}</strong> personas
          </li>
          <li className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700">
            <strong>{data.totales.conexiones}</strong> conexiones
          </li>
          <li className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-800">
            <strong>{data.totales.activas}</strong> activas
          </li>
          <li className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-red-800">
            <strong>{data.totales.cortadas}</strong> cortadas
          </li>
          <li className="shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-800">
            <strong>{data.totales.sin_personas}</strong> sin personas
          </li>
        </ul>
      )}

      {isPending && <EstadoCarga texto="Cargando abonados…" />}
      {isError && <EstadoError mensaje="No se pudo cargar el listado de abonados." onReintentar={() => void refetch()} />}

      {data && data.items.length === 0 && (
        <EstadoVacio
          titulo={hayFiltros ? 'Sin resultados' : 'Aún no hay abonados'}
          mensaje={
            hayFiltros
              ? 'Ningún abonado coincide con los filtros aplicados. Ajuste la búsqueda o limpie los filtros.'
              : 'Registre el primer abonado con su conexión y titular vigente.'
          }
        >
          {hayFiltros ? (
            <button type="button" onClick={limpiar} className={CLASE_BOTON_SECUNDARIO}>
              Limpiar filtros
            </button>
          ) : (
            puedeGestionar && (
              <button
                type="button"
                onClick={() => setAltaAbierta(true)}
                className={CLASE_BOTON_PRIMARIO}
              >
                Nuevo abonado
              </button>
            )
          )}
        </EstadoVacio>
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((fila) => (
              <li
                key={fila.persona.id_persona}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{fila.persona.nombre_completo}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Identidad: {fila.persona.identidad ?? 'Sin registrar'}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-medium text-slate-600">
                    {fila.persona.clave}
                  </span>
                </div>

                {fila.conexiones.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin conexiones registradas</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {fila.conexiones.map((c) => (
                      <li
                        key={c.id_pegue}
                        className="flex flex-col gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">
                            {c.ubicacion ?? 'Sin lugar'}
                          </span>
                          <EtiquetaEstadoConexion estado={c.estado} cortada={c.cortada} />
                        </div>
                        <span className="text-slate-500">
                          {c.num_personas === null
                            ? 'Personas sin registrar'
                            : `${c.num_personas} persona(s)`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <Link
                  to={`/abonados/${fila.persona.id_persona}`}
                  className={CLASE_BOTON_ACCION_TARJETA}
                >
                  Ver ficha
                </Link>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Clave</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Identidad</th>
                  <th className="px-4 py-3">Conexiones</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((fila) => (
                  <tr key={fila.persona.id_persona} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                      {fila.persona.clave}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {fila.persona.nombre_completo}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {fila.persona.identidad ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      {fila.conexiones.length === 0 ? (
                        <span className="text-xs text-slate-500">Sin conexiones</span>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {fila.conexiones.map((c) => (
                            <li key={c.id_pegue} className="flex flex-wrap items-center gap-2 text-xs">
                              <EtiquetaEstadoConexion estado={c.estado} cortada={c.cortada} />
                              <span className="text-slate-700">{c.ubicacion ?? 'Sin lugar'}</span>
                              <span className="text-slate-500">
                                {c.num_personas === null
                                  ? 'personas sin registrar'
                                  : `${c.num_personas} persona(s)`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/abonados/${fila.persona.id_persona}`}
                        className="whitespace-nowrap font-medium text-teal-700 hover:underline"
                      >
                        Ver ficha
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {data && data.total > POR_PAGINA && (
        <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <button
            type="button"
            className={CLASE_BOTON_SECUNDARIO}
            disabled={pagina <= 1}
            onClick={() => setPagina((p) => Math.max(1, p - 1))}
          >
            Anterior
          </button>
          <span className="text-center text-xs sm:text-sm">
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

      {altaAbierta && (
        <Modal titulo="Nuevo abonado (persona + conexión + titular)" onCerrar={() => setAltaAbierta(false)}>
          <FormAltaAbonado onExito={() => setAltaAbierta(false)} />
        </Modal>
      )}
    </div>
  )
}
