import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ErrorApi } from '../../../lib/api'
import { useAuth } from '../../auth/AuthContext'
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
 * Pantalla de cobro de una conexión (CU-03): compacta para que en móvil se
 * vean los datos clave y las mensualidades pendientes sin scroll.
 */
export function CobroPage() {
  const { id_pegue: idPegueParam } = useParams<{ id_pegue: string }>()
  const idPegue = Number(idPegueParam)
  const navigate = useNavigate()
  const { junta } = useAuth()

  const { data, isPending, isError, refetch } = useCobro(idPegue)
  const preview = usePreviewCobro()
  const cobrar = useCobrar()

  const [seleccion, setSeleccion] = useState<number[]>([])
  const [adelantados, setAdelantados] = useState('0')
  const [adelantadosAbierto, setAdelantadosAbierto] = useState(false)
  const [menuAccionesAbierto, setMenuAccionesAbierto] = useState(false)
  const [telefonoGuardado, setTelefonoGuardado] = useState<string | null>(null)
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
    setAdelantadosAbierto(false)
    setMenuAccionesAbierto(false)
    setTelefonoGuardado(null)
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
      setAdelantadosAbierto(false)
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
  const puedeCobrarConexion = haySaldoConexion || data.cortada
  const titularEfectivo = data.titular
    ? {
        ...data.titular,
        telefono: telefonoGuardado ?? data.titular.telefono,
      }
    : null

  const textoPersonas =
    data.num_personas === null
      ? 'sin personas'
      : `${data.num_personas} ${data.num_personas === 1 ? 'persona' : 'personas'}`
  const textoUltimoPago = data.ultimo_mes_pagado
    ? formatoPeriodo(data.ultimo_mes_pagado.anio, data.ultimo_mes_pagado.mes)
    : 'Sin pagos'

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/cobros')}
            aria-label="Volver a cobros"
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ←
          </button>
          <div className="min-w-0">
            <p className="font-mono text-[11px] leading-tight text-slate-500">
              Conexión #{data.id_pegue}
            </p>
            <h1 className="flex flex-wrap items-center gap-1.5 text-lg font-semibold leading-tight text-slate-900 sm:text-xl">
              <span className="truncate">{data.ubicacion ?? 'Sin lugar'}</span>
              <EtiquetaEstadoConexion estado={data.estado} cortada={data.cortada} />
            </h1>
          </div>
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuAccionesAbierto}
            onClick={() => setMenuAccionesAbierto((abierto) => !abierto)}
            className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <span aria-hidden="true" className="text-base leading-none">
              ⋮
            </span>
            <span className="hidden sm:inline">Más acciones</span>
            <span className="sr-only sm:hidden">Más acciones</span>
          </button>
          {menuAccionesAbierto && (
            <>
              <div
                aria-hidden="true"
                className="fixed inset-0 z-10"
                onClick={() => setMenuAccionesAbierto(false)}
              />
              <div
                role="menu"
                className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!puedeCobrarConexion}
                  onClick={() => {
                    setMenuAccionesAbierto(false)
                    setAccion('conexion')
                  }}
                  title={
                    !puedeCobrarConexion
                      ? 'Sin saldo pendiente de conexión y sin corte abierto'
                      : undefined
                  }
                  className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cobrar conexión/reconexión
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!haySaldoConexion}
                  onClick={() => {
                    setMenuAccionesAbierto(false)
                    setAccion('tarea')
                  }}
                  title={haySaldoConexion ? undefined : 'Sin saldo pendiente de conexión'}
                  className="flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Registrar tarea en especie
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2">
            <p className="text-[11px] font-medium text-teal-700">Total pendiente</p>
            <p className={`text-lg font-semibold leading-tight text-teal-900 ${CLASE_MONTO}`}>
              {formatoMonto(data.total_pendiente)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-medium text-slate-500">Saldo de conexión</p>
            <p className={`text-lg font-semibold leading-tight text-slate-900 ${CLASE_MONTO}`}>
              {formatoMonto(data.saldo_conexion)}
            </p>
          </div>
        </div>
        <p className="mt-2 truncate text-xs text-slate-600">
          Titular: {data.titular?.nombre_completo ?? 'Sin titular'} · {textoPersonas} · Último
          pago: {textoUltimoPago}
        </p>
        {data.tarifa ? (
          <p className="mt-0.5 text-xs text-slate-500">
            Tarifa:{' '}
            {cobraPorPersona ? (
              <>
                <span className={CLASE_MONTO}>{formatoMonto(data.tarifa.cargo_base)}</span> +{' '}
                <span className={CLASE_MONTO}>{formatoMonto(data.tarifa.valor_x_persona)}</span>
                /persona
              </>
            ) : (
              <>
                <span className={CLASE_MONTO}>{formatoMonto(data.tarifa.cargo_base)}</span> fijo
              </>
            )}
          </p>
        ) : (
          <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900">
            No hay tarifa vigente. Un administrador debe crearla antes de cobrar mensualidades.
          </p>
        )}
      </div>

      {data.cortada && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Conexión cortada. Para reconectar use ⋮ Más acciones → «Cobrar conexión/reconexión».
        </p>
      )}

      {resultado && (
        <ResultadoCobro
          resultado={resultado}
          titular={titularEfectivo}
          nombreJunta={junta?.nombre}
          onTelefonoGuardado={(tel) => setTelefonoGuardado(tel)}
          onNuevoCobro={() => setResultado(null)}
        />
      )}

      {!resultado && (
        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Mensualidades pendientes
            </h2>
            {pendientes.length > 0 && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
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
            <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {pendientes.map((p) => {
                const activo = seleccion.includes(p.id_mensualidad)
                return (
                  <li key={p.id_mensualidad}>
                    <label
                      className={`flex min-h-[42px] cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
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
        <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-3">
          <AlertaError mensaje={errorServidor} />

          <section className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              aria-expanded={adelantadosAbierto}
              onClick={() => setAdelantadosAbierto((abierto) => !abierto)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <span>
                {adelantadosAbierto ? '− Ocultar meses adelantados' : '+ Pagar meses adelantados'}
                {totalAdelantados > 0 && (
                  <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-800">
                    {totalAdelantados}
                  </span>
                )}
              </span>
            </button>
            {adelantadosAbierto && (
              <div className="border-t border-slate-100 p-3">
                <label
                  htmlFor="cobro-adelantados"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Cantidad de meses por adelantado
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
            )}
          </section>

          {vistaPrevia && (
            <output
              aria-live="polite"
              className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-sm text-teal-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {vistaPrevia.mensualidades.length} mes(es)
                    {vistaPrevia.adelantados.length > 0 &&
                      ` + ${vistaPrevia.adelantados.length} adelantado(s)`}
                  </p>
                  <p className="text-xs text-teal-700">Total calculado por el servidor.</p>
                </div>
                <span className={`text-xl font-semibold ${CLASE_MONTO}`}>
                  {formatoMonto(vistaPrevia.total)}
                </span>
              </div>
            </output>
          )}

          <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:shadow-sm">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
              <div>
                <label
                  htmlFor="cobro-pagador"
                  className="mb-0.5 block text-xs font-medium text-slate-700"
                >
                  Quién paga *
                </label>
                <input
                  id="cobro-pagador"
                  type="text"
                  placeholder="Ej. María López"
                  aria-invalid={!!errors.nombre_pagador}
                  className={`${CLASE_INPUT} py-1.5`}
                  {...register('nombre_pagador', {
                    onChange: () => setVistaPrevia(null),
                  })}
                />
                {errors.nombre_pagador && (
                  <p role="alert" className="mt-0.5 text-xs text-red-700">
                    {errors.nombre_pagador.message}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="cobro-fecha"
                  className="mb-0.5 block text-xs font-medium text-slate-700"
                >
                  Fecha *
                </label>
                <input
                  id="cobro-fecha"
                  type="date"
                  aria-invalid={!!errors.fecha}
                  className={`${CLASE_INPUT} py-1.5`}
                  {...register('fecha', { onChange: () => setVistaPrevia(null) })}
                />
                {errors.fecha && (
                  <p role="alert" className="mt-0.5 text-xs text-red-700">
                    {errors.fecha.message}
                  </p>
                )}
              </div>
              <div>
                {!vistaPrevia ? (
                  <button
                    type="submit"
                    disabled={!hayEleccion || isSubmitting || preview.isPending}
                    className={`${CLASE_BOTON_PRIMARIO} w-full py-2 sm:w-auto`}
                  >
                    {preview.isPending ? 'Calculando…' : 'Calcular total'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={cobrar.isPending || isSubmitting}
                    className={`${CLASE_BOTON_PRIMARIO} w-full py-2 sm:w-auto`}
                  >
                    {cobrar.isPending
                      ? 'Registrando…'
                      : `Cobrar ${formatoMonto(vistaPrevia.total)}`}
                  </button>
                )}
              </div>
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
