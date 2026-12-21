import { useState } from 'react'
import { ErrorApi } from '../../../lib/api'
import { descargarRecibo } from '../api'
import { useReintentarArchivo } from '../hooks'
import type { CobroResultado } from '../tipos'
import { formatoMonto, formatoPeriodo } from '../utilidades'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_MONTO,
} from '../../abonados/componentes/campos'

/**
 * Confirmación de un cobro emitido: recibo numerado, monto, meses cubiertos
 * y acceso inmediato al PDF (o reintento si el archivo quedó pendiente).
 */
export function ResultadoCobro({
  resultado,
  onNuevoCobro,
}: {
  resultado: CobroResultado
  onNuevoCobro?: () => void
}) {
  const reintentar = useReintentarArchivo()
  const [error, setError] = useState<string | null>(null)
  const [descargando, setDescargando] = useState(false)
  const [pdfDisponible, setPdfDisponible] = useState(resultado.archivo_disponible)

  const alDescargar = async () => {
    setError(null)
    setDescargando(true)
    try {
      await descargarRecibo(resultado.recibo.id_recibo)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo descargar el PDF.')
    } finally {
      setDescargando(false)
    }
  }

  const alReintentar = async () => {
    setError(null)
    try {
      const r = await reintentar.mutateAsync(resultado.recibo.id_recibo)
      setPdfDisponible(r.archivo_disponible)
      if (!r.archivo_disponible) setError('El PDF sigue pendiente. Intente de nuevo en un momento.')
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo regenerar el PDF.')
    }
  }

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-emerald-900">
          Cobro registrado · Recibo No. {String(resultado.recibo.numero).padStart(6, '0')}
        </h2>
        <span className={`text-lg font-semibold text-emerald-900 ${CLASE_MONTO}`}>
          {formatoMonto(resultado.recibo.monto)}
        </span>
      </div>

      <dl className="grid gap-2 text-sm text-emerald-900 sm:grid-cols-2">
        <div>
          <dt className="text-emerald-700">Pagador</dt>
          <dd className="font-medium">{resultado.recibo.nombre_pagador}</dd>
        </div>
        <div>
          <dt className="text-emerald-700">Fecha</dt>
          <dd className="font-medium">{resultado.recibo.fecha_emision}</dd>
        </div>
      </dl>

      {resultado.recibo.mensualidades.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-xs">
          {resultado.recibo.mensualidades.map((m) => (
            <li
              key={`${m.anio}-${m.mes}`}
              className="rounded-lg border border-emerald-200 bg-white px-2 py-1 text-emerald-800"
            >
              {formatoPeriodo(m.anio, m.mes)} · {formatoMonto(m.monto)}
            </li>
          ))}
        </ul>
      )}

      <AlertaError mensaje={error} />

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {pdfDisponible ? (
          <button
            type="button"
            onClick={() => void alDescargar()}
            disabled={descargando}
            className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
          >
            {descargando ? 'Preparando…' : 'Descargar recibo (PDF)'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void alReintentar()}
            disabled={reintentar.isPending}
            className={`${CLASE_BOTON_PRIMARIO} w-full sm:w-auto`}
          >
            {reintentar.isPending ? 'Generando…' : 'Generar PDF del recibo'}
          </button>
        )}
        {onNuevoCobro && (
          <button
            type="button"
            onClick={onNuevoCobro}
            className={`${CLASE_BOTON_SECUNDARIO} w-full sm:w-auto`}
          >
            Nuevo cobro
          </button>
        )}
      </div>

      {!pdfDisponible && (
        <p className="text-xs text-emerald-800">
          El cobro quedó registrado; el archivo digital está pendiente y puede regenerarse sin
          afectar el registro.
        </p>
      )}
    </section>
  )
}
