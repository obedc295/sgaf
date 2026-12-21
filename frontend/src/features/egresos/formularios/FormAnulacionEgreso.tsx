import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import {
  esquemaAnulacionEgreso,
  type DatosAnulacionEgreso,
} from '../esquemas'
import { useAnularEgreso } from '../hooks'
import type { AnulacionEgresoSalida, Egreso } from '../tipos'
import { formatoMonto } from '../../cobros/utilidades'

/**
 * Anulación de un egreso registrado por error (CU-05 2a, RF-14): el
 * movimiento no se borra, se marca con usuario, fecha y motivo, y el saldo
 * del período se recalcula con él en anulados.
 */
export function FormAnulacionEgreso({
  egreso,
  onExito,
  onCerrar,
}: {
  egreso: Egreso
  onExito: (resultado: AnulacionEgresoSalida) => void
  onCerrar: () => void
}) {
  const anular = useAnularEgreso()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<DatosAnulacionEgreso>({
    resolver: zodResolver(esquemaAnulacionEgreso),
    defaultValues: { motivo: '' },
  })

  const alEnviar = async (datos: DatosAnulacionEgreso) => {
    setErrorServidor(null)
    try {
      const resultado = await anular.mutateAsync({
        idEgreso: egreso.id_egreso,
        motivo: datos.motivo,
      })
      onExito(resultado)
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo anular el egreso.')
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
        <p className="font-medium text-slate-900">
          {egreso.concepto} · {formatoMonto(egreso.monto)}
        </p>
        <p className="text-slate-600">
          {egreso.descripcion} · {egreso.fecha}
          {egreso.beneficiario ? ` · a ${egreso.beneficiario}` : ''}
        </p>
        <p className="text-slate-600">
          Comprobante {egreso.comprobante.tipo}
          {egreso.comprobante.numero_documento ? ` No. ${egreso.comprobante.numero_documento}` : ''}
        </p>
      </div>

      <div>
        <label htmlFor="anulacion-egreso-motivo" className="mb-1 block text-sm font-medium text-slate-700">
          Motivo de la anulación *
        </label>
        <textarea
          id="anulacion-egreso-motivo"
          rows={3}
          placeholder="Ej. Registro equivocado, el gasto se pagó en otro período"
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

      <p className="text-xs text-slate-500">
        El egreso se conserva anulado (no se borra) con su usuario, fecha y motivo; el saldo del
        período se recalcula con él en la columna de anulados. No se puede anular en un mes cerrado.
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}>
          Cancelar
        </button>
        <button
          type="submit"
          disabled={anular.isPending || isSubmitting}
          className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:opacity-60 sm:w-auto"
        >
          {anular.isPending ? 'Anulando…' : 'Confirmar anulación'}
        </button>
      </div>
    </form>
  )
}
