import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ErrorApi } from '../../../lib/api'
import {
  aPayloadGeneracion,
  esquemaGeneracion,
  type DatosGeneracion,
} from '../esquemas'
import { useGenerarMensualidades, usePreviewGenerar } from '../hooks'
import type { GeneracionPreview, GeneracionResultado } from '../tipos'
import { formatoMonto } from '../utilidades'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_ERROR,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'


const HOY = new Date()
const ANIO = String(HOY.getFullYear())
const MES = String(HOY.getMonth() + 1)
const DIA = String(HOY.getDate())

const ANIO_ACTUAL = HOY.getFullYear()
const MES_ACTUAL = HOY.getMonth() + 1
const DIA_ACTUAL = HOY.getDate()

/** Generación del período (CU-03 2a): primero calcula, luego confirma. */
export function FormGenerar({ onExito }: { onExito?: () => void }) {
  const preview = usePreviewGenerar()
  const generar = useGenerarMensualidades()
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [resultado, setResultado] = useState<GeneracionResultado | null>(null)

  const {
    register,
    handleSubmit,
    getValues,
    control,
    formState: { errors, isSubmitting },
  } = useForm<DatosGeneracion>({
    resolver: zodResolver(esquemaGeneracion),
    defaultValues: { anio: ANIO, mes: MES, dia: DIA },
  })

  // Mes máximo permitido: si el año elegido es el actual, hasta el mes actual.
  const valores = useWatch({ control })
  const anioElegido = Number(valores.anio) || ANIO_ACTUAL
  const mesElegido = Number(valores.mes) || MES_ACTUAL
  const maxMes = anioElegido >= ANIO_ACTUAL ? MES_ACTUAL : 12

  const diasEnMes = new Date(anioElegido, mesElegido, 0).getDate()
  const esMesActual = anioElegido === ANIO_ACTUAL && mesElegido === MES_ACTUAL
  const maxDia = esMesActual ? Math.min(diasEnMes, DIA_ACTUAL) : diasEnMes



  const alCalcular = async () => {
    setErrorServidor(null)
    setResultado(null)
    try {
      await preview.mutateAsync(aPayloadGeneracion(getValues()))
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudo calcular el período.')
    }
  }

  const alGenerar = async (datos: DatosGeneracion) => {
    setErrorServidor(null)
    try {
      const r = await generar.mutateAsync(aPayloadGeneracion(datos))
      setResultado(r)
      onExito?.()
    } catch (e) {
      setErrorServidor(e instanceof ErrorApi ? e.message : 'No se pudieron generar las mensualidades.')
    }
  }

  const datos: GeneracionPreview | undefined = preview.data

  return (
    <form onSubmit={handleSubmit(alGenerar)} noValidate className="flex flex-col gap-4">
      <AlertaError mensaje={errorServidor} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="gen-anio" className="mb-1 block text-sm font-medium text-slate-700">
            Año *
          </label>
          <input
            id="gen-anio"
            type="number"
            inputMode="numeric"
            min={1900}
            max={ANIO_ACTUAL}
            aria-invalid={!!errors.anio}
            className={CLASE_INPUT}
            {...register('anio')}
          />
          {errors.anio && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.anio.message}
            </p>
          )}
        </div>


        <div>
          <label htmlFor="gen-mes" className="mb-1 block text-sm font-medium text-slate-700">
            Mes *
          </label>
          <input
            id="gen-mes"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxMes}
            aria-invalid={!!errors.mes}
            className={CLASE_INPUT}
            {...register('mes')}
          />
          {errors.mes && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.mes.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="gen-dia" className="mb-1 block text-sm font-medium text-slate-700">
            Día *
          </label>
          <input
            id="gen-dia"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxDia}
            aria-invalid={!!errors.dia}
            className={CLASE_INPUT}
            {...register('dia')}
          />
          {errors.dia && (
            <p role="alert" className={CLASE_ERROR}>
              {errors.dia.message}
            </p>
          )}
        </div>
      </div>










      <div className="grid grid-cols-2 gap-2 sm:flex">
        <button
          type="button"
          onClick={() => void alCalcular()}
          disabled={preview.isPending || isSubmitting}
          className={CLASE_BOTON_SECUNDARIO}
        >
          {preview.isPending ? 'Calculando…' : 'Calcular'}
        </button>
        <button
          type="submit"
          disabled={generar.isPending || isSubmitting}
          className={CLASE_BOTON_PRIMARIO}
        >
          {generar.isPending ? 'Generando…' : 'Generar período'}
        </button>
      </div>

      {
        datos && (
          <output aria-live="polite" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            Se crearían <strong>{datos.a_crear}</strong> mensualidades por{' '}
            <strong>{formatoMonto(datos.total)}</strong>
            {datos.ya_existentes > 0 && <> · {datos.ya_existentes} ya existen en el período</>}
            {datos.anteriores_al_alta > 0 && (
              <> · {datos.anteriores_al_alta} omitidas: su período es anterior a la fecha de la conexión</>
            )}
            {datos.sin_personas > 0 && (
              <> · {datos.sin_personas} conexiones sin número de personas (solo se omiten si la tarifa cobra por persona)</>
            )}
          </output>
        )
      }

      {
        resultado && (
          <output
            aria-live="polite"
            className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            {resultado.creadas === 0
              ? resultado.anteriores_al_alta > 0
                ? 'No se crearon mensualidades: todos los períodos de las conexiones son anteriores a su fecha de instalación.'
                : 'No había mensualidades nuevas que crear en este período.'
              : `Se crearon ${resultado.creadas} mensualidades por ${formatoMonto(resultado.total)}.${resultado.anteriores_al_alta > 0 ? ` Se omitieron ${resultado.anteriores_al_alta} conexiones cuyo período es anterior a su fecha de instalación.` : ''}`}
          </output>
        )
      }
    </form >
  )
}
