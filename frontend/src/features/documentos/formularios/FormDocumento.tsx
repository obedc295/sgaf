import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { aMetadatos, esquemaDocumento, type DatosDocumento } from '../esquemas'
import { useCrearDocumento, useModificarDocumento } from '../hooks'
import type { Documento, TipoDocumento } from '../tipos'

const LIMITE_MB = 5
const FORMATOS = '.pdf,.jpg,.jpeg,.png,.webp'

/**
 * Alta o edición de metadatos de un documento (RF-15). En alta el archivo
 * es obligatorio y viaja en la misma petición; en edición se puede sustituir
 * el archivo por uno nuevo sin perder la fila ni su historial.
 */
export function FormDocumento({
  documento,
  tipos,
  onExito,
  onCerrar,
}: {
  documento?: Documento
  tipos: TipoDocumento[]
  onExito: () => void
  onCerrar: () => void
}) {
  const crear = useCrearDocumento()
  const modificar = useModificarDocumento()
  const esEdicion = documento !== undefined

  const [archivo, setArchivo] = useState<File | null>(null)
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosDocumento>({
    resolver: zodResolver(esquemaDocumento),
    defaultValues: esEdicion
      ? {
          id_tipo_documento: String(documento.id_tipo_documento),
          titulo: documento.titulo,
          numero: documento.numero ?? '',
          fecha_documento: documento.fecha_documento ?? '',
          descripcion: documento.descripcion ?? '',
        }
      : { id_tipo_documento: '', titulo: '', numero: '', fecha_documento: '', descripcion: '' },
  })

  const alEnviar = async (datos: DatosDocumento) => {
    setErrorServidor(null)
    setErrorArchivo(null)
    if (!esEdicion && !archivo) {
      setErrorArchivo('Adjunte el archivo del documento (JPG, PNG, WEBP o PDF).')
      return
    }
    if (archivo && archivo.size > LIMITE_MB * 1024 * 1024) {
      setErrorArchivo(`El archivo excede ${LIMITE_MB} MB. Use un archivo más ligero.`)
      return
    }
    try {
      const metadatos = aMetadatos(datos)
      if (esEdicion) {
        await modificar.mutateAsync({
          id: documento.id_documento,
          metadatos,
          archivo: archivo ?? undefined,
        })
      } else {
        await crear.mutateAsync({ metadatos, archivo: archivo as File })
      }
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo guardar el documento.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div>
        <label htmlFor="doc-tipo" className="mb-1 block text-sm font-medium text-slate-700">
          Tipo de documento *
        </label>
        <select
          id="doc-tipo"
          className={CLASE_INPUT}
          aria-invalid={errors.id_tipo_documento ? true : undefined}
          {...register('id_tipo_documento')}
        >
          <option value="">Seleccione…</option>
          {tipos.map((t) => (
            <option key={t.id_tipo_documento} value={t.id_tipo_documento}>
              {t.nombre}
            </option>
          ))}
        </select>
        {errors.id_tipo_documento && (
          <p className={CLASE_ERROR}>{errors.id_tipo_documento.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="doc-titulo" className="mb-1 block text-sm font-medium text-slate-700">
          Título *
        </label>
        <input
          id="doc-titulo"
          type="text"
          placeholder="Ej. Acta de asamblea ordinaria"
          className={CLASE_INPUT}
          aria-invalid={errors.titulo ? true : undefined}
          {...register('titulo')}
        />
        {errors.titulo && <p className={CLASE_ERROR}>{errors.titulo.message}</p>}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label htmlFor="doc-numero" className="mb-1 block text-sm font-medium text-slate-700">
            Número o folio
          </label>
          <input
            id="doc-numero"
            type="text"
            placeholder="Ej. 001"
            className={CLASE_INPUT}
            aria-invalid={errors.numero ? true : undefined}
            {...register('numero')}
          />
          {errors.numero && <p className={CLASE_ERROR}>{errors.numero.message}</p>}
        </div>
        <div className="flex-1">
          <label htmlFor="doc-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha del documento
          </label>
          <input
            id="doc-fecha"
            type="date"
            className={CLASE_INPUT}
            {...register('fecha_documento')}
          />
        </div>
      </div>

      <div>
        <label htmlFor="doc-descripcion" className="mb-1 block text-sm font-medium text-slate-700">
          Descripción
        </label>
        <textarea
          id="doc-descripcion"
          rows={3}
          placeholder="Motivo, lugar de la reunión, observaciones…"
          className={CLASE_INPUT}
          aria-invalid={errors.descripcion ? true : undefined}
          {...register('descripcion')}
        />
        {errors.descripcion && <p className={CLASE_ERROR}>{errors.descripcion.message}</p>}
      </div>

      <div>
        <label htmlFor="doc-archivo" className="mb-1 block text-sm font-medium text-slate-700">
          {esEdicion ? 'Sustituir archivo (opcional)' : 'Archivo *'}
        </label>
        <input
          id="doc-archivo"
          type="file"
          accept={FORMATOS}
          className={CLASE_INPUT}
          onChange={(e) => {
            setErrorArchivo(null)
            setArchivo(e.target.files?.[0] ?? null)
          }}
        />
        <p className="mt-1 text-xs text-slate-500">
          {esEdicion && !archivo
            ? `Archivo actual: ${documento.nombre_archivo ?? 'sin archivo'}`
            : 'JPG, PNG, WEBP o PDF, hasta 5 MB. El archivo queda guardado en forma privada.'}
        </p>
        {errorArchivo && <p className={CLASE_ERROR}>{errorArchivo}</p>}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button type="submit" disabled={isSubmitting} className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}>
          {isSubmitting ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
