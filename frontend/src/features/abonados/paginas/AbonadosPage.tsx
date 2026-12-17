import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAbonados, useEstadosConexion, useLugares } from '../hooks'
import type { FiltrosPadron } from '../tipos'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../componentes/Modal'
import { EtiquetaCorte, EtiquetaEstado } from '../componentes/Etiquetas'
import { FormAltaAbonado } from '../formularios/FormAltaAbonado'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_INPUT } from '../componentes/campos'

const POR_PAGINA = 20

/**
 * Listado de abonados y conexiones (CU-02 1): búsqueda, filtros, totales y
 * alta en un paso. Las acciones de escritura exigen `gestionar_datos_maestros`.
 */
export function AbonadosPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeGestionar = puede(permisos, 'gestionar_datos_maestros')

  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  const [estado, setEstado] = useState('')
  const [idLugar, setIdLugar] = useState('')
  const [sinPersonas, setSinPersonas] = useState(false)
  const [cortado, setCortado] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [altaAbierta, setAltaAbierta] = useState(false)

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
  const hayFiltros = Boolean(q || estado || idLugar || sinPersonas || cortado)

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Abonados y conexiones</h1>
        {puedeGestionar && (
          <button type="button" onClick={() => setAltaAbierta(true)} className={CLASE_BOTON_PRIMARIO}>
            Nuevo abonado
          </button>
        )}
      </div>

      <form
        onSubmit={alBuscar}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="buscar" className="mb-1 block text-sm font-medium text-slate-700">
            Buscar por nombre, identidad o clave
          </label>
          <input
            id="buscar"
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej. María, 0801…, A-00001"
            className={CLASE_INPUT}
          />
        </div>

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
            className={`${CLASE_INPUT} w-auto`}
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
            className={`${CLASE_INPUT} w-auto`}
          >
            <option value="">Todos</option>
            {(lugares ?? []).map((l) => (
              <option key={l.id_lugar} value={String(l.id_lugar)}>
                {l.ubicacion}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={sinPersonas}
            onChange={(e) => {
              setSinPersonas(e.target.checked)
              setPagina(1)
            }}
          />
          Sin personas registradas
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={cortado}
            onChange={(e) => {
              setCortado(e.target.checked)
              setPagina(1)
            }}
          />
          Con corte abierto
        </label>

        <div className="flex gap-2 pb-1">
          <button type="submit" className={CLASE_BOTON_PRIMARIO}>
            Buscar
          </button>
          <button type="button" onClick={limpiar} className={CLASE_BOTON_SECUNDARIO} disabled={!hayFiltros}>
            Limpiar
          </button>
        </div>
      </form>

      {data && data.totales && (
        <ul className="flex flex-wrap gap-2 text-sm">
          <li className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700">
            <strong>{data.totales.personas}</strong> personas
          </li>
          <li className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700">
            <strong>{data.totales.conexiones}</strong> conexiones
          </li>
          <li className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-800">
            <strong>{data.totales.activas}</strong> activas
          </li>
          <li className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-red-800">
            <strong>{data.totales.cortadas}</strong> cortadas
          </li>
          <li className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-800">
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
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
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
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{fila.persona.clave}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{fila.persona.nombre_completo}</td>
                  <td className="px-4 py-3 text-slate-600">{fila.persona.identidad ?? '—'}</td>
                  <td className="px-4 py-3">
                    {fila.conexiones.length === 0 ? (
                      <span className="text-xs text-slate-400">Sin conexiones</span>
                    ) : (
                      <ul className="flex flex-col gap-1.5">
                        {fila.conexiones.map((c) => (
                          <li key={c.id_pegue} className="flex flex-wrap items-center gap-2 text-xs">
                            <EtiquetaEstado estado={c.estado} />
                            <EtiquetaCorte cortada={c.cortada} />
                            <span className="text-slate-600">{c.ubicacion ?? 'Sin lugar'}</span>
                            <span className="text-slate-400">
                              {c.num_personas === null ? 'personas sin registrar' : `${c.num_personas} persona(s)`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/abonados/${fila.persona.id_persona}`}
                      className="font-medium text-teal-700 hover:underline"
                    >
                      Ver ficha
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

      {altaAbierta && (
        <Modal titulo="Nuevo abonado (persona + conexión + titular)" onCerrar={() => setAltaAbierta(false)}>
          <FormAltaAbonado onExito={() => setAltaAbierta(false)} />
        </Modal>
      )}
    </div>
  )
}
