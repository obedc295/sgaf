import { useState } from 'react'
import { useForm, useWatch, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import {
  aPayloadConexionEdicion,
  aPayloadConexionNueva,
  esquemaConexionEdicion,
  esquemaConexionNueva,
  type DatosConexionEdicion,
  type DatosConexionNueva,
} from '../esquemas'
import { useCrearConexion, useModificarConexion } from '../hooks'
import type { Conexion } from '../tipos'
import { SelectorLugar, type ValorLugar } from '../componentes/SelectorLugar'
import { AlertaError } from '../componentes/AlertaError'
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_ERROR, CLASE_INPUT } from '../componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)

function campoNumerico(
  id: string,
  etiqueta: string,
  placeholder: string,
  register: UseFormRegister<any>,
  error?: string,
) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {etiqueta}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        placeholder={placeholder}
        aria-invalid={!!error}
        className={CLASE_INPUT}
        {...register(id)}
      />
      {error && (
        <p role="alert" className={CLASE_ERROR}>
          {error}
        </p>
      )}
    </div>
  )
}

/** Conexión adicional para una persona ya registrada (CU-02 4a). */
export function FormConexionNueva({
  idPersona,
  onExito,
}: {
  idPersona: number
  onExito: () => void
}) {
  const crear = useCrearConexion()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<DatosConexionNueva>({
    resolver: zodResolver(esquemaConexionNueva),
    defaultValues: {
      num_personas: '',
      costo_conexion: '0',
      fecha_instalacion: HOY,
      modoLugar: 'existente',
      id_lugar: '',
      ubicacion_lugar: '',
      padre_lugar: '',
    },
  })

  const valores = useWatch({ control })
  const valorLugar: ValorLugar = {
    modoLugar: valores.modoLugar ?? 'existente',
    id_lugar: valores.id_lugar ?? '',
    ubicacion_lugar: valores.ubicacion_lugar ?? '',
    padre_lugar: valores.padre_lugar ?? '',
  }

  const alEnviar = async (datos: DatosConexionNueva) => {
    setErrorServidor(null)
    try {
      await crear.mutateAsync(aPayloadConexionNueva(datos, idPersona))
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo crear la conexión.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <SelectorLugar
        valor={valorLugar}
        cambiar={(v) => {
          setValue('modoLugar', v.modoLugar, { shouldValidate: isSubmitted })
          setValue('id_lugar', v.id_lugar, { shouldValidate: isSubmitted })
          setValue('ubicacion_lugar', v.ubicacion_lugar, { shouldValidate: isSubmitted })
          setValue('padre_lugar', v.padre_lugar, { shouldValidate: isSubmitted })
        }}
        error={
          (errors.id_lugar?.message as string | undefined) ??
          (errors.ubicacion_lugar?.message as string | undefined)
        }
        idCampo="conexion-lugar"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {campoNumerico(
          'num_personas',
          'Personas (opcional)',
          'Vacío = sin registrar',
          register,
          errors.num_personas?.message as string | undefined,
        )}
        {campoNumerico(
          'costo_conexion',
          'Costo de conexión (L)',
          '0',
          register,
          errors.costo_conexion?.message as string | undefined,
        )}
        <div>
          <label
            htmlFor="fecha_instalacion"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Fecha de instalación
          </label>
          <input
            id="fecha_instalacion"
            type="date"
            className={CLASE_INPUT}
            {...register('fecha_instalacion')}
          />
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onExito} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={isSubmitting || crear.isPending}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {isSubmitting || crear.isPending ? 'Creando…' : 'Crear conexión'}
        </button>
      </div>
    </form>
  )
}

/** Edición de una conexión existente (CU-02 2a). */
export function FormConexionEdicion({
  conexion,
  onExito,
}: {
  conexion: Conexion
  onExito: () => void
}) {
  const modificar = useModificarConexion(conexion.id_pegue)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<DatosConexionEdicion>({
    resolver: zodResolver(esquemaConexionEdicion),
    defaultValues: {
      num_personas: conexion.num_personas === null ? '' : String(conexion.num_personas),
      costo_conexion: conexion.costo_conexion,
      estado: conexion.estado,
      confirmar: false,
      modoLugar: 'existente',
      id_lugar: '',
      ubicacion_lugar: '',
      padre_lugar: '',
    },
  })

  const valores = useWatch({ control })
  const valorLugar: ValorLugar = {
    modoLugar: valores.modoLugar ?? 'existente',
    id_lugar: valores.id_lugar ?? '',
    ubicacion_lugar: valores.ubicacion_lugar ?? '',
    padre_lugar: valores.padre_lugar ?? '',
  }
  const estado = valores.estado ?? conexion.estado
  const desactivando = estado === 'INACTIVO' && conexion.estado === 'ACTIVO'

  const alEnviar = async (datos: DatosConexionEdicion) => {
    setErrorServidor(null)
    try {
      await modificar.mutateAsync(aPayloadConexionEdicion(datos))
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo guardar la conexión.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <SelectorLugar
        valor={valorLugar}
        existenteObligatorio={false}
        etiqueta="Lugar de la conexión (vacío = no cambiar)"
        cambiar={(v) => {
          setValue('modoLugar', v.modoLugar, { shouldValidate: isSubmitted })
          setValue('id_lugar', v.id_lugar, { shouldValidate: isSubmitted })
          setValue('ubicacion_lugar', v.ubicacion_lugar, { shouldValidate: isSubmitted })
          setValue('padre_lugar', v.padre_lugar, { shouldValidate: isSubmitted })
        }}
        error={errors.ubicacion_lugar?.message as string | undefined}
        idCampo="edicion-lugar"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {campoNumerico(
          'num_personas',
          'Personas (vacío = sin registrar)',
          'Sin registrar',
          register,
          errors.num_personas?.message as string | undefined,
        )}
        {campoNumerico(
          'costo_conexion',
          'Costo de conexión (L)',
          'Vacío = no cambiar',
          register,
          errors.costo_conexion?.message as string | undefined,
        )}
        <div>
          <label htmlFor="estado" className="mb-1 block text-sm font-medium text-slate-700">
            Estado
          </label>
          <select id="estado" className={CLASE_INPUT} {...register('estado')}>
            <option value="ACTIVO">Activa</option>
            <option value="INACTIVO">Inactiva</option>
          </select>
        </div>
      </div>

      {desactivando && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <input type="checkbox" className="mt-0.5" {...register('confirmar')} />
          <span>
            La desactivación está permitida porque el sistema verifica deudas y cortes; marque
            para confirmar que la conexión queda inactiva.
          </span>
        </label>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onExito} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={isSubmitting || modificar.isPending}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {isSubmitting || modificar.isPending ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}
