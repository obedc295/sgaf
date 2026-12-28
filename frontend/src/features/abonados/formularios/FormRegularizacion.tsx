import { useState, type FormEvent } from 'react'
import { ErrorApi } from '../../../lib/api'
import { useCrearRegularizacion } from '../hooks'
import { AlertaError } from '../componentes/AlertaError'
import { CLASE_BOTON_PRIMARIO, CLASE_ERROR, CLASE_INPUT } from '../componentes/campos'

const MESES = [
  { valor: '01', etiqueta: 'Enero' },
  { valor: '02', etiqueta: 'Febrero' },
  { valor: '03', etiqueta: 'Marzo' },
  { valor: '04', etiqueta: 'Abril' },
  { valor: '05', etiqueta: 'Mayo' },
  { valor: '06', etiqueta: 'Junio' },
  { valor: '07', etiqueta: 'Julio' },
  { valor: '08', etiqueta: 'Agosto' },
  { valor: '09', etiqueta: 'Septiembre' },
  { valor: '10', etiqueta: 'Octubre' },
  { valor: '11', etiqueta: 'Noviembre' },
  { valor: '12', etiqueta: 'Diciembre' },
] as const

function hoyISO(): string {
  const ahora = new Date()
  const anio = ahora.getFullYear()
  const mes = String(ahora.getMonth() + 1).padStart(2, '0')
  const dia = String(ahora.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

function aniosDisponibles(): number[] {
  const actual = new Date().getFullYear()
  const lista: number[] = []
  for (let a = actual; a >= actual - 10; a -= 1) {
    lista.push(a)
  }
  return lista
}

function formatearErrorRegularizacion(err: unknown): string {
  if (err && typeof err === 'object' && 'detail' in err) {
    const detail = (err as { detail: unknown }).detail
    if (Array.isArray(detail)) {
      const mensajes = detail
        .map((item) =>
          item && typeof item === 'object' && 'msg' in item
            ? String((item as { msg: unknown }).msg)
            : null,
        )
        .filter((m): m is string => Boolean(m))
      if (mensajes.length > 0) return mensajes.join(' · ')
    }
    if (typeof detail === 'string' && detail.trim()) return detail
  }

  if (err instanceof ErrorApi) {
    if (err.message.includes('[object Object]') || err.status === 422) {
      return 'Datos inválidos. Verifique los períodos (Mes y Año), el número de recibo físico, la fecha y que el motivo tenga al menos 10 caracteres.'
    }
    return err.message
  }

  return 'No se pudo registrar la regularización.'
}

/**
 * Formulario de regularización histórica sin movimiento de caja: marca meses
 * atrasados como cubiertos usando el recibo físico anterior como respaldo.
 */
export function FormRegularizacion({
  idPegue,
  onExito,
}: {
  idPegue: number
  onExito: () => void
}) {
  const crear = useCrearRegularizacion(idPegue)
  const anios = aniosDisponibles()
  const [mesDesde, setMesDesde] = useState('')
  const [anioDesde, setAnioDesde] = useState('')
  const [mesHasta, setMesHasta] = useState('')
  const [anioHasta, setAnioHasta] = useState('')
  const [referencia, setReferencia] = useState('')
  const [fechaDocumento, setFechaDocumento] = useState(hoyISO())
  const [motivo, setMotivo] = useState('')
  const [errorValidacion, setErrorValidacion] = useState<string | null>(null)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const alEnviar = async (e: FormEvent) => {
    e.preventDefault()
    setErrorValidacion(null)
    setErrorServidor(null)

    if (!mesDesde || !anioDesde || !mesHasta || !anioHasta) {
      setErrorValidacion('Seleccione el mes y el año de «Desde» y «Hasta».')
      return
    }
    const periodoDesde = `${anioDesde}-${mesDesde}`
    const periodoHasta = `${anioHasta}-${mesHasta}`
    if (periodoDesde > periodoHasta) {
      setErrorValidacion('El período «Desde» no puede ser mayor que «Hasta».')
      return
    }
    if (!referencia.trim()) {
      setErrorValidacion('Ingrese el número de recibo físico anterior.')
      return
    }
    if (!fechaDocumento) {
      setErrorValidacion('Seleccione la fecha del recibo físico.')
      return
    }
    if (motivo.trim().length < 10) {
      setErrorValidacion('El motivo debe tener al menos 10 caracteres.')
      return
    }

    try {
      await crear.mutateAsync({
        periodo_desde: periodoDesde,
        periodo_hasta: periodoHasta,
        referencia_documento: referencia.trim(),
        fecha_documento: fechaDocumento,
        motivo: motivo.trim(),
      })
      onExito()
    } catch (err) {
      setErrorServidor(formatearErrorRegularizacion(err))
    }
  }

  return (
    <form onSubmit={(e) => void alEnviar(e)} className="flex flex-col gap-3" noValidate>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Esta regularización no genera ingresos en caja ni aparece en el Control de Ingresos y
        Egresos. Solo cubre los meses indicados con respaldo físico.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 block text-sm font-medium text-slate-700">Desde *</legend>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Mes desde"
              value={mesDesde}
              onChange={(e) => setMesDesde(e.target.value)}
              className={CLASE_INPUT}
              required
            >
              <option value="">Mes</option>
              {MESES.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.etiqueta}
                </option>
              ))}
            </select>
            <select
              aria-label="Año desde"
              value={anioDesde}
              onChange={(e) => setAnioDesde(e.target.value)}
              className={CLASE_INPUT}
              required
            >
              <option value="">Año</option>
              {anios.map((a) => (
                <option key={a} value={String(a)}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 block text-sm font-medium text-slate-700">Hasta *</legend>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Mes hasta"
              value={mesHasta}
              onChange={(e) => setMesHasta(e.target.value)}
              className={CLASE_INPUT}
              required
            >
              <option value="">Mes</option>
              {MESES.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.etiqueta}
                </option>
              ))}
            </select>
            <select
              aria-label="Año hasta"
              value={anioHasta}
              onChange={(e) => setAnioHasta(e.target.value)}
              className={CLASE_INPUT}
              required
            >
              <option value="">Año</option>
              {anios.map((a) => (
                <option key={a} value={String(a)}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="reg-referencia" className="mb-1 block text-sm font-medium text-slate-700">
            No. recibo físico anterior *
          </label>
          <input
            id="reg-referencia"
            type="text"
            maxLength={100}
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            placeholder="Ej. Recibo antiguo #1234"
            className={CLASE_INPUT}
            required
          />
        </div>
        <div>
          <label htmlFor="reg-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha del recibo físico *
          </label>
          <input
            id="reg-fecha"
            type="date"
            value={fechaDocumento}
            onChange={(e) => setFechaDocumento(e.target.value)}
            className={CLASE_INPUT}
            required
          />
        </div>
      </div>

      <div>
        <label htmlFor="reg-motivo" className="mb-1 block text-sm font-medium text-slate-700">
          Motivo / observación *
        </label>
        <textarea
          id="reg-motivo"
          rows={3}
          maxLength={1000}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Explique brevemente el respaldo presentado (mínimo 10 caracteres)."
          className={CLASE_INPUT}
          required
        />
        {motivo.trim().length > 0 && motivo.trim().length < 10 && (
          <p className={CLASE_ERROR}>Mínimo 10 caracteres.</p>
        )}
      </div>

      <AlertaError mensaje={errorValidacion ?? errorServidor} />

      <button type="submit" disabled={crear.isPending} className={CLASE_BOTON_PRIMARIO}>
        {crear.isPending ? 'Guardando…' : 'Guardar regularización'}
      </button>
    </form>
  )
}
