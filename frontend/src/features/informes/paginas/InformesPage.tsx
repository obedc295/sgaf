import { useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { formatoFechaDMY, formatoMonto, nombreMes } from '../../cobros/utilidades'
import {
  useConciliaciones,
  useCrearConciliacion,
  useInformeFinanciero,
  usePreviewConciliacion,
  useReporteRegularizaciones,
} from '../hooks'
import type { FiltrosRegularizaciones, InformeFinanciero, TotalConcepto } from '../tipos'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'
import { descargarAbonadosCsv, descargarInformeFinanciero, descargarMorososCsv } from '../api'

const ANIO_ACTUAL = new Date().getFullYear()
const MES_ACTUAL = new Date().getMonth() + 1

/**
 * Informes y exportaciones (Fase 10: RF-12 y RF-14): Informe Financiero
 * General del período elegido con sus desgloses, descarga en PDF y
 * exportación CSV, y conciliación de talonarios (CU-05 2f). Lectura con
 * `ver_informes`; exportar exige `exportar_informes` y registrar la
 * conciliación `gestionar_cierres` (el servidor sigue siendo la autoridad).
 */
export function InformesPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeExportar = puede(permisos, 'exportar_informes')

  const [anio, setAnio] = useState(ANIO_ACTUAL)
  const [mes, setMes] = useState<number | null>(MES_ACTUAL)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const informe = useInformeFinanciero(anio, mes)

  const descargar = async (accion: () => Promise<void>, que: string) => {
    setError(null)
    try {
      await accion()
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : `No se pudo descargar ${que}.`)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Informes y exportaciones</h1>
          <p className="mt-1 text-sm text-slate-600">
            Informe Financiero General del período y conciliación de talonarios.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
          <div>
            <label htmlFor="informe-anio" className="mb-1 block text-sm font-medium text-slate-700">
              Año
            </label>
            <select
              id="informe-anio"
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
              className={`${CLASE_INPUT} sm:w-32`}
            >
              {[ANIO_ACTUAL - 1, ANIO_ACTUAL, ANIO_ACTUAL + 1].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="informe-mes" className="mb-1 block text-sm font-medium text-slate-700">
              Mes
            </label>
            <select
              id="informe-mes"
              value={mes ?? ''}
              onChange={(e) => setMes(e.target.value === '' ? null : Number(e.target.value))}
              className={`${CLASE_INPUT} sm:w-40`}
            >
              <option value="">Todos</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {nombreMes(m)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <AlertaError mensaje={error} />
      {aviso && (
        <output
          aria-live="polite"
          className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900"
        >
          {aviso}
        </output>
      )}

      <section aria-label="Exportaciones" className="flex flex-wrap gap-2">
        {puedeExportar && (
          <>
            <button
              type="button"
              className={CLASE_BOTON_SECUNDARIO}
              disabled={mes === null}
              onClick={() =>
                void descargar(() => descargarInformeFinanciero(anio, mes as number), 'el informe')
              }
            >
              Descargar informe (PDF)
            </button>
            <button
              type="button"
              className={CLASE_BOTON_SECUNDARIO}
              disabled={mes === null}
              onClick={() =>
                void descargar(() => descargarAbonadosCsv(), 'el listado de abonados')
              }
            >
              Abonados (CSV)
            </button>
            <button
              type="button"
              className={CLASE_BOTON_SECUNDARIO}
              onClick={() => void descargar(() => descargarMorososCsv(), 'el reporte de mora')}
            >
              Morosos (CSV)
            </button>
          </>
        )}
        {!puedeExportar && (
          <p className="text-sm text-slate-500">
            Su rol puede consultar los informes; la descarga de archivos está disponible para
            tesorería, fiscalía, presidencia y administración.
          </p>
        )}
      </section>

      {mes === null && (
        <EstadoVacio
          titulo="Elija un período"
          mensaje="Seleccione un mes para ver el Informe Financiero General; el año y el mes se aplican a todos los indicadores."
        />
      )}

      {mes !== null && informe.isPending && <EstadoCarga texto="Calculando el informe…" />}
      {mes !== null && informe.isError && (
        <EstadoError
          mensaje="No se pudo calcular el informe financiero."
          onReintentar={() => void informe.refetch()}
        />
      )}
      {mes !== null && informe.data && <PanelInforme informe={informe.data} />}

      <SeccionConciliacion
        puedeEscribir={puede(permisos, 'gestionar_cierres')}
        onError={setError}
        onAviso={setAviso}
      />

      <SeccionRegularizaciones />
    </div>
  )
}

function SeccionRegularizaciones() {
  const [estado, setEstado] = useState<'' | 'ACTIVA' | 'ANULADA'>('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')

  const filtros: FiltrosRegularizaciones = {
    estado: estado || undefined,
    fecha_desde: fechaDesde || undefined,
    fecha_hasta: fechaHasta || undefined,
  }
  const { data, isPending, isError, refetch } = useReporteRegularizaciones(filtros)

  return (
    <section
      aria-label="Regularizaciones históricas"
      className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-slate-900">
          Regularizaciones históricas (sin movimiento de caja)
        </h2>
        <p className="text-sm text-slate-600">
          Consulta consolidada de meses cubiertos con recibos físicos anteriores. No suman al
          saldo ni al Control de Ingresos y Egresos.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="reg-rep-estado" className="mb-1 block text-sm font-medium text-slate-700">
            Estado
          </label>
          <select
            id="reg-rep-estado"
            value={estado}
            onChange={(e) => setEstado(e.target.value as '' | 'ACTIVA' | 'ANULADA')}
            className={CLASE_INPUT}
          >
            <option value="">Todas</option>
            <option value="ACTIVA">Activas</option>
            <option value="ANULADA">Anuladas</option>
          </select>
        </div>
        <div>
          <label htmlFor="reg-rep-desde" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha doc. desde
          </label>
          <input
            id="reg-rep-desde"
            type="date"
            value={fechaDesde}
            onChange={(e) => setFechaDesde(e.target.value)}
            className={CLASE_INPUT}
          />
        </div>
        <div>
          <label htmlFor="reg-rep-hasta" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha doc. hasta
          </label>
          <input
            id="reg-rep-hasta"
            type="date"
            value={fechaHasta}
            onChange={(e) => setFechaHasta(e.target.value)}
            className={CLASE_INPUT}
          />
        </div>
      </div>

      {isPending && <EstadoCarga texto="Cargando regularizaciones…" />}
      {isError && (
        <EstadoError
          mensaje="No se pudo cargar el reporte de regularizaciones."
          onReintentar={() => void refetch()}
        />
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tarjeta titulo="Registros activos" valor={String(data.total_activos)} acento="teal" />
            <Tarjeta titulo="Meses cubiertos (activos)" valor={String(data.total_meses_cubiertos)} />
            <Tarjeta
              titulo="Monto estimado cubierto"
              valor={formatoMonto(data.monto_estimado_total)}
            />
          </div>

          {data.items.length === 0 ? (
            <p className="text-sm text-slate-500">
              No hay regularizaciones registradas para los filtros seleccionados.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Conexión</th>
                    <th className="px-3 py-2">Período</th>
                    <th className="px-3 py-2 text-center">Meses</th>
                    <th className="px-3 py-2 text-right">Monto est.</th>
                    <th className="px-3 py-2">Referencia / Fecha</th>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((r) => {
                    const anulada = r.estado === 'ANULADA'
                    return (
                      <tr key={r.id} className={anulada ? 'bg-red-50/40' : undefined}>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-mono text-xs text-slate-500">#{r.id_pegue}</span>
                          {r.titular_nombre && (
                            <p className="text-xs font-medium text-slate-800">{r.titular_nombre}</p>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-slate-800">
                          {r.periodo_desde} → {r.periodo_hasta}
                        </td>
                        <td className="px-3 py-2 text-center text-slate-700">
                          {r.meses_cubiertos}
                        </td>
                        <td className={`px-3 py-2 text-right text-slate-800 ${CLASE_MONTO}`}>
                          {formatoMonto(r.monto_estimado)}
                        </td>
                        <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-700">
                          <div>{r.referencia_documento}</div>
                          <div className="text-slate-500">
                            {formatoFechaDMY(r.fecha_documento)}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                              anulada
                                ? 'border border-red-200 bg-red-50 text-red-700'
                                : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {anulada ? 'Anulada' : 'Activa'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          <div>{r.motivo}</div>
                          {anulada && r.motivo_anulacion && (
                            <div className="mt-1 text-red-700">
                              Anulación: {r.motivo_anulacion}
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function PanelInforme({ informe }: { informe: InformeFinanciero }) {
  const cerrado = informe.estado === 'CERRADO'
  return (
    <section aria-label={`Informe de ${informe.periodo}`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          Informe financiero de {informe.periodo}
        </h2>
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
            cerrado
              ? 'border border-slate-300 bg-slate-100 text-slate-700'
              : 'border border-teal-200 bg-teal-50 text-teal-800'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${cerrado ? 'bg-slate-500' : 'bg-teal-600'}`}
          />
          {cerrado ? 'Mes cerrado' : 'Mes abierto'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta
          titulo="Saldo inicial"
          valor={informe.saldo_inicial === null ? '—' : formatoMonto(informe.saldo_inicial)}
        />
        <Tarjeta
          titulo="Ingresos vigentes"
          valor={`${formatoMonto(informe.ingresos.vigentes_monto)} (${informe.ingresos.vigentes_cantidad})`}
          acento="teal"
        />
        <Tarjeta
          titulo="Egresos vigentes"
          valor={`${formatoMonto(informe.egresos.vigentes_monto)} (${informe.egresos.vigentes_cantidad})`}
        />
        <Tarjeta
          titulo="Saldo final"
          valor={informe.saldo_final === null ? '—' : formatoMonto(informe.saldo_final)}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Desglose
          titulo="Ingresos por concepto"
          filas={informe.ingresos_por_concepto}
          total={informe.ingresos.vigentes_monto}
        />
        <Desglose
          titulo="Egresos por tipo de gasto"
          filas={informe.egresos_por_concepto}
          total={informe.egresos.vigentes_monto}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Estado de abonados</h3>
        <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <Dato etiqueta="Conexiones activas" valor={String(informe.abonados.total_conexiones)} />
          <Dato etiqueta="Al día" valor={String(informe.abonados.al_dia)} />
          <Dato etiqueta="Morosos" valor={String(informe.abonados.moroso)} />
          <Dato etiqueta="Cortadas" valor={String(informe.abonados.cortada)} />
          <Dato etiqueta="Deuda total" valor={formatoMonto(informe.abonados.monto_adeudado)} />
        </div>
      </div>

      {informe.notas_aclaratorias && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <h3 className="font-semibold text-slate-800">Notas aclaratorias</h3>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{informe.notas_aclaratorias}</p>
        </div>
      )}
    </section>
  )
}

function Tarjeta({
  titulo,
  valor,
  acento = 'slate',
  compacto = false,
}: {
  titulo: string
  valor: string
  acento?: 'slate' | 'teal'
  /** Valor largo (fechas) que debe envolver en vez de desbordar la tarjeta. */
  compacto?: boolean
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase text-slate-500">{titulo}</p>
      <p
        className={
          compacto
            ? 'mt-1 text-base font-semibold break-words text-slate-900'
            : `mt-1 text-xl font-semibold ${CLASE_MONTO} ${acento === 'teal' ? 'text-teal-800' : 'text-slate-900'}`
        }
      >
        {valor}
      </p>
    </div>
  )
}

function Desglose({
  titulo,
  filas,
  total,
}: {
  titulo: string
  filas: TotalConcepto[]
  total: string
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase text-slate-500">{titulo}</h3>
        <span className={`text-sm font-semibold text-slate-900 ${CLASE_MONTO}`}>
          {formatoMonto(total)}
        </span>
      </div>
      {filas.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Sin movimientos vigentes en el período.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {filas.map((f) => (
            <li key={f.id_concepto} className="flex items-center justify-between gap-3 py-2">
              <span className="text-slate-700">
                {f.concepto}{' '}
                <span className="text-xs text-slate-500">({f.cantidad})</span>
              </span>
              <span className={`font-medium text-slate-900 ${CLASE_MONTO}`}>
                {formatoMonto(f.monto)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-xs text-slate-500">{etiqueta}</span>
      <span className="font-medium text-slate-900">{valor}</span>
    </span>
  )
}

/**
 * Conciliación de talonarios (CU-05 2f, RF-14): el servidor propone el
 * período desde la última conciliación y calcula el total del sistema;
 * si hay diferencia exige observaciones. Guardar no altera los recibos.
 */
function SeccionConciliacion({
  puedeEscribir,
  onError,
  onAviso,
}: {
  puedeEscribir: boolean
  onError: (m: string | null) => void
  onAviso: (m: string | null) => void
}) {
  const preview = usePreviewConciliacion()
  const listado = useConciliaciones()
  const crear = useCrearConciliacion()
  const [total, setTotal] = useState('')
  const [observaciones, setObservaciones] = useState('')

  const alRegistrar = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    onAviso(null)
    if (!preview.data) return
    const monto = total.trim()
    const obs = observaciones.trim()
    const diferencia =
      Number(preview.data.total_sistema) - Number(monto === '' ? '0' : monto)
    if (diferencia !== 0 && obs.length < 5) {
      onError(
        'Hay diferencia entre el sistema y los talonarios: documente el motivo (mínimo 5 caracteres).',
      )
      return
    }
    try {
      const guardada = await crear.mutateAsync({
        fecha_desde: preview.data.fecha_desde,
        fecha_hasta: preview.data.fecha_hasta,
        total_talonarios: monto,
        observaciones: obs || undefined,
      })
      onAviso(
        `Conciliación registrada: diferencia ${formatoMonto(guardada.diferencia)}. Los recibos no se modifican.`,
      )
      setTotal('')
      setObservaciones('')
    } catch (err) {
      onError(err instanceof ErrorApi ? err.message : 'No se pudo registrar la conciliación.')
    }
  }

  return (
    <section aria-label="Conciliación de talonarios" className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Conciliación de talonarios</h2>
        <p className="mt-1 text-sm text-slate-600">
          Compara el total de los recibos del sistema con el conteo manual de los talonarios.
          Guardar solo registra la conciliación: no altera recibos ni ingresos.
        </p>
      </div>

      {preview.isPending && <EstadoCarga texto="Proponiendo el período…" />}
      {preview.isError && (
        <EstadoError
          mensaje="No se pudo calcular la vista previa de la conciliación."
          onReintentar={() => void preview.refetch()}
        />
      )}

      {preview.data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tarjeta
            titulo="Período propuesto"
            valor={`${preview.data.fecha_desde} → ${preview.data.fecha_hasta}`}
            compacto
          />
          <Tarjeta
            titulo="Total del sistema"
            valor={`${formatoMonto(preview.data.total_sistema)} (${preview.data.vigentes_cantidad})`}
            acento="teal"
          />
          <Tarjeta
            titulo="Recibos anulados"
            valor={`${formatoMonto(preview.data.anulados_monto)} (${preview.data.anulados_cantidad})`}
          />
          <Tarjeta
            titulo="Última conciliación"
            valor={preview.data.ultima_conciliacion ?? 'Sin registro previo'}
          />
        </div>
      )}

      {preview.data && preview.data.numeros_faltantes.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="font-medium">Números sin recibo vigente en el período:</p>
          <p className="mt-1 font-mono text-xs">
            {preview.data.numeros_faltantes.join(', ')}
          </p>
        </div>
      )}

      {puedeEscribir && preview.data && (
        <form
          onSubmit={alRegistrar}
          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <div className="min-w-0 sm:min-w-52">
            <label
              htmlFor="conciliacion-total"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Total según talonarios
            </label>
            <input
              id="conciliacion-total"
              type="text"
              inputMode="decimal"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              placeholder={`Ej. ${preview.data.total_sistema}`}
              className={CLASE_INPUT}
            />
          </div>
          <div className="min-w-0 flex-1 sm:min-w-64">
            <label
              htmlFor="conciliacion-observaciones"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Observaciones
            </label>
            <input
              id="conciliacion-observaciones"
              type="text"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Obligatorias si hay diferencia (mínimo 5 caracteres)"
              maxLength={2000}
              className={CLASE_INPUT}
            />
          </div>
          <button
            type="submit"
            disabled={crear.isPending || total.trim() === ''}
            className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
          >
            {crear.isPending ? 'Registrando…' : 'Registrar conciliación'}
          </button>
        </form>
      )}
      {!puedeEscribir && (
        <p className="text-sm text-slate-500">
          Solo tesorería y administración registran conciliaciones; su rol puede consultarlas.
        </p>
      )}

      {listado.isPending && <EstadoCarga texto="Cargando conciliaciones…" />}
      {listado.isError && (
        <EstadoError
          mensaje="No se pudo cargar el historial de conciliaciones."
          onReintentar={() => void listado.refetch()}
        />
      )}
      {listado.data && listado.data.total === 0 && (
        <EstadoVacio
          titulo="Sin conciliaciones registradas"
          mensaje="Cuando la junta concilie los talonarios del período aparecerá aquí el historial con sus diferencias y observaciones."
        />
      )}
      {listado.data && listado.data.total > 0 && (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {listado.data.items.map((c) => (
              <li
                key={c.id_conciliacion}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs text-slate-600">
                    {c.fecha_desde} → {c.fecha_hasta}
                  </span>
                  <span
                    className={`font-semibold ${CLASE_MONTO} ${
                      Number(c.diferencia) === 0 ? 'text-teal-800' : 'text-amber-800'
                    }`}
                  >
                    {formatoMonto(c.diferencia)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    Sistema: <strong className={CLASE_MONTO}>{formatoMonto(c.total_sistema)}</strong>
                  </span>
                  <span>
                    Talonarios:{' '}
                    <strong className={CLASE_MONTO}>{formatoMonto(c.total_talonarios)}</strong>
                  </span>
                </div>
                {c.observaciones && <p className="text-xs text-slate-600">{c.observaciones}</p>}
                <p className="text-xs text-slate-500">
                  Registrada: {new Date(c.creado_en).toLocaleDateString('es-HN')}
                </p>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Historial de conciliaciones de talonarios</caption>
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Período</th>
                  <th className="px-4 py-3 text-right">Sistema</th>
                  <th className="px-4 py-3 text-right">Talonarios</th>
                  <th className="px-4 py-3 text-right">Diferencia</th>
                  <th className="px-4 py-3">Observaciones</th>
                  <th className="px-4 py-3">Registrada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listado.data.items.map((c) => (
                  <tr key={c.id_conciliacion} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                      {c.fecha_desde} → {c.fecha_hasta}
                    </td>
                    <td className={`px-4 py-3 text-right text-slate-700 ${CLASE_MONTO}`}>
                      {formatoMonto(c.total_sistema)}
                    </td>
                    <td className={`px-4 py-3 text-right text-slate-700 ${CLASE_MONTO}`}>
                      {formatoMonto(c.total_talonarios)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${CLASE_MONTO} ${
                        Number(c.diferencia) === 0 ? 'text-teal-800' : 'text-amber-800'
                      }`}
                    >
                      {formatoMonto(c.diferencia)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.observaciones ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {new Date(c.creado_en).toLocaleDateString('es-HN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
