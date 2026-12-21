import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { esquemaPersona, type DatosPersona } from '../esquemas'
import { useModificarAbonado } from '../hooks'
import type { Persona } from '../tipos'
import { AlertaError } from '../componentes/AlertaError'
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_ERROR, CLASE_INPUT } from '../componentes/campos'

/** Edición de los datos personales del abonado (CU-02 2a, paso personal). */
export function FormPersona({ persona, onExito }: { persona: Persona; onExito: () => void }) {
  const modificar = useModificarAbonado(persona.id_persona)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosPersona>({
    resolver: zodResolver(esquemaPersona),
    defaultValues: {
      nombre_completo: persona.nombre_completo,
      identidad: persona.identidad ?? '',
      telefono: persona.telefono ?? '',
    },
  })

  const alEnviar = async (datos: DatosPersona) => {
    setErrorServidor(null)
    try {
      await modificar.mutateAsync({
        nombre_completo: datos.nombre_completo,
        identidad: datos.identidad || null,
        telefono: datos.telefono || null,
      })
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo guardar los datos.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div>
        <label htmlFor="f-nombre_completo" className="mb-1 block text-sm font-medium text-slate-700">
          Nombre completo *
        </label>
        <input
          id="f-nombre_completo"
          type="text"
          aria-invalid={!!errors.nombre_completo}
          className={CLASE_INPUT}
          {...register('nombre_completo')}
        />
        {errors.nombre_completo && (
          <p role="alert" className={CLASE_ERROR}>
            {errors.nombre_completo.message}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="f-identidad" className="mb-1 block text-sm font-medium text-slate-700">
            Identidad (opcional)
          </label>
          <input
            id="f-identidad"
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
          <label htmlFor="f-telefono" className="mb-1 block text-sm font-medium text-slate-700">
            Teléfono (opcional)
          </label>
          <input
            id="f-telefono"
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
