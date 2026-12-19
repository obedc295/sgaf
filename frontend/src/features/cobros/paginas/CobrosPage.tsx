import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useConexiones } from '../../abonados/hooks'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { EtiquetaCorte, EtiquetaEstado } from '../../abonados/componentes/Etiquetas'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { descargarRecibo } from '../api'
import { useRecibos, useReintentarArchivo, useTarifas } from '../hooks'
import { FormGenerar } from '../formularios/FormGenerar'
import { FormTarifa } from '../formularios/FormTarifa'
import { FormAnulacion } from '../formularios/FormAnulacion'
import { formatoMonto } from '../utilidades'
import type { ReciboFila } from '../tipos'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'

const POR_PAGINA = 20
type Pestana = 'cobrar' | 'generar' | 'recibos'

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'cobrar', etiqueta: 'Cobrar' },
  { id: 'generar', etiqueta: 'Generar mensualidades' },
  { id: 'recibos', etiqueta: 'Recibos' },
]

/**
 * Sección de cobros (CU-03): buscar la conexión para cobrar, generar el
 * período y revisar/descargar recibos.
 */
export function CobrosPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeTarifas = puede(permisos, 'administrar_tarifas')

  const [pestana, setPestana] = useState<Pestana>('cobrar')
  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  const [tarifasAbiertas, setTarifasAbiertas] = useState(false)

  const { data: conexiones, isPending, isError, refetch } = useConexiones(
    useMemo(() => ({ q: q || undefined, por_pagina: 10 }), [q]),
  )

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setQ(texto.trim())
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Cobros y recibos</h1>
        {puedeTarifas && (
          <button type="button" onClick={() => setTarifasAbiertas(true)} className={CLASE_BOTON_SECUNDARIO}>
            Administrar tarifas
          </button>
        )}
      </div>

      <nav aria-label="Secciones de cobros" className="flex flex-wrap gap-2">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPestana(p.id)}
            aria-current={pestana === p.id ? 'page' : undefined}
            className={
              pestana === p.id
                ? 'rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white'
                : 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50'
            }
          >
            {p.etiqueta}
          </button>
        ))}
      </nav>

      {pestana === 'cobrar' && (
        <section className="flex flex-col gap-4">
          <form
            onSubmit={alBuscar}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="min-w-56 flex-1">
              <label htmlFor="buscar-conexion" className="mb-1 block text-sm font-medium text-slate-700">
                Buscar conexión por nombre, identidad o clave
              </label>
              <input
                id="buscar-conexion"
                type="search"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Ej. María, 0801…, A-00001"
                className={CLASE_INPUT}
              />
            </div>
            <div className="flex gap-2 pb-1">
              <button type="submit" className={CLASE_BOTON_PRIMARIO}>
                Buscar
              </button>
              <button
                type="button"
                onClick={() => {
                  setTexto('')
                  setQ('')
                }}
                disabled={!q}
                className={CLASE_BOTON_SECUNDARIO}
              >
                Limpiar
              </button>
            </div>
          </form>

          {isPending && <EstadoCarga texto="Buscando conexiones…" />}
          {isError && (
            <EstadoError
              mensaje="No se pudo buscar en el padrón."
              onReintentar={() => void refetch()}
            />
          )}
          {conexiones && conexiones.items.length === 0 && (
            <EstadoVacio
              titulo={q ? 'Sin resultados' : 'Busque la conexión a cobrar'}
              mensaje={
                q
                  ? 'Ninguna conexión coincide con la búsqueda. Ajuste el texto o limpie el filtro.'
                  : 'Escriba el nombre del abonado, su identidad o la clave (A-00001) para abrir la pantalla de cobro.'
              }
            />
          )}
          {conexiones && conexiones.items.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Conexión</th>
                    <th className="px-4 py-3">Titular</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Personas</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {conexiones.items.map((c) => (
                    <tr key={c.id_pegue} className="align-top hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-slate-500">#{c.id_pegue}</span>
                        <p className="font-medium text-slate-900">{c.ubicacion ?? 'Sin lugar'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {c.titular?.nombre_completo ?? 'Sin titular'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex flex-wrap gap-1.5">
                          <EtiquetaEstado estado={c.estado} />
                          <EtiquetaCorte cortada={c.cortada} />
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.num_personas === null ? 'Sin registrar' : c.num_personas}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/cobros/${c.id_pegue}`}
                          className="font-medium text-teal-700 hover:underline"
                        >
                          Cobrar
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {pestana === 'generar' && (
        <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-1 text-base font-semibold text-slate-900">
            Generar mensualidades del período
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            Crea el cargo de cada conexión activa con la tarifa vigente de ese momento (el monto
            queda congelado). Las conexiones sin número de personas solo se omiten cuando la tarifa
            cobra por persona; con cargo fijo se generan con el cargo base. No se generan meses
            futuros.
          </p>
          <FormGenerar />
        </section>
      )}

      {pestana === 'recibos' && <ListadoRecibos />}

      {tarifasAbiertas && (
        <Modal titulo="Tarifas" onCerrar={() => setTarifasAbiertas(false)} ancho="max-w-2xl">
          <ListadoTarifas puedeCrear={puedeTarifas} onCerrar={() => setTarifasAbiertas(false)} />
        </Modal>
      )}
    </div>
  )
}

/** Listado y alta de tarifas (RF-02, D-026). */
function ListadoTarifas({ puedeCrear, onCerrar }: { puedeCrear: boolean; onCerrar: () => void }) {
  const { data, isPending, isError, refetch } = useTarifas()
  const [crear, setCrear] = useState(false)

  if (isPending) return <EstadoCarga texto="Cargando tarifas…" />
  if (isError) {
    return <EstadoError mensaje="No se pudo cargar las tarifas." onReintentar={() => void refetch()} />
  }

  return (
    <div className="flex flex-col gap-4">
      {(data ?? []).length === 0 ? (
        <EstadoVacio
          titulo="Sin tarifas"
          mensaje="Cree la primera tarifa: el cargo base y el valor por persona definen cada mensualidad."
        />
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {(data ?? []).map((t) => (
            <li
              key={t.id_tarifa}
              className={`rounded-lg border p-3 ${
                t.activa ? 'border-teal-300 bg-teal-50' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">{t.descripcion}</span>
                {t.activa && (
                  <span className="rounded-full bg-teal-700 px-2 py-0.5 text-xs font-semibold text-white">
                    Vigente
                  </span>
                )}
              </div>
              <p className="mt-1 text-slate-600">
                Cargo base {formatoMonto(t.cargo_base)} + {formatoMonto(t.valor_x_persona)} por
                persona · desde {t.vigente_desde}
              </p>
            </li>
          ))}
        </ul>
      )}

      {puedeCrear && !crear && (
        <button type="button" onClick={() => setCrear(true)} className={CLASE_BOTON_PRIMARIO}>
          Nueva tarifa
        </button>
      )}
      {puedeCrear && crear && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-800">Nueva tarifa vigente</h3>
          <FormTarifa
            onExito={() => {
              setCrear(false)
              onCerrar()
            }}
          />
        </div>
      )}
    </div>
  )
}

/** Búsqueda, descarga, reintento y anulación de recibos (CU-03 2d, 2e). */
function ListadoRecibos() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeAnular = puede(permisos, 'anular_ingresos')

  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  const [pagina, setPagina] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [anulando, setAnulando] = useState<ReciboFila | null>(null)
  const reintentar = useReintentarArchivo()

  const filtros = useMemo(
    () => ({ q: q || undefined, pagina, por_pagina: POR_PAGINA }),
    [q, pagina],
  )
  const { data, isPending, isError, refetch } = useRecibos(filtros)

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setQ(texto.trim())
    setPagina(1)
  }

  const alDescargar = async (id: number) => {
    setError(null)
    try {
      await descargarRecibo(id)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo descargar el PDF.')
    }
  }

  const alReintentar = async (id: number) => {
    setError(null)
    try {
      await reintentar.mutateAsync(id)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo regenerar el PDF.')
    }
  }

  const totalPaginas = Math.max(1, Math.ceil((data?.total ?? 0) / POR_PAGINA))

  return (
    <section className="flex flex-col gap-4">
      <form
        onSubmit={alBuscar}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="buscar-recibo" className="mb-1 block text-sm font-medium text-slate-700">
            Buscar recibo
          </label>
          <input
            id="buscar-recibo"
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Número, pagador, abonado o concepto"
            className={CLASE_INPUT}
          />
        </div>
        <div className="flex gap-2 pb-1">
          <button type="submit" className={CLASE_BOTON_PRIMARIO}>
            Buscar
          </button>
          <button
            type="button"
            onClick={() => {
              setTexto('')
              setQ('')
              setPagina(1)
            }}
            disabled={!q}
            className={CLASE_BOTON_SECUNDARIO}
          >
            Limpiar
          </button>
        </div>
      </form>

      <AlertaError mensaje={error} />
      {aviso && (
        <output
          aria-live="polite"
          className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900"
        >
          {aviso}
        </output>
      )}

      {isPending && <EstadoCarga texto="Cargando recibos…" />}
      {isError && (
        <EstadoError mensaje="No se pudo cargar los recibos." onReintentar={() => void refetch()} />
      )}
      {data && data.items.length === 0 && (
        <EstadoVacio
          titulo={q ? 'Sin resultados' : 'Aún no hay recibos'}
          mensaje={
            q
              ? 'Ningún recibo coincide con la búsqueda.'
              : 'Los recibos emitidos aparecerán aquí con su PDF para descargar.'
          }
        />
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Número</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Pagador</th>
                <th className="px-4 py-3">Concepto</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((r) => (
                <tr key={r.id_recibo} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {String(r.numero).padStart(6, '0')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.fecha_emision}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{r.nombre_pagador}</td>
                  <td className="px-4 py-3 text-slate-600">{r.concepto}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    {formatoMonto(r.monto)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      {r.anulado ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-red-500" />
                            Anulado
                          </span>
                          {r.motivo_anulacion && (
                            <span className="max-w-44 text-xs text-slate-500">
                              {r.motivo_anulacion}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          {r.archivo_disponible ? (
                            <button
                              type="button"
                              onClick={() => void alDescargar(r.id_recibo)}
                              className="font-medium text-teal-700 hover:underline"
                            >
                              Descargar PDF
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void alReintentar(r.id_recibo)}
                              disabled={reintentar.isPending}
                              className="font-medium text-amber-700 hover:underline"
                            >
                              Generar PDF
                            </button>
                          )}
                          {puedeAnular && (
                            <button
                              type="button"
                              onClick={() => {
                                setAviso(null)
                                setAnulando(r)
                              }}
                              className="font-medium text-red-700 hover:underline"
                            >
                              Anular
                            </button>
                          )}
                        </>
                      )}
                    </div>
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

      {anulando && (
        <Modal titulo="Anular ingreso" onCerrar={() => setAnulando(null)}>
          <FormAnulacion
            recibo={anulando}
            onCerrar={() => setAnulando(null)}
            onExito={(resultado) => {
              setAnulando(null)
              setAviso(
                `Ingreso anulado. ${resultado.mensualidades_liberadas} mensualidad(es) volvieron a quedar pendientes.`,
              )
            }}
          />
        </Modal>
      )}
    </section>
  )
}
