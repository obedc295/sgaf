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
  useCerrarMes,
  useControlMensual,
  useEstadosMeses,
  useEstablecerSaldoInicial,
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

  const meses = useEstadosMeses(anio)
  const control = useControlMensual(anio, mes)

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
        <h2 className="text-sm font-semibold uppercase text-slate-500">Estado de los meses</h2>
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
              return (
                <li key={m.mes}>
                  <button
                    type="button"
                    onClick={() => cambiarMes(m.mes)}
                    aria-current={activo ? 'page' : undefined}
                    className={`flex w-full flex-col gap-1 rounded-lg border p-3 text-left transition ${
                      activo
                        ? 'border-teal-600 bg-teal-50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span className="text-sm font-semibold capitalize text-slate-900">
                      {nombreMes(m.mes)}
                    </span>
                    <span
                      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
                        cerrado
                          ? 'border border-slate-300 bg-slate-100 text-slate-700'
                          : 'border border-teal-200 bg-teal-50 text-teal-800'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${cerrado ? 'bg-slate-500' : 'bg-teal-600'}`}
                      />
                      {cerrado ? 'Cerrado' : 'Abierto'}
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
          control={control.data}
          puedeEscribir={puedeEscribir}
          onAviso={setAviso}
          onError={setError}
          onCerrar={() => setCerrando(true)}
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
    </div>
  )
}

function PanelControl({
  control,
  puedeEscribir,
  onAviso,
  onError,
  onCerrar,
}: {
  control: ControlMensual
  puedeEscribir: boolean
  onAviso: (m: string | null) => void
  onError: (m: string | null) => void
  onCerrar: () => void
}) {
  const { junta } = useAuth()
  const puedeExportar = puede(junta?.permisos ?? [], 'exportar_informes')
  const [saldo, setSaldo] = useState('')
  const [errorDescarga, setErrorDescarga] = useState<string | null>(null)
  const guardarSaldo = useEstablecerSaldoInicial()
  const cerrado = control.estado === 'CERRADO'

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

      {control.saldo_inicial === null ? (
        <form
          onSubmit={alGuardarSaldo}
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:flex-wrap sm:items-end"
        >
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
            {guardarSaldo.isPending ? 'Guardando…' : 'Guardar saldo inicial'}
          </button>
          <p className="w-full text-xs text-slate-600">
            Sin este saldo no se puede cerrar el mes ni mostrar el saldo final.
          </p>
        </form>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Saldo inicial</p>
            <p className={`mt-1 text-xl font-semibold text-slate-900 ${CLASE_MONTO}`}>
              {formatoMonto(control.saldo_inicial)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Saldo final</p>
            <p className={`mt-1 text-xl font-semibold text-slate-900 ${CLASE_MONTO}`}>
              {control.saldo_final === null ? '—' : formatoMonto(control.saldo_final)}
            </p>
            {!cerrado && (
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
      )}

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

      {!cerrado && puedeEscribir && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onCerrar}
            disabled={control.saldo_inicial === null}
            className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 sm:w-auto"
          >
            Cerrar mes
          </button>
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
