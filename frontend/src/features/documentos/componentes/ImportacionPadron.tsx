import { useState, type ChangeEvent } from 'react'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { Modal } from '../../abonados/componentes/Modal'
import { EstadoCarga } from '../../comun/estados'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { ErrorApi } from '../../../lib/api'
import { dispararDescarga } from '../../../lib/descargas'
import { columnasImportacion, importarPadron, vistaPreviasImportacion } from '../api'
import {
  CAMPOS_PADRON,
  type ColumnasImportacion,
  type FilaImportacion,
  type MapeoColumnas,
  type ResultadoImportacion,
  type VistaPreviaImportacion,
} from '../tipos'

const LIMITE_MB = 5
const FORMATOS = '.csv,.xlsx'
const FILAS_MOSTRADAS = 100

type Cargando = 'columnas' | 'previa' | 'confirmar' | null

/**
 * Importación inicial del padrón desde CSV o XLSX (Fase 11). Cuatro pasos:
 * archivo → mapeo de columnas → vista previa sin escribir → confirmación.
 * Cada fila se valora antes de insertarse y las omitidas se descargan en CSV.
 */
export function ImportacionPadron() {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [columnas, setColumnas] = useState<ColumnasImportacion | null>(null)
  const [mapeo, setMapeo] = useState<MapeoColumnas>({})
  const [previa, setPrevia] = useState<VistaPreviaImportacion | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState<Cargando>(null)
  const [confirmar, setConfirmar] = useState(false)

  const faltantes = CAMPOS_PADRON.filter((c) => c.obligatorio && !mapeo[c.campo])

  const reiniciar = () => {
    setArchivo(null)
    setColumnas(null)
    setMapeo({})
    setPrevia(null)
    setResultado(null)
    setError(null)
    setCargando(null)
    setConfirmar(false)
  }

  const alElegirArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const seleccionado = e.target.files?.[0]
    e.target.value = ''
    if (!seleccionado) return
    reiniciar()
    if (seleccionado.size > LIMITE_MB * 1024 * 1024) {
      setError(`El archivo excede ${LIMITE_MB} MB. Divida el padrón en archivos más pequeños.`)
      return
    }
    setCargando('columnas')
    try {
      const respuesta = await columnasImportacion(seleccionado)
      setArchivo(seleccionado)
      setColumnas(respuesta)
      setMapeo(respuesta.mapeo)
    } catch (e2) {
      setError(e2 instanceof ErrorApi ? e2.message : 'No se pudo leer el archivo.')
    } finally {
      setCargando(null)
    }
  }

  const alVerPrevia = async () => {
    if (!archivo || faltantes.length > 0) return
    setError(null)
    setCargando('previa')
    try {
      setPrevia(await vistaPreviasImportacion(archivo, mapeo))
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo generar la vista previa.')
    } finally {
      setCargando(null)
    }
  }

  const alImportar = async () => {
    if (!archivo) return
    setConfirmar(false)
    setError(null)
    setCargando('confirmar')
    try {
      setResultado(await importarPadron(archivo, mapeo))
      setPrevia(null)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo importar el padrón.')
    } finally {
      setCargando(null)
    }
  }

  const omitidas = resultado
    ? resultado.filas.filter((f) => f.estado !== 'lista')
    : []

  return (
    <div className="flex flex-col gap-4">
      <AlertaError mensaje={error} />

      {cargando === 'columnas' && <EstadoCarga texto="Leyendo el archivo…" />}
      {cargando === 'previa' && <EstadoCarga texto="Revisando las filas…" />}
      {cargando === 'confirmar' && <EstadoCarga texto="Importando el padrón…" />}

      {!cargando && resultado && (
        <ResultadoImportacion
          resultado={resultado}
          omitidas={omitidas}
          onOtroArchivo={reiniciar}
        />
      )}

      {!cargando && !resultado && previa && (
        <VistaPrevia
          previa={previa}
          onVolver={() => setPrevia(null)}
          onConfirmar={() => setConfirmar(true)}
        />
      )}

      {!cargando && !resultado && !previa && columnas && archivo && (
        <MapeoColumnas
          columnas={columnas}
          mapeo={mapeo}
          onChangeMapeo={(campo, columna) =>
            setMapeo((m) => ({ ...m, [campo]: columna || null }))
          }
          faltantes={faltantes}
          onVolver={reiniciar}
          onPrevia={() => void alVerPrevia()}
        />
      )}

      {!cargando && !resultado && !previa && !columnas && (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <h2 className="text-base font-semibold text-slate-800">
            Importar el padrón desde un archivo
          </h2>
          <p className="mx-auto max-w-xl text-sm text-slate-600">
            Suba un archivo <strong>.csv</strong> o <strong>.xlsx</strong> con los abonados. El
            sistema leerá las columnas, le pedirá que las asigne a los campos del padrón y
            mostrará una vista previa antes de escribir nada.
          </p>
          <p className="mx-auto max-w-xl rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Antes de importar, verifique que el archivo tiene la estructura correcta y que cuenta
            con un respaldo de sus datos. La importación no se puede deshacer desde la interfaz.
          </p>
          <div>
            <label
              htmlFor="import-archivo"
              className={`inline-block cursor-pointer ${CLASE_BOTON_PRIMARIO}`}
            >
              Elegir archivo
            </label>
            <input
              id="import-archivo"
              type="file"
              accept={FORMATOS}
              className="sr-only"
              onChange={(e) => void alElegirArchivo(e)}
            />
          </div>
          <p className="text-xs text-slate-500">Máximo {LIMITE_MB} MB · columnas con encabezado</p>
        </div>
      )}

      {confirmar && previa && (
        <Modal titulo="Confirmar importación" onCerrar={() => setConfirmar(false)}>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-slate-700">
              Se insertarán <strong>{previa.listas} abonados</strong> del archivo{' '}
              <span className="font-medium">{previa.archivo_nombre}</span>. Las{' '}
              {previa.duplicadas} filas duplicadas y las {previa.con_error} con error se omitirán y
              podrán descargarse en un reporte.
            </p>
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Esta acción escribe en el padrón y no se puede deshacer desde la interfaz. Confirme
              que el respaldo de sus datos está al día.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmar(false)}
                className={CLASE_BOTON_SECUNDARIO}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void alImportar()}
                className={CLASE_BOTON_PRIMARIO}
              >
                Sí, importar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ mapeo

function MapeoColumnas({
  columnas,
  mapeo,
  onChangeMapeo,
  faltantes,
  onVolver,
  onPrevia,
}: {
  columnas: ColumnasImportacion
  mapeo: MapeoColumnas
  onChangeMapeo: (campo: string, columna: string) => void
  faltantes: { campo: string; etiqueta: string; obligatorio: boolean }[]
  onVolver: () => void
  onPrevia: () => void
}) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-800">Asignar columnas del archivo</h2>
          <p className="text-sm text-slate-600">
            Archivo <span className="font-medium">{columnas.archivo_nombre}</span> ·{' '}
            {columnas.columnas.length} columnas detectadas
          </p>
        </div>
        <button type="button" onClick={onVolver} className={CLASE_BOTON_SECUNDARIO}>
          Elegir otro archivo
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {CAMPOS_PADRON.map(({ campo, etiqueta, obligatorio }) => (
          <div key={campo}>
            <label
              htmlFor={`mapeo-${campo}`}
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              {etiqueta} {obligatorio && <span className="text-red-700">*</span>}
            </label>
            <select
              id={`mapeo-${campo}`}
              className={CLASE_INPUT}
              value={mapeo[campo] ?? ''}
              onChange={(e) => onChangeMapeo(campo, e.target.value)}
            >
              <option value="">— No importar —</option>
              {columnas.columnas.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      {faltantes.length > 0 && (
        <p className={CLASE_ERROR}>
          Asigne las columnas obligatorias: {faltantes.map((f) => f.etiqueta).join(', ')}.
        </p>
      )}
      {columnas.columnas.length === 0 && (
        <p className={CLASE_ERROR}>
          El archivo no tiene columnas con encabezado. Revise la primera fila del archivo.
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onPrevia} className={CLASE_BOTON_PRIMARIO}>
          Ver vista previa
        </button>
      </div>
      <p className="text-xs text-slate-500">
        La vista previa no escribe nada: solo calcula cuántas filas entrarían y cuáles se
        omitirían.
      </p>
    </div>
  )
}

// --------------------------------------------------------------- previa

function VistaPrevia({
  previa,
  onVolver,
  onConfirmar,
}: {
  previa: VistaPreviaImportacion
  onVolver: () => void
  onConfirmar: () => void
}) {
  const filas = previa.filas.slice(0, FILAS_MOSTRADAS)
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-800">Vista previa</h2>
        <p className="text-sm text-slate-600">
          Archivo <span className="font-medium">{previa.archivo_nombre}</span> · nada se ha escrito
          todavía
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Resumen titulo="Filas en el archivo" valor={previa.filas_total} tono="slate" />
        <Resumen titulo="Listas para importar" valor={previa.listas} tono="verde" />
        <Resumen titulo="Duplicadas" valor={previa.duplicadas} tono="ambar" />
        <Resumen titulo="Con error" valor={previa.con_error} tono="rojo" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Fila</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Nombre</th>
              <th className="px-3 py-2">Lugar</th>
              <th className="px-3 py-2">Motivo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filas.map((f) => (
              <tr key={f.fila} className="align-top">
                <td className="px-3 py-2 text-slate-600">{f.fila}</td>
                <td className="px-3 py-2">
                  <Chip estado={f.estado} />
                </td>
                <td className="px-3 py-2 text-slate-700">{f.datos.nombre_completo ?? '—'}</td>
                <td className="px-3 py-2 text-slate-700">{f.datos.lugar ?? '—'}</td>
                <td className="px-3 py-2 text-xs text-slate-500">
                  {f.mensajes.length > 0 ? f.mensajes.join(' · ') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {previa.filas.length > FILAS_MOSTRADAS && (
        <p className="text-xs text-slate-500">
          Mostrando las primeras {FILAS_MOSTRADAS} de {previa.filas.length} filas. El reporte final
          incluirá todas las filas omitidas.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onVolver} className={CLASE_BOTON_SECUNDARIO}>
          Volver al mapeo
        </button>
        <button type="button" onClick={onConfirmar} className={CLASE_BOTON_PRIMARIO}>
          Confirmar importación
        </button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------ resultado

function ResultadoImportacion({
  resultado,
  omitidas,
  onOtroArchivo,
}: {
  resultado: ResultadoImportacion
  omitidas: FilaImportacion[]
  onOtroArchivo: () => void
}) {
  const descargarReporte = () => {
    const csv = generarCsvOmitidas(omitidas)
    dispararDescarga(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'filas-omitidas.csv')
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="text-base font-semibold text-slate-800">Importación finalizada</h2>
        <p className="text-sm text-slate-600">
          Archivo <span className="font-medium">{resultado.archivo_origen}</span> · copia guardada
          en el archivo documental de la junta
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Resumen titulo="Insertadas" valor={resultado.insertadas} tono="verde" />
        <Resumen titulo="Duplicadas omitidas" valor={resultado.duplicadas} tono="ambar" />
        <Resumen titulo="Con error omitidas" valor={resultado.con_error} tono="rojo" />
        <Resumen titulo="Filas del archivo" valor={resultado.filas_total} tono="slate" />
      </div>

      {omitidas.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-medium">Filas que no se importaron</p>
          <p className="mt-1">
            Corrija el archivo y vuelva a importarlo: las filas ya insertadas se detectarán como
            duplicadas y no se duplicarán.
          </p>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {omitidas.length > 0 && (
          <button type="button" onClick={descargarReporte} className={CLASE_BOTON_SECUNDARIO}>
            Descargar reporte de omitidas (CSV)
          </button>
        )}
        <button type="button" onClick={onOtroArchivo} className={CLASE_BOTON_PRIMARIO}>
          Importar otro archivo
        </button>
      </div>
    </div>
  )
}

// --------------------------------------------------------------- auxiliares

function Resumen({
  titulo,
  valor,
  tono,
}: {
  titulo: string
  valor: number
  tono: 'slate' | 'verde' | 'ambar' | 'rojo'
}) {
  const colores = {
    slate: 'border-slate-200 text-slate-900',
    verde: 'border-emerald-200 text-emerald-800',
    ambar: 'border-amber-200 text-amber-900',
    rojo: 'border-red-200 text-red-800',
  } as const
  return (
    <div className={`min-w-36 flex-1 rounded-xl border bg-white p-4 ${colores[tono]}`}>
      <p className="text-xs font-semibold uppercase opacity-70">{titulo}</p>
      <p className="mt-1 text-xl font-semibold">{valor}</p>
    </div>
  )
}

function Chip({ estado }: { estado: FilaImportacion['estado'] }) {
  const estilo = {
    lista: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    duplicada: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-800',
  } as const
  const texto = { lista: 'Lista', duplicada: 'Duplicada', error: 'Con error' } as const
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${estilo[estado]}`}
    >
      {texto[estado]}
    </span>
  )
}

/** Comilla inicial a las celdas que una hoja de cálculo leería como fórmula. */
function escaparCelda(valor: string): string {
  let v = valor
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`
  if (/[",\n\r]/.test(v)) v = `"${v.replace(/"/g, '""')}"`
  return v
}

/**
 * CSV de las filas omitidas (OWASP: inyección de fórmulas en CSV).
 */
function generarCsvOmitidas(filas: FilaImportacion[]): string {
  const campos = CAMPOS_PADRON.map((c) => c.campo)
  const encabezado = ['fila', 'estado', 'mensajes', ...campos].map(escaparCelda).join(',')
  const lineas = filas.map((f) =>
    [String(f.fila), f.estado, f.mensajes.join('; '), ...campos.map((c) => f.datos[c] ?? '')]
      .map(escaparCelda)
      .join(','),
  )
  return [encabezado, ...lineas].join('\r\n')
}
