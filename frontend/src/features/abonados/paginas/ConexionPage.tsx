import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAnularRegularizacion, useConexion, useRegularizaciones } from '../hooks'
import { EstadoCarga, EstadoError } from '../../comun/estados'
import { Modal } from '../componentes/Modal'
import { AlertaError } from '../componentes/AlertaError'
import { EtiquetaEstadoConexion } from '../componentes/Etiquetas'
import { formatoFechaDMY, formatoMonto } from '../../cobros/utilidades'
import { FormConexionEdicion } from '../formularios/FormConexion'
import { FormRegularizacion } from '../formularios/FormRegularizacion'
import { FormCorte, FormReconexion, FormTitular } from '../formularios/FormTitularCorte'
import { useAuth } from '../../auth/AuthContext'
import { ErrorApi } from '../../../lib/api'
import { puede } from '../../../lib/permisos'
import type { RegularizacionHistorica } from '../tipos'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
  CLASE_MONTO,
} from '../componentes/campos'

type Accion = 'titular' | 'corte' | 'reconexion' | 'edicion' | 'regularizacion' | null

/**
 * Ficha de la conexión (CU-02): resumen, saldo, titular vigente e historial,
 * cortes (eventos con fecha y motivo) y tareas de reconexión.
 */
export function ConexionPage() {
  const { id } = useParams<{ id: string }>()
  const idPegue = Number(id)
  const navigate = useNavigate()
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeGestionar = puede(permisos, 'gestionar_datos_maestros')
  const puedeCortes = puede(permisos, 'gestionar_titularidades_cortes')
  const puedeRegularizar =
    puede(permisos, 'registrar_cobros') || puede(permisos, 'gestionar_datos_maestros')

  const { data, isPending, isError, refetch } = useConexion(idPegue)
  const { data: regularizaciones = [] } = useRegularizaciones(idPegue)
  const [accion, setAccion] = useState<Accion>(null)
  const [regulAnulando, setRegulAnulando] = useState<RegularizacionHistorica | null>(null)

  if (isPending) return <EstadoCarga texto="Cargando conexión…" />
  if (isError) {
    return (
      <div className="flex flex-col gap-4">
        <EstadoError
          mensaje="No se pudo cargar la conexión. Puede que ya no exista."
          onReintentar={() => void refetch()}
        />
        <div>
          <button type="button" onClick={() => navigate('/abonados')} className={CLASE_BOTON_SECUNDARIO}>
            Volver al listado
          </button>
        </div>
      </div>
    )
  }

  const { pegue, titularidades, cortes, tareas, saldo_conexion } = data
  const titularVigente = titularidades.find((t) => t.fecha_fin === null) ?? null
  const corteAbierto = cortes.find((c) => c.fecha_reconexion === null) ?? null

  const rutaFicha = titularVigente
    ? `/abonados/${titularVigente.id_persona}`
    : '/abonados'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <button
            type="button"
            onClick={() => navigate(rutaFicha)}
            aria-label="Volver"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Volver
          </button>
          <div className="min-w-0">
            <p className="font-mono text-xs text-slate-500">Conexión #{pegue.id_pegue}</p>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900 sm:text-2xl">
              {pegue.ubicacion ?? 'Sin lugar'}
              <EtiquetaEstadoConexion estado={pegue.estado} cortada={pegue.cortada} />
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:w-auto">
          {puedeGestionar && (
            <button
              type="button"
              onClick={() => setAccion('edicion')}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:flex-none"
            >
              Editar conexión
            </button>
          )}
          <Link
            to={`/mora/estado/${pegue.id_pegue}`}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:flex-none"
          >
            Estado de cuenta
          </Link>
          {puedeRegularizar && (
            <button
              type="button"
              onClick={() => setAccion('regularizacion')}
              className="inline-flex min-h-[40px] w-full items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto"
            >
              Regularizar histórico
            </button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Personas</dt>
          <dd className="mt-1 text-lg font-semibold text-slate-900">
            {pegue.num_personas === null ? 'Sin registrar' : pegue.num_personas}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Costo de conexión</dt>
          <dd className={`mt-1 text-lg font-semibold text-slate-900 ${CLASE_MONTO}`}>
            {formatoMonto(pegue.costo_conexion)}
          </dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-slate-500">Fecha de instalación</dt>
          <dd className="mt-1 text-lg font-semibold text-slate-900">
            {pegue.fecha_instalacion ? formatoFechaDMY(pegue.fecha_instalacion) : 'Sin registrar'}
          </dd>
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
          <dt className="text-teal-800">Saldo de conexión</dt>
          <dd className={`mt-1 text-lg font-semibold text-teal-900 ${CLASE_MONTO}`}>
            {formatoMonto(saldo_conexion)}
          </dd>
        </div>
      </dl>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase text-slate-500">Titular vigente</h2>
          {titularVigente && puedeCortes && (
            <button
              type="button"
              onClick={() => setAccion('titular')}
              className={CLASE_BOTON_SECUNDARIO}
            >
              Cambiar titular
            </button>
          )}
        </div>
        {titularVigente ? (
          <Link
            to={`/abonados/${titularVigente.id_persona}`}
            className="text-base font-medium text-teal-700 hover:underline"
          >
            {titularVigente.nombre_persona}
          </Link>
        ) : (
          <p className="text-sm text-slate-500">Sin titular vigente.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
          Historial de titularidad
        </h2>
        {titularidades.length === 0 ? (
          <p className="text-sm text-slate-500">Sin registros.</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2 md:hidden">
              {titularidades.map((t) => (
                <li
                  key={t.id_titularidad}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <p className="font-medium text-slate-900">{t.nombre_persona}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {formatoFechaDMY(t.fecha_inicio)} →{' '}
                    {t.fecha_fin ? formatoFechaDMY(t.fecha_fin) : 'vigente'}
                  </p>
                  {t.motivo && <p className="mt-1 text-xs text-slate-500">{t.motivo}</p>}
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Persona</th>
                    <th className="py-2 pr-4">Desde</th>
                    <th className="py-2 pr-4">Hasta</th>
                    <th className="py-2">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {titularidades.map((t) => (
                    <tr key={t.id_titularidad}>
                      <td className="py-2 pr-4 font-medium text-slate-800">{t.nombre_persona}</td>
                      <td className="py-2 pr-4 whitespace-nowrap text-slate-600">
                        {formatoFechaDMY(t.fecha_inicio)}
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap text-slate-600">
                        {t.fecha_fin ? formatoFechaDMY(t.fecha_fin) : '—'}
                      </td>
                      <td className="py-2 text-slate-600">{t.motivo ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase text-slate-500">Cortes</h2>
          <div className="flex gap-2">
            {puedeCortes && pegue.estado === 'ACTIVO' && !corteAbierto && (
              <button
                type="button"
                onClick={() => setAccion('corte')}
                className={CLASE_BOTON_SECUNDARIO}
              >
                Registrar corte
              </button>
            )}
            {puedeCortes && corteAbierto && (
              <button
                type="button"
                onClick={() => setAccion('reconexion')}
                className={CLASE_BOTON_PRIMARIO}
              >
                Registrar reconexión
              </button>
            )}
          </div>
        </div>
        {cortes.length === 0 ? (
          <p className="text-sm text-slate-500">Sin cortes registrados.</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2 md:hidden">
              {cortes.map((c) => (
                <li
                  key={c.id_corte}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">{c.fecha_corte}</span>
                    {c.fecha_reconexion ? (
                      <span className="text-xs text-slate-600">
                        Reconexión: {c.fecha_reconexion}
                      </span>
                    ) : (
                      <span className="whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                        Corte abierto
                      </span>
                    )}
                  </div>
                  {c.motivo && <p className="mt-1 text-xs text-slate-500">{c.motivo}</p>}
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Fecha de corte</th>
                    <th className="py-2 pr-4">Motivo</th>
                    <th className="py-2">Reconexión</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cortes.map((c) => (
                    <tr key={c.id_corte}>
                      <td className="py-2 pr-4 whitespace-nowrap font-medium text-slate-800">
                        {c.fecha_corte}
                      </td>
                      <td className="py-2 pr-4 text-slate-600">{c.motivo ?? '—'}</td>
                      <td className="py-2 whitespace-nowrap">
                        {c.fecha_reconexion ?? (
                          <span className="text-xs font-semibold text-red-700">Corte abierto</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
          Tareas de reconexión
        </h2>
        {tareas.length === 0 ? (
          <p className="text-sm text-slate-500">Sin tareas de reconexión registradas.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {tareas.map((t) => (
              <li key={t.id_tarea} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-700">{t.descripcion}</span>
                <span className="text-slate-500">
                  <span className={CLASE_MONTO}>{formatoMonto(t.valor_equivalente)}</span> ·{' '}
                  <span className="whitespace-nowrap">{t.fecha}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {regularizaciones.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">
            Regularizaciones históricas
          </h2>
          <ul className="flex flex-col gap-2 text-sm">
            {regularizaciones.map((reg) => {
              const anulada = reg.estado === 'ANULADA'
              return (
                <li
                  key={reg.id}
                  className={`rounded-lg border p-3 text-sm ${
                    anulada ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {reg.periodo_desde} → {reg.periodo_hasta}
                      </span>
                      <span
                        className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                          anulada
                            ? 'border border-red-200 bg-red-50 text-red-700'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {anulada ? 'Anulada' : 'Activa'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-600">
                        Recibo: {reg.referencia_documento} · {formatoFechaDMY(reg.fecha_documento)}
                      </span>
                      {!anulada && puedeRegularizar && (
                        <button
                          type="button"
                          onClick={() => setRegulAnulando(reg)}
                          className="inline-flex min-h-[30px] items-center rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50"
                        >
                          Anular
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{reg.motivo}</p>
                  {anulada && reg.motivo_anulacion && (
                    <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800">
                      Motivo de anulación: {reg.motivo_anulacion}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {accion === 'titular' && (
        <Modal titulo="Cambiar titular" onCerrar={() => setAccion(null)}>
          <FormTitular
            idPegue={pegue.id_pegue}
            titularActual={
              titularVigente
                ? {
                    id_persona: titularVigente.id_persona,
                    clave: '',
                    nombre_completo: titularVigente.nombre_persona,
                    identidad: null,
                    telefono: null,
                  }
                : null
            }
            onExito={() => setAccion(null)}
          />
        </Modal>
      )}

      {accion === 'corte' && (
        <Modal titulo="Registrar corte" onCerrar={() => setAccion(null)}>
          <FormCorte idPegue={pegue.id_pegue} onExito={() => setAccion(null)} />
        </Modal>
      )}

      {accion === 'reconexion' && (
        <Modal titulo="Registrar reconexión" onCerrar={() => setAccion(null)}>
          <FormReconexion idPegue={pegue.id_pegue} onExito={() => setAccion(null)} />
        </Modal>
      )}

      {accion === 'edicion' && (
        <Modal titulo="Editar conexión" onCerrar={() => setAccion(null)}>
          <FormConexionEdicion conexion={pegue} onExito={() => setAccion(null)} />
        </Modal>
      )}

      {accion === 'regularizacion' && (
        <Modal titulo="Regularizar histórico" onCerrar={() => setAccion(null)}>
          <FormRegularizacion idPegue={pegue.id_pegue} onExito={() => setAccion(null)} />
        </Modal>
      )}

      {regulAnulando && (
        <Modal titulo="Anular regularización histórica" onCerrar={() => setRegulAnulando(null)}>
          <FormAnularRegularizacion
            idPegue={pegue.id_pegue}
            regularizacion={regulAnulando}
            onExito={() => setRegulAnulando(null)}
          />
        </Modal>
      )}
    </div>
  )
}

function FormAnularRegularizacion({
  idPegue,
  regularizacion,
  onExito,
}: {
  idPegue: number
  regularizacion: RegularizacionHistorica
  onExito: () => void
}) {
  const anular = useAnularRegularizacion(idPegue)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)

  const alEnviar = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (motivo.trim().length < 10) {
      setError('El motivo de anulación debe tener al menos 10 caracteres.')
      return
    }
    try {
      await anular.mutateAsync({ idRegularizacion: regularizacion.id, motivo: motivo.trim() })
      onExito()
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : 'No se pudo anular la regularización.')
    }
  }

  return (
    <form onSubmit={(e) => void alEnviar(e)} className="flex flex-col gap-3" noValidate>
      <p className="text-sm text-slate-700">
        Se anulará la regularización{' '}
        <span className="font-mono font-semibold">
          {regularizacion.periodo_desde} → {regularizacion.periodo_hasta}
        </span>{' '}
        (Recibo: {regularizacion.referencia_documento}). El registro se conservará para auditoría
        y esos meses volverán a considerarse pendientes si no tienen cobro vigente.
      </p>
      <div>
        <label htmlFor="motivo-anulacion-reg" className="mb-1 block text-sm font-medium text-slate-700">
          Motivo de anulación *
        </label>
        <textarea
          id="motivo-anulacion-reg"
          rows={3}
          maxLength={1000}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Explique por qué se anula esta regularización (mínimo 10 caracteres)."
          className={CLASE_INPUT}
          required
        />
        {motivo.trim().length > 0 && motivo.trim().length < 10 && (
          <p className={CLASE_ERROR}>Mínimo 10 caracteres.</p>
        )}
      </div>
      <AlertaError mensaje={error} />
      <button
        type="submit"
        disabled={anular.isPending}
        className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
      >
        {anular.isPending ? 'Anulando…' : 'Confirmar anulación'}
      </button>
    </form>
  )
}
