import { useMemo, useState } from 'react'
import { useForm, type FieldErrors, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { aPayloadEgreso, esquemaEgreso, type DatosEgreso } from '../esquemas'
import { useComprobantes, useConceptosEgreso, useCrearEgreso, useTiposComprobante } from '../hooks'
import { subirArchivoComprobante } from '../api'
import type { Egreso } from '../tipos'

/** Fecha local en formato ISO: `toISOString` usa UTC y por la tarde ya
 * devolvería el día siguiente, dejando el egreso con fecha "futura". */
const HOY = (() => {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
})()

/**
 * Registro de un egreso con su comprobante obligatorio (CU-05 pasos 3–6,
 * RNF-04): se crea el comprobante en el mismo acto o se reutiliza uno
 * existente de la junta (compartido, 3a/8a).
 */
export function FormEgreso({
  onExito,
  onCerrar,
}: {
  onExito: (egreso: Egreso, aviso?: string) => void
  onCerrar: () => void
}) {
  const crear = useCrearEgreso()
  const { data: conceptos } = useConceptosEgreso()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [archivo, setArchivo] = useState<File | null>(null)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<DatosEgreso>({
    resolver: zodResolver(esquemaEgreso),
    defaultValues: {
      modo: 'nuevo',
      fecha: HOY,
      comprobante_fecha: HOY,
      id_concepto: '',
      monto: '',
      descripcion: '',
      beneficiario: '',
      id_comprobante: '',
      id_tipo_comprobante: '',
      numero_documento: '',
      proveedor: '',
    },
  })

  const [modo, setModo] = useState<'nuevo' | 'existente'>('nuevo')

  const alCambiarModo = (valor: 'nuevo' | 'existente') => {
    setModo(valor)
    setValue('modo', valor, { shouldValidate: isSubmitted })
  }
  const alEnviar = async (datos: DatosEgreso) => {
    setErrorServidor(null)
    try {
      const egreso = await crear.mutateAsync(aPayloadEgreso(datos))
      if (archivo) {
        try {
          await subirArchivoComprobante(egreso.id_comprobante, archivo)
        } catch (e) {
          const detalle = e instanceof ErrorApi ? e.message : 'error desconocido'
          onExito(egreso, `Egreso registrado, pero el archivo no se pudo adjuntar: ${detalle}`)
          return
        }
      }
      onExito(egreso)
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar el egreso.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-slate-700">Comprobante de respaldo *</legend>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              value="nuevo"
              checked={modo === 'nuevo'}
              onChange={() => alCambiarModo('nuevo')}
            />
            Registrar comprobante nuevo
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              value="existente"
              checked={modo === 'existente'}
              onChange={() => alCambiarModo('existente')}
            />
            Usar comprobante existente
          </label>
        </div>
      </fieldset>

      {modo === 'nuevo' && <ComprobantesNuevos register={register} errors={errors} />}

      {modo === 'existente' && (
        <Existente register={register} errors={errors} />
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="egreso-concepto" className="mb-1 block text-sm font-medium text-slate-700">
            Tipo de gasto *
          </label>
          <select id="egreso-concepto" className={CLASE_INPUT} {...register('id_concepto')}>
            <option value="">Seleccione…</option>
            {(conceptos ?? []).map((c) => (
              <option key={c.id_concepto} value={c.id_concepto}>
                {c.nombre}
              </option>
            ))}
          </select>
          {errors.id_concepto && <p role="alert" className={CLASE_ERROR}>{errors.id_concepto.message}</p>}
        </div>

        <div>
          <label htmlFor="egreso-monto" className="mb-1 block text-sm font-medium text-slate-700">
            Monto en lempiras *
          </label>
          <input
            id="egreso-monto"
            type="text"
            inputMode="decimal"
            placeholder="Ej. 2500.00"
            aria-invalid={!!errors.monto}
            className={CLASE_INPUT}
            {...register('monto')}
          />
          {errors.monto && <p role="alert" className={CLASE_ERROR}>{errors.monto.message}</p>}
        </div>

        <div>
          <label htmlFor="egreso-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha del egreso *
          </label>
          <input
            id="egreso-fecha"
            type="date"
            aria-invalid={!!errors.fecha}
            className={CLASE_INPUT}
            {...register('fecha')}
          />
          {errors.fecha && <p role="alert" className={CLASE_ERROR}>{errors.fecha.message}</p>}
        </div>

        <div>
          <label htmlFor="egreso-beneficiario" className="mb-1 block text-sm font-medium text-slate-700">
            Beneficiario o proveedor
          </label>
          <input
            id="egreso-beneficiario"
            type="text"
            placeholder="Ej. Ferretería El Progreso"
            className={CLASE_INPUT}
            {...register('beneficiario')}
          />
          {errors.beneficiario && (
            <p role="alert" className={CLASE_ERROR}>{errors.beneficiario.message}</p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="egreso-descripcion" className="mb-1 block text-sm font-medium text-slate-700">
          Descripción *
        </label>
        <textarea
          id="egreso-descripcion"
          rows={2}
          placeholder="Ej. Compra de 10 sacos de cemento para el tanque"
          aria-invalid={!!errors.descripcion}
          className={CLASE_INPUT}
          {...register('descripcion')}
        />
        {errors.descripcion && (
          <p role="alert" className={CLASE_ERROR}>{errors.descripcion.message}</p>
        )}
      </div>

      <div>
        <label htmlFor="egreso-archivo" className="mb-1 block text-sm font-medium text-slate-700">
          Archivo adjunto del comprobante (opcional)
        </label>
        <input
          id="egreso-archivo"
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.pdf"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-50"
        />
        <p className="mt-1 text-xs text-slate-500">JPG, PNG, WEBP o PDF de hasta 5 MB.</p>
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={crear.isPending || isSubmitting}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {crear.isPending ? 'Registrando…' : 'Registrar egreso'}
        </button>
      </div>
    </form>
  )
}

type Campos = UseFormRegister<DatosEgreso>
type Errores = FieldErrors<DatosEgreso>

function ComprobantesNuevos({
  register,
  errors,
}: {
  register: Campos
  errors: Errores
}) {
  return (
    <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
      <div>
        <label htmlFor="comprobante-tipo" className="mb-1 block text-sm font-medium text-slate-700">
          Tipo de comprobante *
        </label>
        <select id="comprobante-tipo" className={CLASE_INPUT} {...register('id_tipo_comprobante')}>
          <option value="">Seleccione…</option>
          <TiposOpciones />
        </select>
        {errors.id_tipo_comprobante && (
          <p role="alert" className={CLASE_ERROR}>{errors.id_tipo_comprobante.message}</p>
        )}
      </div>
      <div>
        <label htmlFor="comprobante-fecha" className="mb-1 block text-sm font-medium text-slate-700">
          Fecha del comprobante *
        </label>
        <input
          id="comprobante-fecha"
          type="date"
          aria-invalid={!!errors.comprobante_fecha}
          className={CLASE_INPUT}
          {...register('comprobante_fecha')}
        />
        {errors.comprobante_fecha && (
          <p role="alert" className={CLASE_ERROR}>{errors.comprobante_fecha.message}</p>
        )}
      </div>
      <div>
        <label htmlFor="comprobante-numero" className="mb-1 block text-sm font-medium text-slate-700">
          Número
        </label>
        <input
          id="comprobante-numero"
          type="text"
          placeholder="Ej. FC-00123"
          className={CLASE_INPUT}
          {...register('numero_documento')}
        />
      </div>
      <div className="sm:col-span-3">
        <label htmlFor="comprobante-proveedor" className="mb-1 block text-sm font-medium text-slate-700">
          Proveedor o emisor
        </label>
        <input
          id="comprobante-proveedor"
          type="text"
          placeholder="Ej. Ferretería El Progreso"
          className={CLASE_INPUT}
          {...register('proveedor')}
        />
      </div>
    </div>
  )
}

function TiposOpciones() {
  const { data } = useTiposComprobante()
  return (
    <>
      {(data ?? []).map((t) => (
        <option key={t.id_tipo_comprobante} value={t.id_tipo_comprobante}>
          {t.nombre}
        </option>
      ))}
    </>
  )
}

/** Búsqueda del comprobante existente para reutilizarlo (3a/8a). */
function Existente({ register, errors }: { register: Campos; errors: Errores }) {
  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  const filtros = useMemo(() => q, [q])
  const { data } = useComprobantes(filtros)

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div>
        <label htmlFor="comprobante-buscar" className="mb-1 block text-sm font-medium text-slate-700">
          Buscar comprobante por proveedor o número
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <input
            id="comprobante-buscar"
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                setQ(texto.trim())
              }
            }}
            placeholder="Ej. Ferretería, FC-00123"
            className={`${CLASE_INPUT} sm:max-w-sm`}
          />
          <button type="button" onClick={() => setQ(texto.trim())} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
            Buscar
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {(data?.items ?? []).map((c) => (
          <label
            key={c.id_comprobante}
            className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm hover:border-teal-400"
          >
            <input type="radio" value={String(c.id_comprobante)} className="mt-1" {...register('id_comprobante')} />
            <span>
              <span className="font-medium text-slate-900">
                {c.tipo}
                {c.numero_documento ? ` No. ${c.numero_documento}` : ''}
              </span>
              <span className="block text-slate-600">
                {c.proveedor ?? 'Sin proveedor'} · {c.fecha}
                {c.archivo ? ' · con archivo adjunto' : ''}
              </span>
            </span>
          </label>
        ))}
        {data && data.items.length === 0 && (
          <p className="text-sm text-slate-600">
            {q
              ? 'Ningún comprobante coincide con la búsqueda. Registre uno nuevo o limpie el filtro.'
              : 'Aún no hay comprobantes registrados; registre uno nuevo.'}
          </p>
        )}
      </div>
      {errors.id_comprobante && (
        <p role="alert" className={CLASE_ERROR}>{errors.id_comprobante.message}</p>
      )}
    </div>
  )
}
