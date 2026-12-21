import { useState } from 'react'
import { useForm, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import {
  esquemaCorte,
  esquemaReconexion,
  esquemaTitular,
  type DatosCorte,
  type DatosReconexion,
  type DatosTitular,
} from '../esquemas'
import { useCambiarTitular, useRegistrarCorte, useRegistrarReconexion } from '../hooks'
import type { Persona } from '../tipos'
import { BuscadorPersonas } from '../componentes/BuscadorPersonas'
import { AlertaError } from '../componentes/AlertaError'
import { CLASE_BOTON_PRIMARIO, CLASE_BOTON_SECUNDARIO, CLASE_ERROR, CLASE_INPUT } from '../componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)

function CampoFechaMotivo({
  prefijo,
  etiquetaMotivo,
  register,
  errores,
}: {
  prefijo: string
  etiquetaMotivo: string
  register: UseFormRegister<any>
  errores: { fecha?: string; motivo?: string }
}) {
  return (
    <>
      <div>
        <label htmlFor={`${prefijo}-fecha`} className="mb-1 block text-sm font-medium text-slate-700">
          Fecha *
        </label>
        <input
          id={`${prefijo}-fecha`}
          type="date"
          aria-invalid={!!errores.fecha}
          className={CLASE_INPUT}
          {...register('fecha')}
        />
        {errores.fecha && (
          <p role="alert" className={CLASE_ERROR}>
            {errores.fecha}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${prefijo}-motivo`} className="mb-1 block text-sm font-medium text-slate-700">
          {etiquetaMotivo} *
        </label>
        <input
          id={`${prefijo}-motivo`}
          type="text"
          aria-invalid={!!errores.motivo}
          className={CLASE_INPUT}
          {...register('motivo')}
        />
        {errores.motivo && (
          <p role="alert" className={CLASE_ERROR}>
            {errores.motivo}
          </p>
        )}
      </div>
    </>
  )
}

function BarraBotones({
  onExito,
  texto,
  ocupado,
}: {
  onExito: () => void
  texto: string
  ocupado: boolean
}) {
  return (
    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
      <button type="button" onClick={onExito} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
        Cancelar
      </button>
      <button type="submit" disabled={ocupado} className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}>
        {ocupado ? 'Guardando…' : texto}
      </button>
    </div>
  )
}

/** Cambio de titular con fecha y motivo (CU-02 2b). */
export function FormTitular({
  idPegue,
  titularActual,
  onExito,
}: {
  idPegue: number
  titularActual: Persona | null
  onExito: () => void
}) {
  const cambiar = useCambiarTitular(idPegue)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [persona, setPersona] = useState<Persona | null>(null)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<DatosTitular>({
    resolver: zodResolver(esquemaTitular),
    defaultValues: { id_persona: 0, fecha: HOY, motivo: '' },
  })

  const alEnviar = async (datos: DatosTitular) => {
    setErrorServidor(null)
    try {
      await cambiar.mutateAsync({
        id_persona: datos.id_persona,
        fecha: datos.fecha,
        motivo: datos.motivo,
      })
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo cambiar el titular.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <BuscadorPersonas
        valor={persona}
        excluirId={titularActual?.id_persona}
        etiqueta="Nueva persona titular"
        error={errors.id_persona?.message as string | undefined}
        idCampo="titular"
        onSeleccionar={(p) => {
          setPersona(p)
          setValue('id_persona', p?.id_persona ?? 0, { shouldValidate: isSubmitted })
        }}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="titular-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha de inicio *
          </label>
          <input
            id="titular-fecha"
            type="date"
            aria-invalid={!!errors.fecha}
            className={CLASE_INPUT}
            {...register('fecha')}
          />
          {errors.fecha && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.fecha.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="titular-motivo" className="mb-1 block text-sm font-medium text-slate-700">
            Motivo del cambio *
          </label>
          <input
            id="titular-motivo"
            type="text"
            placeholder="Ej. Venta de la casa"
            aria-invalid={!!errors.motivo}
            className={CLASE_INPUT}
            {...register('motivo')}
          />
          {errors.motivo && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.motivo.message}
            </p>
          )}
        </div>
      </div>

      <BarraBotones
        onExito={onExito}
        texto="Cambiar titular"
        ocupado={isSubmitting || cambiar.isPending}
      />
    </form>
  )
}

/** Corte de una conexión (CU-02 2c): evento con fecha y motivo. */
export function FormCorte({ idPegue, onExito }: { idPegue: number; onExito: () => void }) {
  const registrar = useRegistrarCorte(idPegue)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosCorte>({
    resolver: zodResolver(esquemaCorte),
    defaultValues: { fecha: HOY, motivo: '' },
  })

  const alEnviar = async (datos: DatosCorte) => {
    setErrorServidor(null)
    try {
      await registrar.mutateAsync(datos)
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar el corte.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoFechaMotivo
          prefijo="corte"
          etiquetaMotivo="Motivo del corte"
          register={register}
          errores={{
            fecha: errors.fecha?.message as string | undefined,
            motivo: errors.motivo?.message as string | undefined,
          }}
        />
      </div>
      <BarraBotones
        onExito={onExito}
        texto="Registrar corte"
        ocupado={isSubmitting || registrar.isPending}
      />
    </form>
  )
}

/** Reconexión (CU-02 2c): solo fecha; el motivo ya está en el corte. */
export function FormReconexion({
  idPegue,
  onExito,
}: {
  idPegue: number
  onExito: () => void
}) {
  const registrar = useRegistrarReconexion(idPegue)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosReconexion>({
    resolver: zodResolver(esquemaReconexion),
    defaultValues: { fecha: HOY },
  })

  const alEnviar = async (datos: DatosReconexion) => {
    setErrorServidor(null)
    try {
      await registrar.mutateAsync(datos)
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar la reconexión.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />
      <div>
        <label htmlFor="reconexion-fecha" className="mb-1 block text-sm font-medium text-slate-700">
          Fecha de reconexión *
        </label>
        <input
          id="reconexion-fecha"
          type="date"
          aria-invalid={!!errors.fecha}
          className={CLASE_INPUT}
          {...register('fecha')}
        />
        {errors.fecha && (
          <p role="alert" className={CLASE_ERROR}>
            {errors.fecha.message}
          </p>
        )}
      </div>
      <BarraBotones
        onExito={onExito}
        texto="Registrar reconexión"
        ocupado={isSubmitting || registrar.isPending}
      />
    </form>
  )
}
