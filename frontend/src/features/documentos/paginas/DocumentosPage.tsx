import { useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { puede } from '../../../lib/permisos'
import { ErrorApi } from '../../../lib/api'
import {
  CLASE_BOTON_ACCION_TARJETA,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { FormDocumento } from '../formularios/FormDocumento'
import { ImportacionPadron } from '../componentes/ImportacionPadron'
import { descargarDocumento } from '../api'
import { useDocumentos, useTiposDocumento } from '../hooks'
import type { Documento } from '../tipos'

const POR_PAGINA = 20

type Pestana = 'documentos' | 'importacion'

/**
 * Sección de documentos (RF-15, Fase 11): archivo privado de actas,
 * convenios y respaldos, más la importación inicial de padrón en su propia
 * pestaña (visible solo con `importar_datos`, D-033: comodidad, no autoridad).
 */
export function DocumentosPage() {
  const { junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const puedeImportar = puede(permisos, 'importar_datos')
  const [pestana, setPestana] = useState<Pestana>('documentos')

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Documentos</h1>

      <div role="tablist" aria-label="Secciones de documentos" className="flex gap-1 border-b border-slate-200">
        <BotonPestana
          activa={pestana === 'documentos'}
          onClick={() => setPestana('documentos')}
          etiqueta="Documentos"
        />
        {puedeImportar && (
          <BotonPestana
            activa={pestana === 'importacion'}
            onClick={() => setPestana('importacion')}
            etiqueta="Importación de padrón"
          />
        )}
      </div>

      {pestana === 'documentos' ? <SeccionDocumentos /> : <ImportacionPadron />}
    </div>
  )
}

function BotonPestana({
  activa,
  onClick,
  etiqueta,
}: {
  activa: boolean
  onClick: () => void
  etiqueta: string
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={activa}
      onClick={onClick}
      className={`-mb-px min-h-[44px] whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
        activa
          ? 'border-teal-700 text-teal-800'
          : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'
      }`}
    >
      {etiqueta}
    </button>
  )
}

function SeccionDocumentos() {
  const [q, setQ] = useState('')
  const [idTipo, setIdTipo] = useState<number | undefined>(undefined)
  const [pagina, setPagina] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [abriendo, setAbriendo] = useState(false)
  const [editando, setEditando] = useState<Documento | null>(null)

  const tipos = useTiposDocumento()
  const listado = useDocumentos(q, idTipo)

  const totalPaginas = Math.max(1, Math.ceil((listado.data?.total ?? 0) / POR_PAGINA))

  const alBuscar = (e: FormEvent) => {
    e.preventDefault()
    setPagina(1)
    // Los filtros ya viven en estado: la consulta se dispara con `q`/`idTipo`.
  }

  const alDescargar = async (idDocumento: number) => {
    setError(null)
    try {
      await descargarDocumento(idDocumento)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo descargar el documento.')
    }
  }

  const cerrarFormulario = () => {
    setAbriendo(false)
    setEditando(null)
  }

  const hayFiltros = q.trim() !== '' || idTipo !== undefined

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Actas, convenios, planos y respaldos de la junta. Los archivos se guardan de forma
          privada y solo se descargan desde esta sección.
        </p>
        <button
          type="button"
          onClick={() => setAbriendo(true)}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          Nuevo documento
        </button>
      </div>

      <AlertaError mensaje={error} />

      <form
        onSubmit={alBuscar}
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-end"
      >
        <div className="min-w-0 flex-1 sm:min-w-56">
          <label htmlFor="doc-buscar" className="mb-1 block text-sm font-medium text-slate-700">
            Buscar
          </label>
          <input
            id="doc-buscar"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPagina(1)
            }}
            placeholder="Título, número o descripción"
            className={CLASE_INPUT}
          />
        </div>
        <div className="min-w-0 sm:min-w-48">
          <label htmlFor="doc-filtro-tipo" className="mb-1 block text-sm font-medium text-slate-700">
            Tipo
          </label>
          <select
            id="doc-filtro-tipo"
            value={idTipo ?? ''}
            onChange={(e) => {
              setIdTipo(e.target.value ? Number(e.target.value) : undefined)
              setPagina(1)
            }}
            className={CLASE_INPUT}
          >
            <option value="">Todos</option>
            {(tipos.data ?? []).map((t) => (
              <option key={t.id_tipo_documento} value={t.id_tipo_documento}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Aplicar
        </button>
      </form>

      {listado.isPending && <EstadoCarga texto="Cargando documentos…" />}
      {listado.isError && (
        <EstadoError
          mensaje="No se pudieron cargar los documentos."
          onReintentar={() => void listado.refetch()}
        />
      )}
      {listado.data && listado.data.items.length === 0 && (
        <EstadoVacio
          titulo={hayFiltros ? 'Sin resultados' : 'Sin documentos'}
          mensaje={
            hayFiltros
              ? 'Ningún documento coincide con la búsqueda. Limpie los filtros para ver todo.'
              : 'Aún no hay documentos registrados. Use «Nuevo documento» para archivar el primer acta o convenio.'
          }
        />
      )}
      {listado.data && listado.data.items.length > 0 && (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {listado.data.items.map((d) => (
              <li
                key={d.id_documento}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{d.titulo}</p>
                    {d.descripcion && (
                      <p className="mt-0.5 text-xs text-slate-500">{d.descripcion}</p>
                    )}
                  </div>
                  <span className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {d.tipo}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {d.numero && <span>No. {d.numero}</span>}
                  {d.fecha_documento && <span className="whitespace-nowrap">{d.fecha_documento}</span>}
                  <span>{d.archivo ? d.nombre_archivo : 'Sin archivo'}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {d.archivo && (
                    <button
                      type="button"
                      onClick={() => void alDescargar(d.id_documento)}
                      className={CLASE_BOTON_ACCION_TARJETA}
                    >
                      Descargar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditando(d)}
                    className={`${CLASE_BOTON_SECUNDARIO} w-full`}
                  >
                    Editar
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Título</th>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Archivo</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listado.data.items.map((d) => (
                  <tr key={d.id_documento} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {d.tipo}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="block font-medium text-slate-900">{d.titulo}</span>
                      {d.descripcion && (
                        <span className="block max-w-md text-xs text-slate-500">
                          {d.descripcion}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {d.numero ?? '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {d.fecha_documento ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {d.archivo ? d.nombre_archivo : 'Sin archivo'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        {d.archivo && (
                          <button
                            type="button"
                            onClick={() => void alDescargar(d.id_documento)}
                            className="whitespace-nowrap font-medium text-teal-700 hover:underline"
                          >
                            Descargar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditando(d)}
                          className="whitespace-nowrap font-medium text-slate-600 hover:underline"
                        >
                          Editar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {listado.data && totalPaginas > 1 && (
        <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
          <span>
            Página {pagina} de {totalPaginas} · {listado.data.total} documentos
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagina <= 1}
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
              className={CLASE_BOTON_SECUNDARIO}
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={pagina >= totalPaginas}
              onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              className={CLASE_BOTON_SECUNDARIO}
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      {(abriendo || editando) && (
        <Modal
          titulo={editando ? 'Editar documento' : 'Nuevo documento'}
          onCerrar={cerrarFormulario}
        >
          <FormDocumento
            documento={editando ?? undefined}
            tipos={tipos.data ?? []}
            onExito={cerrarFormulario}
            onCerrar={cerrarFormulario}
          />
        </Modal>
      )}
    </div>
  )
}
