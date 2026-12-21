import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { aPayloadTarifa, esquemaTarifa, type DatosTarifa } from '../esquemas'
import { useCrearTarifa } from '../hooks'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'

const HOY = new Date().toISOString().slice(0, 10)

/** Nueva tarifa vigente (RF-02): la anterior queda desactivada. */
export function FormTarifa({ onExito }: { onExito: () => void }) {
  const crear = useCrearTarifa()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosTarifa>({
    resolver: zodResolver(esquemaTarifa),
    defaultValues: {
      descripcion: '',
      cargo_base: '100',
      valor_x_persona: '0',
      vigente_desde: HOY,
    },
  })

  const alEnviar = async (datos: DatosTarifa) => {
    setErrorServidor(null)
    try {
      await crear.mutateAsync(aPayloadTarifa(datos))
      onExito()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo crear la tarifa.')
    }
  }

  const campos: { id: string; etiqueta: string; registro: keyof DatosTarifa; tipo?: string }[] = [
    { id: 'tarifa-descripcion', etiqueta: 'Descripción *', registro: 'descripcion' },
    { id: 'tarifa-base', etiqueta: 'Cargo base (L) *', registro: 'cargo_base', tipo: 'number' },
    {
      id: 'tarifa-persona',
      etiqueta: 'Valor por persona (L) *',
      registro: 'valor_x_persona',
      tipo: 'number',
    },
    { id: 'tarifa-vigencia', etiqueta: 'Vigente desde *', registro: 'vigente_desde', tipo: 'date' },
  ]

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />
      <div className="grid gap-3 sm:grid-cols-2">
        {campos.map((c) => (
          <div key={c.id}>
            <label htmlFor={c.id} className="mb-1 block text-sm font-medium text-slate-700">
              {c.etiqueta}
            </label>
            <input
              id={c.id}
              type={c.tipo ?? 'text'}
              step={c.tipo === 'number' ? '0.01' : undefined}
              min={c.tipo === 'number' ? '0' : undefined}
              aria-invalid={!!errors[c.registro]}
              className={CLASE_INPUT}
              {...register(c.registro)}
            />
            {errors[c.registro] && (
              <p role="alert" className={CLASE_ERROR}>
                {errors[c.registro]?.message as string}
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        El cobro por mensualidad es cargo base + valor por persona × personas registradas.
      </p>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onExito} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={crear.isPending || isSubmitting}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {crear.isPending ? 'Guardando…' : 'Crear tarifa'}
        </button>
      </div>
    </form>
  )
}
