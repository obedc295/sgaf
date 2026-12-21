import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { aPayloadAlta, esquemaAltaAbonado, type DatosAltaAbonado } from '../esquemas'
import { useCrearAbonado } from '../hooks'
import { SelectorLugar, type ValorLugar } from '../componentes/SelectorLugar'
import { AlertaError } from '../componentes/AlertaError'
import { CLASE_BOTON_PRIMARIO, CLASE_ERROR, CLASE_INPUT } from '../componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)

/**
 * Alta en un paso (CU-02 4): persona + conexión + titular vigente en una
 * sola operación del servidor. Opciones de duplicado: si el servidor responde
 * 409, se ofrece «Forzar como duplicado» con la misma operación.
 */
export function FormAltaAbonado({ onExito }: { onExito: () => void }) {
  const crear = useCrearAbonado()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [duplicadoDetectado, setDuplicadoDetectado] = useState(false)

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<DatosAltaAbonado>({
    resolver: zodResolver(esquemaAltaAbonado),
    defaultValues: {
      nombre_completo: '',
      identidad: '',
      telefono: '',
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

  const alEnviar = async (datos: DatosAltaAbonado, forzarDuplicado: boolean) => {
    setErrorServidor(null)
    const cuerpo = aPayloadAlta(datos)
    if (forzarDuplicado) cuerpo['forzar_duplicado'] = true
    try {
      await crear.mutateAsync(cuerpo)
      onExito()
    } catch (e) {
      const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo guardar el abonado.'
      setErrorServidor(mensaje)
      if (mensaje.toLowerCase().includes('duplicad')) setDuplicadoDetectado(true)
    }
  }

  const textoError = (campo: keyof DatosAltaAbonado) =>
    errors[campo]?.message as string | undefined

  return (
    <form onSubmit={handleSubmit((d) => alEnviar(d, false))} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />
      {duplicadoDetectado && (
        <button
          type="button"
          onClick={() => {
            setDuplicadoDetectado(false)
            void handleSubmit((d) => alEnviar(d, true))()
          }}
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
        >
          Continuar igualmente (registrar como duplicado)
        </button>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-slate-800">Persona</legend>

        <div>
          <label htmlFor="nombre_completo" className="mb-1 block text-sm font-medium text-slate-700">
            Nombre completo *
          </label>
          <input
            id="nombre_completo"
            type="text"
            aria-invalid={!!errors.nombre_completo}
            aria-describedby={errors.nombre_completo ? 'error-nombre_completo' : undefined}
            className={CLASE_INPUT}
            {...register('nombre_completo')}
          />
          {errors.nombre_completo && (
            <p id="error-nombre_completo" role="alert" className={CLASE_ERROR}>
              {errors.nombre_completo.message}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="identidad" className="mb-1 block text-sm font-medium text-slate-700">
              Identidad (opcional)
            </label>
            <input
              id="identidad"
              type="text"
              aria-invalid={!!errors.identidad}
              className={CLASE_INPUT}
              {...register('identidad')}
            />
            {errors.identidad && (
              <p role="alert" className={CLASE_ERROR}>
                {errors.identidad.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="telefono" className="mb-1 block text-sm font-medium text-slate-700">
              Teléfono (opcional)
            </label>
            <input
              id="telefono"
              type="text"
              aria-invalid={!!errors.telefono}
              className={CLASE_INPUT}
              {...register('telefono')}
            />
            {errors.telefono && (
              <p role="alert" className={CLASE_ERROR}>
                {errors.telefono.message}
              </p>
            )}
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-slate-800">Conexión y titular</legend>

        <SelectorLugar
          valor={valorLugar}
          cambiar={(v) => {
            setValue('modoLugar', v.modoLugar, { shouldValidate: isSubmitted })
            setValue('id_lugar', v.id_lugar, { shouldValidate: isSubmitted })
            setValue('ubicacion_lugar', v.ubicacion_lugar, { shouldValidate: isSubmitted })
            setValue('padre_lugar', v.padre_lugar, { shouldValidate: isSubmitted })
          }}
          error={textoError('id_lugar') ?? textoError('ubicacion_lugar')}
          idCampo="alta-lugar"
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="num_personas" className="mb-1 block text-sm font-medium text-slate-700">
              Personas (opcional)
            </label>
            <input
              id="num_personas"
              type="text"
              inputMode="numeric"
              placeholder="Vacío = sin registrar"
              aria-invalid={!!errors.num_personas}
              className={CLASE_INPUT}
              {...register('num_personas')}
            />
            {errors.num_personas && (
              <p role="alert" className={CLASE_ERROR}>
                {errors.num_personas.message}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="costo_conexion" className="mb-1 block text-sm font-medium text-slate-700">
              Costo de conexión (L)
            </label>
            <input
              id="costo_conexion"
              type="text"
              inputMode="decimal"
              aria-invalid={!!errors.costo_conexion}
              className={CLASE_INPUT}
              {...register('costo_conexion')}
            />
            {errors.costo_conexion && (
              <p role="alert" className={CLASE_ERROR}>
                {errors.costo_conexion.message}
              </p>
            )}
          </div>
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
              aria-invalid={!!errors.fecha_instalacion}
              className={CLASE_INPUT}
              {...register('fecha_instalacion')}
            />
          </div>
        </div>
      </fieldset>

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="submit"
          disabled={isSubmitting || crear.isPending}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {isSubmitting || crear.isPending ? 'Guardando…' : 'Registrar abonado'}
        </button>
      </div>
    </form>
  )
}
