import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAbonado } from '../hooks'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../componentes/Modal'
import { Etiqueta, EtiquetaEstadoConexion } from '../componentes/Etiquetas'
import { formatoMonto } from '../../cobros/utilidades'
import { FormPersona } from '../formularios/FormPersona'
import { FormConexionNueva } from '../formularios/FormConexion'
import { useAuth } from '../../auth/AuthContext'
import { puede } from '../../../lib/permisos'
import {
  CLASE_BOTON_ACCION_TARJETA,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
} from '../componentes/campos'

/**
 * Ficha del abonado (CU-02): datos personales editables y sus conexiones
 * con acceso a la ficha de cada una.
 */
export function AbonadoFichaPage() {
  const { id } = useParams<{ id: string }>()
  const idPersona = Number(id)
  const navigate = useNavigate()
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeGestionar = puede(permisos, 'gestionar_datos_maestros')

  const { data, isPending, isError, refetch } = useAbonado(idPersona)
  const [editarPersona, setEditarPersona] = useState(false)
  const [nuevaConexion, setNuevaConexion] = useState(false)

  if (isPending) return <EstadoCarga texto="Cargando ficha…" />
  if (isError) {
    return (
      <div className="flex flex-col gap-4">
        <EstadoError
          mensaje="No se pudo cargar la ficha. Puede que el abonado ya no exista."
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

  const { persona, conexiones } = data

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <button
            type="button"
            onClick={() => navigate('/abonados')}
            aria-label="Volver al listado"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Volver
          </button>
          <div className="min-w-0">
            <p className="font-mono text-xs text-slate-500">{persona.clave}</p>
            <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
              {persona.nombre_completo}
            </h1>
          </div>
        </div>
        {puedeGestionar && (
          <button
            type="button"
            onClick={() => setEditarPersona(true)}
            className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}
          >
            Editar datos personales
          </button>
        )}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase text-slate-500">Datos personales</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Identidad</dt>
            <dd className="font-medium text-slate-800">{persona.identidad ?? 'Sin registrar'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Teléfono</dt>
            <dd className="font-medium text-slate-800">{persona.telefono ?? 'Sin registrar'}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Conexiones</dt>
            <dd className="font-medium text-slate-800">{conexiones.length}</dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase text-slate-500">Conexiones</h2>
          {puedeGestionar && (
            <button
              type="button"
              onClick={() => setNuevaConexion(true)}
              className={CLASE_BOTON_PRIMARIO}
            >
              Nueva conexión
            </button>
          )}
        </div>

        {conexiones.length === 0 ? (
          <EstadoVacio
            titulo="Sin conexiones"
            mensaje="Esta persona aún no tiene una conexión registrada."
          >
            {puedeGestionar && (
              <button
                type="button"
                onClick={() => setNuevaConexion(true)}
                className={CLASE_BOTON_PRIMARIO}
              >
                Nueva conexión
              </button>
            )}
          </EstadoVacio>
        ) : (
          <ul className="flex flex-col gap-3">
            {conexiones.map((c) => (
              <li
                key={c.id_pegue}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2.5 text-sm">
                  <EtiquetaEstadoConexion estado={c.estado} cortada={c.cortada} />
                  <span className="font-medium text-slate-800">{c.ubicacion ?? 'Sin lugar'}</span>
                  <span className="text-slate-500">
                    {c.num_personas === null
                      ? 'Personas sin registrar'
                      : `${c.num_personas} persona(s)`}
                  </span>
                  <Etiqueta texto={formatoMonto(c.costo_conexion)} tono="teal" />
                </div>
                <Link
                  to={`/conexiones/${c.id_pegue}`}
                  className={`${CLASE_BOTON_ACCION_TARJETA} sm:w-auto sm:border-transparent sm:bg-transparent sm:px-2 sm:py-1 sm:hover:bg-transparent sm:hover:underline`}
                >
                  Ver conexión →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editarPersona && (
        <Modal titulo="Editar datos personales" onCerrar={() => setEditarPersona(false)}>
          <FormPersona persona={persona} onExito={() => setEditarPersona(false)} />
        </Modal>
      )}

      {nuevaConexion && (
        <Modal titulo="Nueva conexión para esta persona" onCerrar={() => setNuevaConexion(false)}>
          <FormConexionNueva idPersona={persona.id_persona} onExito={() => setNuevaConexion(false)} />
        </Modal>
      )}
    </div>
  )
}
