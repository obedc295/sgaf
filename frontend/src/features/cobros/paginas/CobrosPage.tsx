import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useConexiones } from '../../abonados/hooks'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { EtiquetaEstadoConexion } from '../../abonados/componentes/Etiquetas'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import { descargarRecibo } from '../api'
import { modificarAbonado } from '../../abonados/api'
import { useRecibos, useReintentarArchivo, useTarifas } from '../hooks'
import { FormGenerar } from '../formularios/FormGenerar'
import { FormTarifa } from '../formularios/FormTarifa'
import { FormAnulacion } from '../formularios/FormAnulacion'
import {
  abrirWhatsAppRecibo,
  compartirODescargarPdfRecibo,
  construirMensajeWhatsAppRecibo,
  formatoFechaDMY,
  formatoMonto,
  normalizarTelefonoHN,
} from '../utilidades'
import type { ReciboFila } from '../tipos'
import {
  CLASE_BOTON_ACCION_PRIMARIA_TARJETA,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'

const POR_PAGINA = 20
const POR_PAGINA_CONEXIONES = 10
type Pestana = 'cobrar' | 'generar' | 'recibos'

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'cobrar', etiqueta: 'Cobrar' },
  { id: 'recibos', etiqueta: 'Recibos' },
  { id: 'generar', etiqueta: 'Mensualidades' },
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
  const [pagina, setPagina] = useState(1)
  const [tarifasAbiertas, setTarifasAbiertas] = useState(false)

  const { data: conexiones, isPending, isError, refetch } = useConexiones(
    useMemo(() => ({ q: q || undefined, pagina, por_pagina: POR_PAGINA_CONEXIONES }), [q, pagina]),
  )

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setQ(texto.trim())
    setPagina(1)
  }

  const totalPaginasConexiones = Math.max(
    1,
    Math.ceil((conexiones?.total ?? 0) / POR_PAGINA_CONEXIONES),
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">Cobros y recibos</h1>
        {puedeTarifas && (
          <button
            type="button"
            onClick={() => setTarifasAbiertas(true)}
            className="inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
          >
            Tarifas
          </button>
        )}
      </div>

      <nav
        aria-label="Secciones de cobros"
        className="flex border-b border-slate-200"
      >
        {PESTANAS.map((p) => {
          const activa = pestana === p.id
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPestana(p.id)}
              aria-current={activa ? 'page' : undefined}
              className={`flex-1 whitespace-nowrap border-b-2 px-2 py-2.5 text-center text-sm transition-colors sm:flex-none sm:px-4 ${
                activa
                  ? 'border-teal-700 font-semibold text-teal-700'
                  : 'border-transparent font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {p.etiqueta}
            </button>
          )
        })}
      </nav>

      {pestana === 'cobrar' && (
        <section className="flex flex-col gap-4">
          <form
            onSubmit={alBuscar}
            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-end"
          >
            <div className="min-w-0 flex-1 sm:min-w-56">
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
            <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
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
            <>
              <ul className="flex flex-col gap-3 md:hidden">
                {conexiones.items.map((c) => (
                  <li
                    key={c.id_pegue}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {c.titular?.nombre_completo ?? 'Sin titular'}
                        </p>
                        <p className="mt-0.5 text-sm text-slate-600">
                          {c.ubicacion ?? 'Sin lugar'}
                        </p>
                      </div>
                      <EtiquetaEstadoConexion estado={c.estado} cortada={c.cortada} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="font-mono">Conexión #{c.id_pegue}</span>
                      <span>
                        {c.num_personas === null
                          ? 'Personas sin registrar'
                          : `${c.num_personas} persona(s)`}
                      </span>
                    </div>
                    <Link to={`/cobros/${c.id_pegue}`} className={CLASE_BOTON_ACCION_PRIMARIA_TARJETA}>
                      Cobrar
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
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
                          <EtiquetaEstadoConexion estado={c.estado} cortada={c.cortada} />
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {c.num_personas === null ? 'Sin registrar' : c.num_personas}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/cobros/${c.id_pegue}`}
                            className="inline-flex min-h-[36px] items-center whitespace-nowrap font-medium text-teal-700 hover:underline"
                          >
                            Cobrar
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {conexiones.total > POR_PAGINA_CONEXIONES && (
                <nav
                  aria-label="Paginación"
                  className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"
                >
                  <button
                    type="button"
                    className={CLASE_BOTON_SECUNDARIO}
                    disabled={pagina <= 1}
                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </button>
                  <span className="text-center text-xs sm:text-sm">
                    Página {pagina} de {totalPaginasConexiones} ({conexiones.total} conexiones)
                  </span>
                  <button
                    type="button"
                    className={CLASE_BOTON_SECUNDARIO}
                    disabled={pagina >= totalPaginasConexiones}
                    onClick={() => setPagina((p) => p + 1)}
                  >
                    Siguiente
                  </button>
                </nav>
              )}
            </>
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
            futuros ni meses anteriores a la fecha de instalación de cada conexión.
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
                Cargo base <span className={CLASE_MONTO}>{formatoMonto(t.cargo_base)}</span> +{' '}
                <span className={CLASE_MONTO}>{formatoMonto(t.valor_x_persona)}</span> por persona ·
                desde <span className="whitespace-nowrap">{t.vigente_desde}</span>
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
  const [waRecibo, setWaRecibo] = useState<ReciboFila | null>(null)
  const [waTelefono, setWaTelefono] = useState('')
  const [waError, setWaError] = useState<string | null>(null)
  const [waGuardando, setWaGuardando] = useState(false)
  const [telefonosGuardados, setTelefonosGuardados] = useState<Record<number, string>>({})
  const [menuReciboId, setMenuReciboId] = useState<number | null>(null)
  const reintentar = useReintentarArchivo()

  useEffect(() => {
    if (menuReciboId === null) return
    const cerrarAlClick = () => setMenuReciboId(null)
    const cerrarAlEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuReciboId(null)
    }
    document.addEventListener('click', cerrarAlClick)
    document.addEventListener('keydown', cerrarAlEscape)
    return () => {
      document.removeEventListener('click', cerrarAlClick)
      document.removeEventListener('keydown', cerrarAlEscape)
    }
  }, [menuReciboId])

  const mensajeDeRecibo = (r: ReciboFila) =>
    construirMensajeWhatsAppRecibo({
      nombreJunta: junta?.nombre,
      nombreTitular: r.titular_nombre ?? r.nombre_pagador,
      numeroRecibo: r.numero,
      fechaEmision: r.fecha_emision,
      monto: r.monto,
      detalleConcepto: r.concepto,
      codigoVerificacion: r.codigo_verificacion,
    })

  const alWhatsApp = (r: ReciboFila) => {
    setError(null)
    setWaError(null)
    const telActual = telefonosGuardados[r.id_recibo] ?? r.titular_telefono ?? ''
    const norm = normalizarTelefonoHN(telActual)
    if (norm.length >= 8) {
      abrirWhatsAppRecibo(mensajeDeRecibo(r), norm)
      return
    }
    setWaTelefono('')
    setWaRecibo(r)
  }

  const alConfirmarWa = async () => {
    if (!waRecibo) return
    const digitos = waTelefono.replace(/\D/g, '')
    if (digitos.length !== 8) {
      setWaError('Ingrese un número de 8 dígitos (ej. 82937920).')
      return
    }
    setWaError(null)
    const norm = normalizarTelefonoHN(digitos)
    if (waRecibo.titular_id_persona) {
      setWaGuardando(true)
      try {
        await modificarAbonado(waRecibo.titular_id_persona, { telefono: digitos })
      } catch (e) {
        setWaError(e instanceof ErrorApi ? e.message : 'No se pudo guardar el teléfono.')
        setWaGuardando(false)
        return
      } finally {
        setWaGuardando(false)
      }
    }
    setTelefonosGuardados((prev) => ({ ...prev, [waRecibo.id_recibo]: digitos }))
    const mensaje = mensajeDeRecibo(waRecibo)
    setWaRecibo(null)
    abrirWhatsAppRecibo(mensaje, norm)
  }

  const alCompartirPdf = async (r: ReciboFila) => {
    setError(null)
    try {
      await compartirODescargarPdfRecibo(r.id_recibo, r.numero)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo compartir el PDF.')
    }
  }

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
    <section className="flex flex-col gap-3">
      <form
        onSubmit={alBuscar}
        className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-end"
      >
        <div className="min-w-0 flex-1 sm:min-w-56">
          <label htmlFor="buscar-recibo" className="mb-1 block text-xs font-medium text-slate-700 sm:text-sm">
            Buscar recibo
          </label>
          <input
            id="buscar-recibo"
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Número, pagador, abonado o concepto"
            className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
          <button
            type="submit"
            className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
          >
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
            className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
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
        <>
          <ul className="flex flex-col gap-2 md:hidden">
            {data.items.map((r) => {
              const menuAbierto = menuReciboId === r.id_recibo
              const tieneMenu = r.archivo_disponible || puedeAnular
              return (
                <li
                  key={r.id_recibo}
                  className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {r.nombre_pagador}
                      </p>
                      <p className="truncate text-xs text-slate-600">{r.concepto}</p>
                    </div>
                    <p className={`text-sm font-semibold text-slate-900 ${CLASE_MONTO}`}>
                      {formatoMonto(r.monto)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono whitespace-nowrap">
                      Recibo {String(r.numero).padStart(6, '0')} · {formatoFechaDMY(r.fecha_emision)}
                    </span>
                    {r.anulado && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-red-500" />
                        Anulado
                      </span>
                    )}
                  </div>

                  {r.anulado && r.motivo_anulacion && (
                    <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                      Motivo: {r.motivo_anulacion}
                    </p>
                  )}

                  {!r.anulado && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => alWhatsApp(r)}
                        className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                      >
                        WhatsApp
                      </button>
                      {r.archivo_disponible ? (
                        <button
                          type="button"
                          onClick={() => void alDescargar(r.id_recibo)}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          PDF
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void alReintentar(r.id_recibo)}
                          disabled={reintentar.isPending}
                          className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
                        >
                          Generar PDF
                        </button>
                      )}
                      {tieneMenu && (
                        <div className="relative">
                          <button
                            type="button"
                            aria-label={`Más opciones para recibo ${String(r.numero).padStart(6, '0')}`}
                            aria-haspopup="menu"
                            aria-expanded={menuAbierto}
                            onClick={(e) => {
                              e.stopPropagation()
                              setMenuReciboId(menuAbierto ? null : r.id_recibo)
                            }}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white text-base font-semibold leading-none text-slate-700 transition-colors hover:bg-slate-50"
                          >
                            ⋮
                          </button>
                          {menuAbierto && (
                            <div
                              role="menu"
                              tabIndex={-1}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setMenuReciboId(null)
                                e.stopPropagation()
                              }}
                              className="absolute right-0 z-20 mt-1 w-40 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
                            >
                              {r.archivo_disponible && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuReciboId(null)
                                    void alCompartirPdf(r)
                                  }}
                                  className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Compartir PDF
                                </button>
                              )}
                              {puedeAnular && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuReciboId(null)
                                    setAviso(null)
                                    setAnulando(r)
                                  }}
                                  className="block w-full px-3 py-2 text-left text-xs font-semibold text-red-700 hover:bg-red-50"
                                >
                                  Anular
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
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
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                      {String(r.numero).padStart(6, '0')}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatoFechaDMY(r.fecha_emision)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.nombre_pagador}</td>
                    <td className="px-4 py-3 text-slate-600">{r.concepto}</td>
                    <td className={`px-4 py-3 text-right font-semibold text-slate-900 ${CLASE_MONTO}`}>
                      {formatoMonto(r.monto)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        {r.anulado ? (
                          <>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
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
                            <button
                              type="button"
                              onClick={() => alWhatsApp(r)}
                              className="whitespace-nowrap font-medium text-emerald-700 hover:underline"
                            >
                              Enviar por WhatsApp
                            </button>
                            {r.archivo_disponible && (
                              <button
                                type="button"
                                onClick={() => void alCompartirPdf(r)}
                                className="whitespace-nowrap font-medium text-slate-700 hover:underline"
                              >
                                Compartir PDF
                              </button>
                            )}
                            {r.archivo_disponible ? (
                              <button
                                type="button"
                                onClick={() => void alDescargar(r.id_recibo)}
                                className="whitespace-nowrap font-medium text-teal-700 hover:underline"
                              >
                                Descargar PDF
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void alReintentar(r.id_recibo)}
                                disabled={reintentar.isPending}
                                className="whitespace-nowrap font-medium text-amber-700 hover:underline"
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
                                className="whitespace-nowrap font-medium text-red-700 hover:underline"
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

      {waRecibo && (
        <Modal titulo="Enviar recibo por WhatsApp" onCerrar={() => setWaRecibo(null)}>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-600">
              No hay teléfono registrado para{' '}
              <strong>{waRecibo.titular_nombre ?? waRecibo.nombre_pagador}</strong>. Ingrese un
              número de WhatsApp de 8 dígitos para enviarlo.
            </p>
            <div>
              <label htmlFor="wa-tel-modal" className="mb-1 block text-sm font-medium text-slate-700">
                Número de WhatsApp
              </label>
              <input
                id="wa-tel-modal"
                type="tel"
                inputMode="numeric"
                maxLength={8}
                placeholder="Ej. 82937920"
                value={waTelefono}
                onChange={(e) => setWaTelefono(e.target.value.replace(/\D/g, '').slice(0, 8))}
                className={CLASE_INPUT}
              />
              {waError && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {waError}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  const mensaje = mensajeDeRecibo(waRecibo)
                  setWaRecibo(null)
                  abrirWhatsAppRecibo(mensaje, null)
                }}
                className={CLASE_BOTON_SECUNDARIO}
              >
                Enviar sin guardar
              </button>
              <button
                type="button"
                onClick={() => void alConfirmarWa()}
                disabled={waGuardando}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {waGuardando ? 'Guardando…' : 'Guardar y enviar'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
