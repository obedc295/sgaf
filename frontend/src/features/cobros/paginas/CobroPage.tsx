import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ErrorApi } from '../../../lib/api'
import { useCobrar, useCobro, usePreviewCobro } from '../hooks'
import { aPayloadCobro, esquemaPago, type DatosPago } from '../esquemas'
import type { CobroPreview, CobroResultado } from '../tipos'
import { formatoMonto, formatoPeriodo } from '../utilidades'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { EtiquetaEstadoConexion } from '../../abonados/componentes/Etiquetas'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { FormCobroConexion } from '../formularios/FormCobroConexion'
import { FormTarea } from '../formularios/FormTarea'
import { ResultadoCobro } from '../componentes/ResultadoCobro'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)
type Accion = 'conexion' | 'tarea' | null

/**
 * Pantalla de cobro de una conexión (CU-03): meses completos seleccionados,
 * meses por adelantado, total calculado por el servidor y confirmación
 * explícita; además cobro de conexión (2b) y tareas en especie (2c).
 */
export function CobroPage() {
  const { id_pegue: idPegueParam } = useParams<{ id_pegue: string }>()
  const idPegue = Number(idPegueParam)
  const navigate = useNavigate()

  const { data, isPending, isError, refetch } = useCobro(idPegue)
  const preview = usePreviewCobro()
  const cobrar = useCobrar()

  const [seleccion, setSeleccion] = useState<number[]>([])
  const [adelantados, setAdelantados] = useState('0')
  const [vistaPrevia, setVistaPrevia] = useState<CobroPreview | null>(null)
  const [resultado, setResultado] = useState<CobroResultado | null>(null)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [accion, setAccion] = useState<Accion>(null)
  const [conexionPrevia, setConexionPrevia] = useState<number>(idPegue)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosPago>({
    resolver: zodResolver(esquemaPago),
    defaultValues: { nombre_pagador: '', fecha: HOY },
  })

  // Al cambiar de conexión (misma ruta, otro parámetro) se limpia el estado.
  if (!Number.isFinite(idPegue)) {
    return <EstadoError mensaje="Conexión inválida." />
  }
  if (conexionPrevia !== idPegue) {
    setConexionPrevia(idPegue)
    setSeleccion([])
    setAdelantados('0')
    setVistaPrevia(null)
    setResultado(null)
    setErrorServidor(null)
    setAccion(null)
  }

  if (isPending) return <EstadoCarga texto="Cargando meses pendientes…" />
  if (isError) {
    return (
      <div className="flex flex-col gap-4">
        <EstadoError
          mensaje="No se pudo cargar la conexión para cobrar. Puede que ya no exista."
          onReintentar={() => void refetch()}
        />
        <div>
          <button type="button" onClick={() => navigate('/cobros')} className={CLASE_BOTON_SECUNDARIO}>
            Volver a cobros
          </button>
        </div>
      </div>
    )
  }

  const pendientes = data.pendientes
  const validos = new Set(pendientes.map((p) => p.id_mensualidad))
  const seleccionados = seleccion.filter((i) => validos.has(i))
  const totalAdelantados = Math.min(Math.max(Number(adelantados) || 0, 0), 60)
  const hayEleccion = seleccionados.length > 0 || totalAdelantados > 0

  // Los meses por adelantado solo se permiten cuando no queda ningún
  // pendiente fuera de la selección (el backend rechaza lo contrario).
  const todasPendientes = pendientes.length === 0 || seleccionados.length === pendientes.length
  const cobraPorPersona = data.tarifa !== null && Number(data.tarifa.valor_x_persona) > 0
  const faltaPersonas = data.num_personas === null && cobraPorPersona

  if (!todasPendientes && adelantados !== '0') {
    setAdelantados('0')
    setVistaPrevia(null)
  }

  const alternar = (idMensualidad: number) => {
    setVistaPrevia(null)
    setSeleccion((actual) =>
      actual.includes(idMensualidad)
        ? actual.filter((x) => x !== idMensualidad)
        : [...actual, idMensualidad],
    )
  }

  const marcarTodos = (marcar: boolean) => {
    setVistaPrevia(null)
    setSeleccion(marcar ? pendientes.map((p) => p.id_mensualidad) : [])
  }

  const cuerpoCobro = (datos: DatosPago) =>
    aPayloadCobro(datos, idPegue, seleccionados, totalAdelantados)

  const alCalcular = async (datos: DatosPago) => {
    setErrorServidor(null)
    try {
      const vista = await preview.mutateAsync(cuerpoCobro(datos))
      setVistaPrevia(vista)
    } catch (e) {
      setVistaPrevia(null)
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo calcular el total.')
    }
  }

  const alCobrar = async (datos: DatosPago) => {
    setErrorServidor(null)
    try {
      const r = await cobrar.mutateAsync(cuerpoCobro(datos))
      setResultado(r)
      setVistaPrevia(null)
      setSeleccion([])
      setAdelantados('0')
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar el cobro.')
    }
  }

  const alEnviar = async (datos: DatosPago) => {
    if (!vistaPrevia) {
      await alCalcular(datos)
      return
    }
    await alCobrar(datos)
  }

  const haySaldoConexion = Number(data.saldo_conexion) > 0
  // Con corte abierto se puede cobrar la reconexión aunque no haya saldo de
  // conexión pendiente (el concepto «Reconexión» es un ingreso libre).
  const puedeCobrarConexion = haySaldoConexion || data.cortada

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <button
            type="button"
            onClick={() => navigate('/cobros')}
            aria-label="Volver"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Volver
          </button>
          <div className="min-w-0">
            <p className="font-mono text-xs text-slate-500">Conexión #{data.id_pegue}</p>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900 sm:text-2xl">
              {data.ubicacion ?? 'Sin lugar'}
              <EtiquetaEstadoConexion estado={data.estado} cortada={data.cortada} />
            </h1>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            onClick={() => setAccion('conexion')}
            disabled={!puedeCobrarConexion}
            className={CLASE_BOTON_SECUNDARIO}
            title={
              !puedeCobrarConexion ? 'Sin saldo pendiente de conexión y sin corte abierto' : undefined
            }
          >
            Cobrar conexión/reconexión
          </button>
          <button
            type="button"
            onClick={() => setAccion('tarea')}
            disabled={!haySaldoConexion}
            className={CLASE_BOTON_SECUNDARIO}
            title={haySaldoConexion ? undefined : 'Sin saldo pendiente de conexión'}
          >
            Registrar tarea en especie
          </button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Titular</dt>
          <dd className="mt-1 font-semibold text-slate-900">{data.titular?.nombre_completo ?? 'Sin titular'}</dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Personas</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {data.num_personas === null ? 'Sin registrar' : data.num_personas}
          </dd>
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
          <dt className="text-teal-700">Total pendiente</dt>
          <dd className={`mt-1 text-lg font-semibold text-teal-900 ${CLASE_MONTO}`}>
            {formatoMonto(data.total_pendiente)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Saldo de conexión</dt>
          <dd className={`mt-1 font-semibold text-slate-900 ${CLASE_MONTO}`}>
            {formatoMonto(data.saldo_conexion)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Último mes pagado</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {data.ultimo_mes_pagado
              ? formatoPeriodo(data.ultimo_mes_pagado.anio, data.ultimo_mes_pagado.mes)
              : 'Sin pagos'}
          </dd>
        </div>
      </dl>

      {data.tarifa ? (
        <p className="text-sm text-slate-600">
          Tarifa vigente: <strong>{data.tarifa.descripcion}</strong> · cargo base{' '}
          <span className={CLASE_MONTO}>{formatoMonto(data.tarifa.cargo_base)}</span> +{' '}
          <span className={CLASE_MONTO}>{formatoMonto(data.tarifa.valor_x_persona)}</span> por
          persona.
        </p>
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No hay tarifa vigente. Un administrador debe crearla antes de generar o cobrar
          mensualidades.
        </p>
      )}

      {data.cortada && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          La conexión está cortada. Para cobrar la reconexión use «Cobrar conexión/reconexión»:
          con el concepto «Reconexión» el monto es libre (no toca el saldo de conexión).
        </p>
      )}

      {resultado && <ResultadoCobro resultado={resultado} onNuevoCobro={() => setResultado(null)} />}

      {!resultado && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase text-slate-500">
              Mensualidades pendientes
            </h2>
            {pendientes.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={seleccionados.length === pendientes.length}
                  onChange={(e) => marcarTodos(e.target.checked)}
                />
                Marcar todas
              </label>
            )}
          </div>

          {pendientes.length === 0 ? (
            <EstadoVacio
              titulo="Sin mensualidades pendientes"
              mensaje="Esta conexión no debe meses. Genere el período desde la sección de cobros si corresponde."
            >
              <Link to="/cobros" className={CLASE_BOTON_SECUNDARIO}>
                Ir a generación de mensualidades
              </Link>
            </EstadoVacio>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {pendientes.map((p) => {
                const activo = seleccion.includes(p.id_mensualidad)
                return (
                  <li key={p.id_mensualidad}>
                    <label
                      className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm ${
                        activo
                          ? 'border-teal-600 bg-teal-50 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0"
                          checked={activo}
                          onChange={() => alternar(p.id_mensualidad)}
                        />
                        {formatoPeriodo(p.anio, p.mes)}
                      </span>
                      <span className={`font-semibold ${CLASE_MONTO}`}>
                        {formatoMonto(p.monto)}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {!resultado && (
        <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
          <AlertaError mensaje={errorServidor} />

          <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cobro-adelantados"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Meses por adelantado
              </label>
              <input
                id="cobro-adelantados"
                type="number"
                min={0}
                max={60}
                disabled={!todasPendientes}
                value={adelantados}
                onChange={(e) => {
                  setAdelantados(e.target.value)
                  setVistaPrevia(null)
                }}
                className={CLASE_INPUT}
              />
              {todasPendientes ? (
                <p className="mt-1 text-xs text-slate-500">
                  Se crean y cobran al monto vigente, después del último mes existente.
                </p>
              ) : (
                <p className="mt-1 text-xs text-amber-700">
                  Primero seleccione todas las mensualidades pendientes.
                </p>
              )}
              {faltaPersonas && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  Falta el número de personas: la tarifa vigente cobra por persona, así que no se
                  pueden calcular meses por adelantado.
                </p>
              )}
            </div>
            <div className="grid gap-3">
              <div>
                <label
                  htmlFor="cobro-pagador"
                  className="mb-1 block text-sm font-medium text-slate-700"
                >
                  Quién paga *
                </label>
                <input
                  id="cobro-pagador"
                  type="text"
                  placeholder="Ej. María López"
                  aria-invalid={!!errors.nombre_pagador}
                  className={CLASE_INPUT}
                  {...register('nombre_pagador', {
                    onChange: () => setVistaPrevia(null),
                  })}
                />
                {errors.nombre_pagador && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {errors.nombre_pagador.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="cobro-fecha" className="mb-1 block text-sm font-medium text-slate-700">
                  Fecha *
                </label>
                <input
                  id="cobro-fecha"
                  type="date"
                  aria-invalid={!!errors.fecha}
                  className={CLASE_INPUT}
                  {...register('fecha', { onChange: () => setVistaPrevia(null) })}
                />
                {errors.fecha && (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {errors.fecha.message}
                  </p>
                )}
              </div>
            </div>
          </section>

          {vistaPrevia && (
            <output
              aria-live="polite"
              className="rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    {vistaPrevia.mensualidades.length} mes(es) seleccionado(s)
                    {vistaPrevia.adelantados.length > 0 &&
                      ` + ${vistaPrevia.adelantados.length} por adelantado`}
                  </p>
                  <p className="text-xs text-teal-700">
                    Total calculado por el servidor. No se admiten pagos parciales.
                  </p>
                </div>
                <span className={`text-2xl font-semibold ${CLASE_MONTO}`}>
                  {formatoMonto(vistaPrevia.total)}
                </span>
              </div>
            </output>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              {hayEleccion
                ? `Selección: ${seleccionados.length} mes(es) y ${totalAdelantados} por adelantado.`
                : 'Seleccione al menos un mes completo o indique meses por adelantado.'}
            </p>
            <div className="flex w-full gap-2 sm:w-auto">
              {!vistaPrevia ? (
                <button
                  type="submit"
                  disabled={!hayEleccion || isSubmitting || preview.isPending}
                  className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
                >
                  {preview.isPending ? 'Calculando…' : 'Calcular total'}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={cobrar.isPending || isSubmitting}
                  className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
                >
                  {cobrar.isPending
                    ? 'Registrando…'
                    : `Confirmar cobro de ${formatoMonto(vistaPrevia.total)}`}
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {accion === 'conexion' && (
        <Modal titulo="Cobrar conexión o reconexión" onCerrar={() => setAccion(null)}>
          <FormCobroConexion
            idPegue={data.id_pegue}
            saldo={data.saldo_conexion}
            onCerrar={() => setAccion(null)}
            onExito={(r) => {
              setAccion(null)
              setResultado(r)
            }}
          />
        </Modal>
      )}

      {accion === 'tarea' && (
        <Modal titulo="Registrar tarea en especie" onCerrar={() => setAccion(null)}>
          <FormTarea
            idPegue={data.id_pegue}
            saldo={data.saldo_conexion}
            onCerrar={() => setAccion(null)}
            onExito={() => setAccion(null)}
          />
        </Modal>
      )}
    </div>
  )
}
