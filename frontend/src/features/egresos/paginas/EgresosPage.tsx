import { useMemo, useState, type FormEvent } from 'react'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { formatoMonto } from '../../cobros/utilidades'
import { descargarArchivoComprobante } from '../api'
import { useConceptosEgreso, useEgresos } from '../hooks'
import { FormEgreso } from '../formularios/FormEgreso'
import { FormAnulacionEgreso } from '../formularios/FormAnulacionEgreso'
import type { Egreso, FiltrosEgresos } from '../tipos'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'

const POR_PAGINA = 20

/**
 * Sección de egresos (CU-05): consulta con filtros y totales por tipo de
 * gasto, registro con comprobante obligatorio y anulación controlada.
 */
export function EgresosPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeEscribir = puede(permisos, 'gestionar_egresos')

  const [campos, setCampos] = useState({
    fecha_desde: '',
    fecha_hasta: '',
    proveedor: '',
    id_concepto: '',
  })
  const [filtros, setFiltros] = useState<FiltrosEgresos>({ pagina: 1 })
  const [pagina, setPagina] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [registrando, setRegistrando] = useState(false)
  const [anulando, setAnulando] = useState<Egreso | null>(null)

  const { data: conceptos } = useConceptosEgreso()

  const consulta = useMemo<FiltrosEgresos>(
    () => ({ ...filtros, pagina, por_pagina: POR_PAGINA }),
    [filtros, pagina],
  )
  const { data, isPending, isError, refetch } = useEgresos(consulta)

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setFiltros({
      fecha_desde: campos.fecha_desde || undefined,
      fecha_hasta: campos.fecha_hasta || undefined,
      proveedor: campos.proveedor.trim() || undefined,
      id_concepto: campos.id_concepto ? Number(campos.id_concepto) : undefined,
    })
    setPagina(1)
  }

  const alDescargar = async (idComprobante: number) => {
    setError(null)
    try {
      await descargarArchivoComprobante(idComprobante)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo descargar el archivo.')
    }
  }

  const totalPaginas = Math.max(1, Math.ceil((data?.total ?? 0) / POR_PAGINA))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Egresos</h1>
        {puedeEscribir && (
          <button
            type="button"
            onClick={() => {
              setAviso(null)
              setRegistrando(true)
            }}
            className={CLASE_BOTON_PRIMARIO}
          >
            Nuevo egreso
          </button>
        )}
      </div>

      <form
        onSubmit={alBuscar}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="min-w-40">
          <label htmlFor="filtro-desde" className="mb-1 block text-sm font-medium text-slate-700">
            Desde
          </label>
          <input
            id="filtro-desde"
            type="date"
            value={campos.fecha_desde}
            onChange={(e) => setCampos((c) => ({ ...c, fecha_desde: e.target.value }))}
            className={CLASE_INPUT}
          />
        </div>
        <div className="min-w-40">
          <label htmlFor="filtro-hasta" className="mb-1 block text-sm font-medium text-slate-700">
            Hasta
          </label>
          <input
            id="filtro-hasta"
            type="date"
            value={campos.fecha_hasta}
            onChange={(e) => setCampos((c) => ({ ...c, fecha_hasta: e.target.value }))}
            className={CLASE_INPUT}
          />
        </div>
        <div className="min-w-44 flex-1">
          <label htmlFor="filtro-proveedor" className="mb-1 block text-sm font-medium text-slate-700">
            Proveedor
          </label>
          <input
            id="filtro-proveedor"
            type="search"
            value={campos.proveedor}
            onChange={(e) => setCampos((c) => ({ ...c, proveedor: e.target.value }))}
            placeholder="Ej. Ferretería El Progreso"
            className={CLASE_INPUT}
          />
        </div>
        <div className="min-w-44">
          <label htmlFor="filtro-concepto" className="mb-1 block text-sm font-medium text-slate-700">
            Tipo de gasto
          </label>
          <select
            id="filtro-concepto"
            value={campos.id_concepto}
            onChange={(e) => setCampos((c) => ({ ...c, id_concepto: e.target.value }))}
            className={CLASE_INPUT}
          >
            <option value="">Todos</option>
            {(conceptos ?? []).map((c) => (
              <option key={c.id_concepto} value={c.id_concepto}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2 pb-1">
          <button type="submit" className={CLASE_BOTON_PRIMARIO}>
            Filtrar
          </button>
          <button
            type="button"
            onClick={() => {
              setCampos({ fecha_desde: '', fecha_hasta: '', proveedor: '', id_concepto: '' })
              setFiltros({ pagina: 1 })
              setPagina(1)
            }}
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

      {data && (
        <div className="flex flex-wrap gap-3">
          <div className="min-w-44 flex-1 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Total vigente</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">
              {formatoMonto(data.total_vigentes)}
            </p>
          </div>
          <div className="min-w-44 flex-1 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Total anulado</p>
            <p className="mt-1 text-xl font-semibold text-slate-500">
              {formatoMonto(data.total_anulados)}
            </p>
          </div>
          <div className="min-w-56 flex-1 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Por tipo de gasto (vigentes)
            </p>
            <ul className="mt-1 flex flex-col gap-0.5 text-sm text-slate-700">
              {data.totales_por_concepto.length === 0 && (
                <li className="text-slate-500">Sin movimientos en este filtro</li>
              )}
              {data.totales_por_concepto.map((t) => (
                <li key={t.id_concepto} className="flex justify-between gap-3">
                  <span>
                    {t.concepto} ({t.cantidad})
                  </span>
                  <span className="font-medium">{formatoMonto(t.monto)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {isPending && <EstadoCarga texto="Cargando egresos…" />}
      {isError && (
        <EstadoError mensaje="No se pudo cargar los egresos." onReintentar={() => void refetch()} />
      )}
      {data && data.items.length === 0 && (
        <EstadoVacio
          titulo="Sin egresos"
          mensaje="No hay egresos con los filtros aplicados. Registre un gasto con su comprobante o limpie los filtros."
        />
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Tipo de gasto</th>
                <th className="px-4 py-3">Comprobante</th>
                <th className="px-4 py-3">Descripción</th>
                <th className="px-4 py-3 text-right">Monto</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Autorizante</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((e) => (
                <tr key={e.id_egreso} className="align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3 text-slate-600">{e.fecha}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{e.concepto}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="block font-medium text-slate-800">
                      {e.comprobante.tipo}
                      {e.comprobante.numero_documento
                        ? ` No. ${e.comprobante.numero_documento}`
                        : ''}
                    </span>
                    <span className="text-xs text-slate-500">
                      {e.comprobante.proveedor ?? 'Sin proveedor'} · {e.comprobante.fecha}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {e.descripcion}
                    {e.beneficiario && (
                      <span className="block text-xs text-slate-500">Para {e.beneficiario}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    {formatoMonto(e.monto)}
                  </td>
                  <td className="px-4 py-3">
                    {e.vigente ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-teal-600" />
                        Vigente
                      </span>
                    ) : (
                      <span className="inline-flex flex-col gap-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-red-500" />
                          Anulado
                        </span>
                        {e.motivo_anulacion && (
                          <span className="max-w-40 text-xs text-slate-500">
                            {e.motivo_anulacion}
                          </span>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {e.autorizado_por_nombre ?? `#${e.autorizado_por}`}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      {e.comprobante.archivo && (
                        <button
                          type="button"
                          onClick={() => void alDescargar(e.id_comprobante)}
                          className="font-medium text-teal-700 hover:underline"
                        >
                          Ver comprobante
                        </button>
                      )}
                      {puedeEscribir && e.vigente && (
                        <button
                          type="button"
                          onClick={() => {
                            setAviso(null)
                            setAnulando(e)
                          }}
                          className="font-medium text-red-700 hover:underline"
                        >
                          Anular
                        </button>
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

      {registrando && (
        <Modal titulo="Nuevo egreso" onCerrar={() => setRegistrando(false)} ancho="max-w-2xl">
          <FormEgreso
            onCerrar={() => setRegistrando(false)}
            onExito={(egreso, avisoSubida) => {
              setRegistrando(false)
              setAviso(
                avisoSubida ??
                  `Egreso de ${formatoMonto(egreso.monto)} registrado con su comprobante.`,
              )
            }}
          />
        </Modal>
      )}

      {anulando && (
        <Modal titulo="Anular egreso" onCerrar={() => setAnulando(null)}>
          <FormAnulacionEgreso
            egreso={anulando}
            onCerrar={() => setAnulando(null)}
            onExito={(resultado) => {
              setAnulando(null)
              setAviso(
                `Egreso anulado (L ${Number(resultado.monto).toLocaleString('es-HN', { minimumFractionDigits: 2 })}). Se conserva el registro con su motivo.`,
              )
            }}
          />
        </Modal>
      )}
    </div>
  )
}
