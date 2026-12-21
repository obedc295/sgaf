import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { aPayloadTarea, esquemaTarea, type DatosTarea } from '../esquemas'
import { useRegistrarTarea } from '../hooks'
import { formatoMonto } from '../utilidades'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)

/**
 * Pago en especie del costo de conexión (CU-03 2c): reduce el saldo y no
 * genera recibo ni ingreso en efectivo.
 */
export function FormTarea({
  idPegue,
  saldo,
  onExito,
  onCerrar,
}: {
  idPegue: number
  saldo: string
  onExito: () => void
  onCerrar: () => void
}) {
  const registrar = useRegistrarTarea(idPegue)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosTarea>({
    resolver: zodResolver(esquemaTarea),
    defaultValues: { descripcion: '', valor_equivalente: '', fecha: HOY },
  })

  const alEnviar = async (datos: DatosTarea) => {
    setErrorServidor(null)
    try {
      await registrar.mutateAsync(aPayloadTarea(datos))
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar la tarea.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div>
        <label htmlFor="tarea-descripcion" className="mb-1 block text-sm font-medium text-slate-700">
          Tarea o aporte *
        </label>
        <input
          id="tarea-descripcion"
          type="text"
          placeholder="Ej. Materiales para la instalación"
          aria-invalid={!!errors.descripcion}
          className={CLASE_INPUT}
          {...register('descripcion')}
        />
        {errors.descripcion && (
          <p role="alert" className={CLASE_ERROR}>
            {errors.descripcion.message}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="tarea-valor" className="mb-1 block text-sm font-medium text-slate-700">
            Valor equivalente (L) *
          </label>
          <input
            id="tarea-valor"
            type="number"
            step="0.01"
            min="0.01"
            placeholder={`Máximo ${formatoMonto(saldo)}`}
            aria-invalid={!!errors.valor_equivalente}
            className={CLASE_INPUT}
            {...register('valor_equivalente')}
          />
          {errors.valor_equivalente && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.valor_equivalente.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="tarea-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha *
          </label>
          <input
            id="tarea-fecha"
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
      </div>

      <p className="text-xs text-slate-500">
        Este registro no genera recibo ni ingreso en efectivo: solo reduce el saldo de conexión
        (pendiente actual: {formatoMonto(saldo)}).
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={registrar.isPending || isSubmitting}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {registrar.isPending ? 'Registrando…' : 'Registrar tarea'}
        </button>
      </div>
    </form>
  )
}
