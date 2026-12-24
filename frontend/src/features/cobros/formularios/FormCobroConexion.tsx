import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import {
  aPayloadPagoConexion,
  esquemaPagoConexion,
  type DatosPagoConexion,
} from '../esquemas'
import { useCobrarConexion, useConceptos } from '../hooks'
import type { CobroResultado } from '../tipos'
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
 * Cobro en efectivo de conexión o reconexión (CU-03 2b): el monto queda
 * limitado al saldo pendiente en el servidor.
 */
export function FormCobroConexion({
  idPegue,
  saldo,
  onExito,
  onCerrar,
}: {
  idPegue: number
  saldo: string
  onExito: (resultado: CobroResultado) => void
  onCerrar: () => void
}) {
  const conceptos = useConceptos()
  const cobrar = useCobrarConexion()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosPagoConexion>({
    resolver: zodResolver(esquemaPagoConexion),
    defaultValues: { id_concepto: '', monto: '', nombre_pagador: '', fecha: HOY },
  })

  const alEnviar = async (datos: DatosPagoConexion) => {
    setErrorServidor(null)
    try {
      const resultado = await cobrar.mutateAsync(aPayloadPagoConexion(datos, idPegue))
      onExito(resultado)
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo registrar el cobro.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div>
        <label htmlFor="cobro-concepto" className="mb-1 block text-sm font-medium text-slate-700">
          Concepto *
        </label>
        <select id="cobro-concepto" aria-invalid={!!errors.id_concepto} className={CLASE_INPUT} {...register('id_concepto')}>
          <option value="">Seleccione…</option>
          {(conceptos.data ?? [])
            .filter((c) => c.nombre !== 'Tarifa mensual')
            .map((c) => (
              <option key={c.id_concepto} value={String(c.id_concepto)}>
                {c.nombre}
              </option>
            ))}
        </select>
        {errors.id_concepto && (
          <p role="alert" className={CLASE_ERROR}>
            {errors.id_concepto.message}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="cobro-monto" className="mb-1 block text-sm font-medium text-slate-700">
            Monto (L) *
          </label>
          <input
            id="cobro-monto"
            type="number"
            step="0.01"
            min="0.01"
            placeholder={`Saldo ${formatoMonto(saldo)}`}
            aria-invalid={!!errors.monto}
            className={CLASE_INPUT}
            {...register('monto')}
          />
          {errors.monto && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.monto.message}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="cobro-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha *
          </label>
          <input
            id="cobro-fecha"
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

      <div>
        <label htmlFor="cobro-pagador" className="mb-1 block text-sm font-medium text-slate-700">
          Quién paga *
        </label>
        <input
          id="cobro-pagador"
          type="text"
          placeholder="Ej. María López"
          aria-invalid={!!errors.nombre_pagador}
          className={CLASE_INPUT}
          {...register('nombre_pagador')}
        />
        {errors.nombre_pagador && (
          <p role="alert" className={CLASE_ERROR}>
            {errors.nombre_pagador.message}
          </p>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Saldo pendiente de conexión: <strong>{formatoMonto(saldo)}</strong>. Con el concepto
        «Conexión (pago en efectivo)» el monto no puede superar el saldo; con «Reconexión» u otro
        concepto de ingreso el monto es libre.
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={cobrar.isPending || isSubmitting}
          className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
        >
          {cobrar.isPending ? 'Registrando…' : 'Cobrar y emitir recibo'}
        </button>
      </div>
    </form>
  )
}
