import { useState, type FormEvent } from 'react'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { formatoMonto, nombreMes } from '../../cobros/utilidades'
import { descargarControl } from '../../informes/api'
import {
  useCambiarInicioContable,
  useCerrarMes,
  useControlMensual,
  useEstadosMeses,
  useEstablecerSaldoInicial,
  useReabrirMes,
} from '../hooks'
import type { ControlMensual } from '../tipos'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'

const ANIO_ACTUAL = new Date().getFullYear()
const MES_ACTUAL = new Date().getMonth() + 1

/**
 * Contabilidad y cierres (CU-05 2d–2e): estado de los meses, control
 * mensual con saldo inicial, ingresos/egresos y estado de abonados, y
 * cierre que congela el período y traslada el saldo al mes siguiente.
 */
export function ContabilidadPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeEscribir = puede(permisos, 'gestionar_cierres')

  const [anio, setAnio] = useState(ANIO_ACTUAL)
  const [mes, setMes] = useState<number | null>(MES_ACTUAL)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [cerrando, setCerrando] = useState(false)
  const [reabriendo, setReabriendo] = useState(false)
  const [cambiandoInicio, setCambiandoInicio] = useState(false)

  const meses = useEstadosMeses(anio)
  const control = useControlMensual(anio, mes)

  const puedeCambiarInicio =
    puedeEscribir &&
    Boolean(meses.data?.puede_cambiar_inicio ?? control.data?.puede_cambiar_inicio)
  const inicioAnio =
    meses.data?.contabilidad_inicio_anio ?? control.data?.contabilidad_inicio_anio ?? anio
  const inicioMes =
    meses.data?.contabilidad_inicio_mes ?? control.data?.contabilidad_inicio_mes ?? mes ?? 1

  const cambiarAnio = (valor: number) => {
    setAnio(valor)
    setAviso(null)
    setError(null)
  }

  const cambiarMes = (valor: number) => {
    setMes(valor)
    setAviso(null)
    setError(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Contabilidad y cierres</h1>
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor="contabilidad-anio" className="mb-1 block text-sm font-medium text-slate-700">
              Año
            </label>
            <select
              id="contabilidad-anio"
              value={anio}
              onChange={(e) => cambiarAnio(Number(e.target.value))}
              className={`${CLASE_INPUT} w-32`}
            >
              {[ANIO_ACTUAL - 1, ANIO_ACTUAL, ANIO_ACTUAL + 1].map((a) => (
                <option key={a} value={a}>
                  {a}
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

      <section aria-label="Estado de los meses" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase text-slate-500">Estado de los meses</h2>
          {puedeCambiarInicio && (
            <button
              type="button"
              onClick={() => setCambiandoInicio(true)}
              className="text-xs font-medium text-teal-700 underline underline-offset-2 transition-colors hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              Cambiar mes de inicio
            </button>
          )}
        </div>
        {meses.isPending && <EstadoCarga texto="Cargando meses…" />}
        {meses.isError && (
          <EstadoError
            mensaje="No se pudo cargar el estado de los meses."
            onReintentar={() => void meses.refetch()}
          />
        )}
        {meses.data && (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {meses.data.meses.map((m) => {
              const activo = mes === m.mes
              const cerrado = m.estado === 'CERRADO'
              const previo = Boolean(m.es_previo_inicio)
              const etiqueta = previo ? 'Previo al inicio' : cerrado ? 'Cerrado' : 'Abierto'
              const estiloBadge = previo
                ? 'border border-slate-200 bg-slate-100 text-slate-500'
                : cerrado
                  ? 'border border-slate-300 bg-slate-100 text-slate-700'
                  : 'border border-teal-200 bg-teal-50 text-teal-800'
              const estiloPunto = previo
                ? 'bg-slate-400'
                : cerrado
                  ? 'bg-slate-500'
                  : 'bg-teal-600'
              return (
                <li key={m.mes}>
                  <button
                    type="button"
                    onClick={() => cambiarMes(m.mes)}
                    aria-current={activo ? 'page' : undefined}
                    className={`flex w-full flex-col gap-1 rounded-lg border p-3 text-left transition ${
                      activo
                        ? 'border-teal-600 bg-teal-50'
                        : previo
                          ? 'border-slate-200 bg-slate-50/70 opacity-80 hover:border-slate-300'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span className="text-sm font-semibold capitalize text-slate-900">
                      {nombreMes(m.mes)}
                    </span>
                    <span
                      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${estiloBadge}`}
                    >
                      <span aria-hidden="true" className={`size-1.5 rounded-full ${estiloPunto}`} />
                      {etiqueta}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {mes !== null && control.isPending && <EstadoCarga texto="Calculando el período…" />}
      {mes !== null && control.isError && (
        <EstadoError
          mensaje="No se pudo calcular el control mensual."
          onReintentar={() => void control.refetch()}
        />
      )}
      {mes !== null && control.data && (
        <PanelControl
          key={`${control.data.anio}-${control.data.mes}`}
          control={control.data}
          puedeEscribir={puedeEscribir}
          onAviso={setAviso}
          onError={setError}
          onCerrar={() => setCerrando(true)}
          onReabrir={() => setReabriendo(true)}
        />
      )}
      {mes !== null && control.data === undefined && !control.isPending && !control.isError && (
        <EstadoVacio
          titulo="Elija un período"
          mensaje="Seleccione un mes para ver su control de ingresos y egresos."
        />
      )}

      {cerrando && control.data && (
        <Modal titulo={`Cerrar ${control.data.periodo}`} onCerrar={() => setCerrando(false)}>
          <ConfirmacionCierre
            control={control.data}
            onCerrar={() => setCerrando(false)}
            onExito={(mensaje) => {
              setCerrando(false)
              setAviso(mensaje)
            }}
            onError={setError}
          />
        </Modal>
      )}

      {reabriendo && control.data && (
        <Modal titulo={`Reabrir ${control.data.periodo}`} onCerrar={() => setReabriendo(false)}>
          <ConfirmacionReapertura
            control={control.data}
            onCerrar={() => setReabriendo(false)}
            onExito={(mensaje) => {
              setReabriendo(false)
              setAviso(mensaje)
            }}
            onError={setError}
          />
        </Modal>
      )}

      {cambiandoInicio && (
        <Modal titulo="Cambiar mes de inicio contable" onCerrar={() => setCambiandoInicio(false)}>
          <ConfirmacionCambioInicio
            inicioAnio={inicioAnio}
            inicioMes={inicioMes}
            saldoActual={
              control.data &&
              control.data.anio === inicioAnio &&
              control.data.mes === inicioMes
                ? (control.data.saldo_inicial ?? '')
                : ''
            }
            onCerrar={() => setCambiandoInicio(false)}
            onExito={(nuevoAnio, nuevoMes, mensaje) => {
              setCambiandoInicio(false)
              setAnio(nuevoAnio)
              setMes(nuevoMes)
              setError(null)
              setAviso(mensaje)
            }}
            onError={setError}
          />
        </Modal>
      )}
    </div>
  )
}

function PanelControl({
  control,
  puedeEscribir,
  onAviso,
  onError,
  onCerrar,
  onReabrir,
}: {
  control: ControlMensual
  puedeEscribir: boolean
  onAviso: (m: string | null) => void
  onError: (m: string | null) => void
  onCerrar: () => void
  onReabrir: () => void
}) {
  const { junta } = useAuth()
  const puedeExportar = puede(junta?.permisos ?? [], 'exportar_informes')
  const [saldo, setSaldo] = useState('')
  const [editandoSaldo, setEditandoSaldo] = useState(false)
  const [saldoEdicion, setSaldoEdicion] = useState(control.saldo_inicial ?? '')
  const [errorDescarga, setErrorDescarga] = useState<string | null>(null)
  const guardarSaldo = useEstablecerSaldoInicial()
  const cerrado = control.estado === 'CERRADO'
  const esPrevioInicio = Boolean(control.es_previo_inicio)
  const sinInicioConfigurado =
    control.contabilidad_inicio_anio === null || control.contabilidad_inicio_anio === undefined
  const puedeEditarSaldoInicial =
    puedeEscribir && !cerrado && !esPrevioInicio && Boolean(control.puede_editar_saldo_inicial)
  const motivoBloqueoCierre =
    control.motivo_bloqueo_cierre ??
    (control.saldo_inicial === null
      ? `Falta el saldo inicial de ${control.periodo}: regístrelo antes de cerrar el mes.`
      : null)
  const cierreDeshabilitado = Boolean(motivoBloqueoCierre)
  const reaperturaDeshabilitada = control.puede_reabrir === false

  const alDescargar = async () => {
    setErrorDescarga(null)
    try {
      await descargarControl(control.anio, control.mes)
    } catch (err) {
      setErrorDescarga(
        err instanceof ErrorApi ? err.message : 'No se pudo descargar el control en PDF.',
      )
    }
  }

  const alGuardarSaldo = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    try {
      await guardarSaldo.mutateAsync({
        anio: control.anio,
        mes: control.mes,
        saldo: saldo.trim(),
      })
      onAviso(`Saldo inicial de ${control.periodo} guardado.`)
      setSaldo('')
    } catch (err) {
      onError(
        err instanceof ErrorApi ? err.message : 'No se pudo guardar el saldo inicial.',
      )
    }
  }

  const alGuardarEdicionSaldo = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    try {
      await guardarSaldo.mutateAsync({
        anio: control.anio,
        mes: control.mes,
        saldo: saldoEdicion.trim(),
      })
      onAviso(`Saldo inicial de ${control.periodo} actualizado.`)
      setEditandoSaldo(false)
    } catch (err) {
      onError(
        err instanceof ErrorApi ? err.message : 'No se pudo actualizar el saldo inicial.',
      )
    }
  }

  return (
    <section aria-label={`Control de ${control.periodo}`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-slate-900">
          Control de {control.periodo}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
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
          {puedeExportar && (
            <button
              type="button"
              onClick={() => void alDescargar()}
              className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}
            >
              Descargar control (PDF)
            </button>
          )}
        </div>
      </div>

      <AlertaError mensaje={errorDescarga} />

      {esPrevioInicio && (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700"
        >
          <p className="font-medium">
            Este período es anterior al inicio contable de la junta.
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            No requiere saldo inicial ni cierre mensual; los movimientos mostrados son solo de
            consulta histórica.
          </p>
        </div>
      )}

      {!cerrado && !esPrevioInicio && !sinInicioConfigurado && control.mes_anterior_cerrado === false && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <p className="font-medium">
            Primero debe cerrarse el mes anterior ({control.mes_anterior_periodo ?? 'anterior'}).
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            El saldo inicial de {control.periodo} se heredará automáticamente del cierre del mes
            anterior.
          </p>
        </div>
      )}

      {control.saldo_inicial === null && puedeEditarSaldoInicial ? (
        <form
          onSubmit={alGuardarSaldo}
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:flex-wrap sm:items-end"
        >
          {sinInicioConfigurado && (
            <div className="w-full">
              <p className="text-sm font-semibold text-slate-900">
                Iniciar contabilidad en este mes
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                Al guardar el saldo inicial, {control.periodo} quedará fijado como el primer mes
                contable de la junta. Los meses anteriores se marcarán como previos al inicio.
              </p>
            </div>
          )}
          <div className="min-w-0 flex-1 sm:min-w-52">
            <label
              htmlFor="saldo-inicial"
              className="mb-1 block text-sm font-medium text-slate-800"
            >
              Saldo inicial del período (lo digita la junta)
            </label>
            <input
              id="saldo-inicial"
              type="text"
              inputMode="decimal"
              value={saldo}
              onChange={(e) => setSaldo(e.target.value)}
              placeholder="Ej. 5000.00"
              className={CLASE_INPUT}
            />
          </div>
          <button
            type="submit"
            disabled={guardarSaldo.isPending || saldo.trim() === ''}
            className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
          >
            {guardarSaldo.isPending
              ? 'Guardando…'
              : sinInicioConfigurado
                ? 'Iniciar aquí y guardar saldo'
                : 'Guardar saldo inicial'}
          </button>
          <p className="w-full text-xs text-slate-600">
            Solo se registra en el mes de inicio contable de la junta. Sin este saldo no se puede
            cerrar el mes ni mostrar el saldo final.
          </p>
        </form>
      ) : !esPrevioInicio ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Saldo inicial</p>
              {control.saldo_inicial !== null && puedeEditarSaldoInicial && !editandoSaldo && (
                <button
                  type="button"
                  onClick={() => {
                    setSaldoEdicion(control.saldo_inicial ?? '')
                    setEditandoSaldo(true)
                  }}
                  className="text-xs font-medium text-teal-700 underline underline-offset-2 transition-colors hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  Editar saldo inicial
                </button>
              )}
            </div>
            {editandoSaldo ? (
              <form onSubmit={alGuardarEdicionSaldo} className="mt-2 flex flex-col gap-2">
                <label htmlFor="editar-saldo-inicial" className="sr-only">
                  Nuevo saldo inicial
                </label>
                <input
                  id="editar-saldo-inicial"
                  type="text"
                  inputMode="decimal"
                  value={saldoEdicion}
                  onChange={(e) => setSaldoEdicion(e.target.value)}
                  placeholder="Ej. 5000.00"
                  className={CLASE_INPUT}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={guardarSaldo.isPending || saldoEdicion.trim() === ''}
                    className={`${CLASE_BOTON_PRIMARIO} flex-1 text-xs`}
                  >
                    {guardarSaldo.isPending ? 'Guardando…' : 'Guardar cambios'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaldoEdicion(control.saldo_inicial ?? '')
                      setEditandoSaldo(false)
                    }}
                    className={`${CLASE_BOTON_SECUNDARIO} flex-1 text-xs`}
                  >
                    Cancelar
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Una vez cerrado este mes, el saldo inicial ya no podrá modificarse.
                </p>
              </form>
            ) : (
              <>
                <p className={`mt-1 text-xl font-semibold text-slate-900 ${CLASE_MONTO}`}>
                  {control.saldo_inicial === null ? '—' : formatoMonto(control.saldo_inicial)}
                </p>
                {control.saldo_inicial === null && !puedeEditarSaldoInicial && (
                  <p className="mt-1 text-xs text-slate-500">
                    Se heredará al cerrar el mes anterior
                  </p>
                )}
                {control.saldo_inicial !== null && puedeEditarSaldoInicial && (
                  <p className="mt-1 text-xs text-slate-500">
                    Una vez cerrado este mes, el saldo inicial ya no podrá modificarse.
                  </p>
                )}
              </>
            )}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Saldo final</p>
            <p className={`mt-1 text-xl font-semibold text-slate-900 ${CLASE_MONTO}`}>
              {control.saldo_final === null ? '—' : formatoMonto(control.saldo_final)}
            </p>
            {!cerrado && control.saldo_final !== null && (
              <p className="mt-1 text-xs text-slate-500">Calculado con los movimientos vigentes</p>
            )}
          </div>
          <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1">
            <p className="text-xs font-semibold uppercase text-slate-500">Cerrado</p>
            <p className="mt-1 text-sm font-medium text-slate-700">
              {control.cerrado_en
                ? new Date(control.cerrado_en).toLocaleString('es-HN')
                : 'Aún no se cierra'}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <Movimiento
          titulo="Ingresos"
          periodo={control.ingresos}
          color="teal"
        />
        <Movimiento titulo="Egresos" periodo={control.egresos} color="slate" />
      </div>

      <TablaMovimientos movimientos={control.movimientos} />

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold uppercase text-slate-500">Estado de abonados</h3>
        <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <Dato etiqueta="Conexiones activas" valor={String(control.abonados.total_conexiones)} />
          <Dato etiqueta="Al día" valor={String(control.abonados.al_dia)} />
          <Dato etiqueta="Morosos" valor={String(control.abonados.moroso)} />
          <Dato etiqueta="Cortadas" valor={String(control.abonados.cortada)} />
          <Dato etiqueta="Deuda total" valor={formatoMonto(control.abonados.monto_adeudado)} />
        </div>
      </div>

      {control.notas_aclaratorias && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <h3 className="font-semibold text-slate-800">Notas aclaratorias</h3>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{control.notas_aclaratorias}</p>
        </div>
      )}

      {!cerrado && !esPrevioInicio && puedeEscribir && (
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={onCerrar}
            disabled={cierreDeshabilitado}
            className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            Cerrar mes
          </button>
          {motivoBloqueoCierre && (
            <p className="text-right text-xs text-slate-600">{motivoBloqueoCierre}</p>
          )}
        </div>
      )}

      {cerrado && puedeEscribir && (
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={onReabrir}
            disabled={reaperturaDeshabilitada}
            className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            Reabrir mes
          </button>
          {reaperturaDeshabilitada && control.motivo_bloqueo_reapertura && (
            <p className="text-right text-xs text-slate-600">{control.motivo_bloqueo_reapertura}</p>
          )}
        </div>
      )}
    </section>
  )
}

function Movimiento({
  titulo,
  periodo,
  color,
}: {
  titulo: string
  periodo: ControlMensual['ingresos']
  color: 'teal' | 'slate'
}) {
  const acento = color === 'teal' ? 'text-teal-800' : 'text-slate-800'
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className={`text-sm font-semibold uppercase ${acento}`}>{titulo}</h3>
      <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <Dato etiqueta="Vigentes" valor={`${formatoMonto(periodo.vigentes_monto)} (${periodo.vigentes_cantidad})`} />
        <Dato
          etiqueta="Anulados"
          valor={`${formatoMonto(periodo.anulados_monto)} (${periodo.anulados_cantidad})`}
        />
      </div>
    </div>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-xs text-slate-500">{etiqueta}</span>
      <span className="whitespace-nowrap font-medium tabular-nums text-slate-900">{valor}</span>
    </span>
  )
}

/** Detalle numerado del período (RF-11): cada ingreso y egreso vigente. */
function TablaMovimientos({ movimientos }: { movimientos: ControlMensual['movimientos'] }) {
  if (movimientos.length === 0) return null
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h3 className="text-sm font-semibold uppercase text-slate-500">
          Movimientos del período
        </h3>
      </div>

      <ul className="divide-y divide-slate-100 md:hidden">
        {movimientos.map((m) => (
          <li key={m.numero} className="flex flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">{m.descripcion}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  <span className="font-mono">#{m.numero}</span> ·{' '}
                  <span className="whitespace-nowrap">
                    {new Date(`${m.fecha}T00:00:00`).toLocaleDateString('es-HN')}
                  </span>
                  {m.referencia ? ` · ${m.referencia}` : ''}
                </p>
              </div>
              <p className={`text-sm font-semibold text-slate-900 ${CLASE_MONTO}`}>
                {formatoMonto(m.monto)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  m.tipo === 'INGRESO'
                    ? 'border border-teal-200 bg-teal-50 text-teal-800'
                    : 'border border-slate-300 bg-slate-100 text-slate-700'
                }`}
              >
                {m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'}
              </span>
              {m.anulado && (
                <span className="whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                  Anulado
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">
            Ingresos y egresos vigentes del período, numerados en orden de registro
          </caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">N.º</th>
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Descripción</th>
              <th className="px-4 py-3">Referencia</th>
              <th className="px-4 py-3 text-right">Monto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {movimientos.map((m) => (
              <tr key={m.numero} className="align-top hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                  {m.numero}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                  {new Date(`${m.fecha}T00:00:00`).toLocaleDateString('es-HN')}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      m.tipo === 'INGRESO'
                        ? 'border border-teal-200 bg-teal-50 text-teal-800'
                        : 'border border-slate-300 bg-slate-100 text-slate-700'
                    }`}
                  >
                    {m.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'}
                  </span>
                  {m.anulado && (
                    <span className="ml-2 whitespace-nowrap text-xs font-semibold text-red-700">
                      (anulado)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-700">{m.descripcion}</td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                  {m.referencia ?? '—'}
                </td>
                <td className={`px-4 py-3 text-right font-semibold text-slate-900 ${CLASE_MONTO}`}>
                  {formatoMonto(m.monto)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Confirmación explícita del cierre (guía UI: acciones financieras). */
function ConfirmacionCierre({
  control,
  onCerrar,
  onExito,
  onError,
}: {
  control: ControlMensual
  onCerrar: () => void
  onExito: (mensaje: string) => void
  onError: (mensaje: string | null) => void
}) {
  const cerrar = useCerrarMes()
  const [notas, setNotas] = useState('')

  const alConfirmar = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    try {
      const resultado = await cerrar.mutateAsync({
        anio: control.anio,
        mes: control.mes,
        notas_aclaratorias: notas.trim() || undefined,
      })
      onExito(
        `${control.periodo} cerrado con saldo final ${formatoMonto(resultado.saldo_final)}; ` +
          `se trasladó a ${resultado.trasladado_a ?? 'el mes siguiente'}.`,
      )
    } catch (err) {
      onError(err instanceof ErrorApi ? err.message : 'No se pudo cerrar el mes.')
      onCerrar()
    }
  }

  return (
    <form onSubmit={alConfirmar} className="flex flex-col gap-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
        <p className="font-medium">Se cerrará {control.periodo}.</p>
        <p className="mt-1">
          Saldo final {control.saldo_final ? formatoMonto(control.saldo_final) : '—'}. Después del
          cierre no se podrán registrar ni anular operaciones en ese mes; el saldo final se traslada
          al mes siguiente.
        </p>
      </div>

      <div>
        <label htmlFor="cierre-notas" className="mb-1 block text-sm font-medium text-slate-700">
          Notas aclaratorias (opcional)
        </label>
        <textarea
          id="cierre-notas"
          rows={3}
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          placeholder="Ej. Sin observaciones; se anexa el informe firmado."
          className={CLASE_INPUT}
        />
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={cerrar.isPending}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 sm:w-auto"
        >
          {cerrar.isPending ? 'Cerrando…' : 'Confirmar cierre'}
        </button>
      </div>
    </form>
  )
}

/** Reapertura excepcional auditada (regla LIFO, permiso gestionar_cierres). */
function ConfirmacionReapertura({
  control,
  onCerrar,
  onExito,
  onError,
}: {
  control: ControlMensual
  onCerrar: () => void
  onExito: (mensaje: string) => void
  onError: (mensaje: string | null) => void
}) {
  const reabrir = useReabrirMes()
  const [motivo, setMotivo] = useState('')
  const [errorLocal, setErrorLocal] = useState<string | null>(null)
  const longitud = motivo.trim().length
  const valido = longitud >= 20

  const alConfirmar = async (e: FormEvent) => {
    e.preventDefault()
    if (!valido) {
      setErrorLocal('El motivo debe tener al menos 20 caracteres.')
      return
    }
    setErrorLocal(null)
    onError(null)
    try {
      await reabrir.mutateAsync({
        anio: control.anio,
        mes: control.mes,
        motivo: motivo.trim(),
      })
      onExito(`${control.periodo} ha sido reabierto y el evento quedó registrado en auditoría.`)
    } catch (err) {
      onError(err instanceof ErrorApi ? err.message : 'No se pudo reabrir el mes.')
      onCerrar()
    }
  }

  return (
    <form onSubmit={alConfirmar} className="flex flex-col gap-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
        <p className="font-medium">Advertencia: va a reabrir {control.periodo}.</p>
        <p className="mt-1">
          Esta acción queda registrada en auditoría con su usuario, fecha y motivo. Solo procede si
          es el último mes cerrado y el mes siguiente no tiene operaciones registradas.
        </p>
      </div>

      <div>
        <label htmlFor="reapertura-motivo" className="mb-1 block text-sm font-medium text-slate-700">
          Motivo de reapertura (mínimo 20 caracteres)
        </label>
        <textarea
          id="reapertura-motivo"
          rows={3}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value)
            if (errorLocal) setErrorLocal(null)
          }}
          placeholder="Explique por qué necesita reabrir este período…"
          className={CLASE_INPUT}
        />
        <p className="mt-1 text-xs text-slate-500">
          {longitud}/20 caracteres mínimos.
        </p>
        {errorLocal && <p className="mt-1 text-xs text-red-700">{errorLocal}</p>}
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={reabrir.isPending || !valido}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {reabrir.isPending ? 'Reabriendo…' : 'Confirmar reapertura'}
        </button>
      </div>
    </form>
  )
}

/** Modal de confirmación para reubicar el mes de inicio contable (sin cierres). */
function ConfirmacionCambioInicio({
  inicioAnio,
  inicioMes,
  saldoActual,
  onCerrar,
  onExito,
  onError,
}: {
  inicioAnio: number
  inicioMes: number
  saldoActual: string
  onCerrar: () => void
  onExito: (nuevoAnio: number, nuevoMes: number, mensaje: string) => void
  onError: (mensaje: string | null) => void
}) {
  const cambiarInicio = useCambiarInicioContable()
  const [nuevoAnio, setNuevoAnio] = useState(inicioAnio)
  const [nuevoMes, setNuevoMes] = useState(inicioMes)
  const [saldo, setSaldo] = useState(saldoActual)

  const aniosDisponibles = Array.from(
    new Set([ANIO_ACTUAL - 1, ANIO_ACTUAL, ANIO_ACTUAL + 1, inicioAnio]),
  ).sort((a, b) => a - b)

  const alConfirmar = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    try {
      const resultado = await cambiarInicio.mutateAsync({
        anio: nuevoAnio,
        mes: nuevoMes,
        saldo: saldo.trim(),
      })
      onExito(
        nuevoAnio,
        nuevoMes,
        `Inicio contable actualizado a ${resultado.periodo} con saldo inicial ${formatoMonto(saldo.trim())}.`,
      )
    } catch (err) {
      onError(
        err instanceof ErrorApi ? err.message : 'No se pudo cambiar el mes de inicio contable.',
      )
      onCerrar()
    }
  }

  return (
    <form onSubmit={alConfirmar} className="flex flex-col gap-4">
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-slate-800">
        <p className="font-medium">
          Solo disponible mientras no exista ningún mes cerrado.
        </p>
        <p className="mt-1">
          Al confirmar, los meses anteriores al nuevo inicio pasarán a marcarse como{' '}
          <strong>Previo al inicio</strong> y se limpiará el saldo inicial del borrador anterior.
          Una vez cierre un mes, el inicio y su saldo inicial quedarán fijos.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="cambio-inicio-anio"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Nuevo año de inicio
          </label>
          <select
            id="cambio-inicio-anio"
            value={nuevoAnio}
            onChange={(e) => setNuevoAnio(Number(e.target.value))}
            className={CLASE_INPUT}
          >
            {aniosDisponibles.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="cambio-inicio-mes"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Nuevo mes de inicio
          </label>
          <select
            id="cambio-inicio-mes"
            value={nuevoMes}
            onChange={(e) => setNuevoMes(Number(e.target.value))}
            className={CLASE_INPUT}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {nombreMes(m)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label
          htmlFor="cambio-inicio-saldo"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Saldo inicial del nuevo mes
        </label>
        <input
          id="cambio-inicio-saldo"
          type="text"
          inputMode="decimal"
          value={saldo}
          onChange={(e) => setSaldo(e.target.value)}
          placeholder="Ej. 5000.00"
          className={CLASE_INPUT}
        />
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={onCerrar}
          className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={cambiarInicio.isPending || saldo.trim() === ''}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {cambiarInicio.isPending ? 'Guardando…' : 'Confirmar cambio'}
        </button>
      </div>
    </form>
  )
}
