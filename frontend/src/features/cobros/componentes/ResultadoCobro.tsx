import { useState } from 'react'
import { ErrorApi } from '../../../lib/api'
import { modificarAbonado } from '../../abonados/api'
import { descargarRecibo } from '../api'
import { useReintentarArchivo } from '../hooks'
import type { CobroResultado } from '../tipos'
import {
  abrirWhatsAppRecibo,
  compartirODescargarPdfRecibo,
  construirMensajeWhatsAppRecibo,
  formatoFechaDMY,
  formatoMonto,
  formatoPeriodo,
  normalizarTelefonoHN,
} from '../utilidades'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import { CLASE_INPUT, CLASE_MONTO } from '../../abonados/componentes/campos'

/**
 * Confirmación de un cobro emitido: recibo numerado, monto, meses cubiertos,
 * descarga/compartir PDF y envío gratuito por WhatsApp (sin costo de API).
 */
export function ResultadoCobro({
  resultado,
  titular,
  nombreJunta,
  onTelefonoGuardado,
  onNuevoCobro,
}: {
  resultado: CobroResultado
  titular?: { id_persona: number; nombre_completo: string; telefono: string | null } | null
  nombreJunta?: string
  onTelefonoGuardado?: (telefono: string) => void
  onNuevoCobro?: () => void
}) {
  const reintentar = useReintentarArchivo()
  const [error, setError] = useState<string | null>(null)
  const [descargando, setDescargando] = useState(false)
  const [compartiendo, setCompartiendo] = useState(false)
  const [pdfDisponible, setPdfDisponible] = useState(resultado.archivo_disponible)

  const [telefonoLocal, setTelefonoLocal] = useState<string>(
    titular?.telefono ?? resultado.recibo.titular_telefono ?? '',
  )
  const [pidiendoTelefono, setPidiendoTelefono] = useState(false)
  const [inputTelefono, setInputTelefono] = useState('')
  const [guardandoTel, setGuardandoTel] = useState(false)
  const [errorTel, setErrorTel] = useState<string | null>(null)

  const titularId = titular?.id_persona ?? resultado.recibo.titular_id_persona ?? null
  const nombreTitular =
    titular?.nombre_completo ?? resultado.recibo.titular_nombre ?? resultado.recibo.nombre_pagador

  const construirMensaje = () => {
    const detalleConcepto =
      resultado.recibo.mensualidades.length > 0
        ? resultado.recibo.mensualidades.map((m) => formatoPeriodo(m.anio, m.mes)).join(', ')
        : resultado.recibo.concepto
    return construirMensajeWhatsAppRecibo({
      nombreJunta,
      nombreTitular,
      numeroRecibo: resultado.recibo.numero,
      fechaEmision: resultado.recibo.fecha_emision,
      monto: resultado.recibo.monto,
      detalleConcepto,
      codigoVerificacion: resultado.recibo.codigo_verificacion,
    })
  }

  const alWhatsApp = () => {
    setError(null)
    setErrorTel(null)
    const norm = normalizarTelefonoHN(telefonoLocal)
    if (norm.length >= 8) {
      abrirWhatsAppRecibo(construirMensaje(), norm)
      return
    }
    setInputTelefono('')
    setPidiendoTelefono(true)
  }

  const alConfirmarTelefono = async () => {
    const digitos = inputTelefono.replace(/\D/g, '')
    if (digitos.length !== 8) {
      setErrorTel('Ingrese un número de 8 dígitos (ej. 82937920).')
      return
    }
    setErrorTel(null)
    const norm = normalizarTelefonoHN(digitos)
    if (titularId) {
      setGuardandoTel(true)
      try {
        await modificarAbonado(titularId, { telefono: digitos })
        setTelefonoLocal(digitos)
        onTelefonoGuardado?.(digitos)
      } catch (e) {
        setErrorTel(e instanceof ErrorApi ? e.message : 'No se pudo guardar el teléfono.')
        setGuardandoTel(false)
        return
      } finally {
        setGuardandoTel(false)
      }
    } else {
      setTelefonoLocal(digitos)
    }
    setPidiendoTelefono(false)
    abrirWhatsAppRecibo(construirMensaje(), norm)
  }

  const alCompartirPdf = async () => {
    setError(null)
    setCompartiendo(true)
    try {
      await compartirODescargarPdfRecibo(resultado.recibo.id_recibo, resultado.recibo.numero)
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No se pudo compartir el PDF.')
    } finally {
      setCompartiendo(false)
    }
  }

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
          <dd className="font-medium">{formatoFechaDMY(resultado.recibo.fecha_emision)}</dd>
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

      <div className="flex items-center gap-1.5 pt-0.5">
        {!resultado.recibo.anulado && (
          <button
            type="button"
            onClick={alWhatsApp}
            className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            WhatsApp
          </button>
        )}
        {pdfDisponible ? (
          <button
            type="button"
            onClick={() => void alDescargar()}
            disabled={descargando}
            className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {descargando ? 'Preparando…' : 'PDF'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void alReintentar()}
            disabled={reintentar.isPending}
            className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-60"
          >
            {reintentar.isPending ? 'Generando…' : 'Generar PDF'}
          </button>
        )}
        {!resultado.recibo.anulado && pdfDisponible && (
          <button
            type="button"
            onClick={() => void alCompartirPdf()}
            disabled={compartiendo}
            className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {compartiendo ? 'Preparando…' : 'Compartir PDF'}
          </button>
        )}
      </div>

      {pidiendoTelefono && (
        <div className="flex flex-col gap-2 rounded-lg border border-emerald-300 bg-white p-3">
          <label
            htmlFor="wa-tel-resultado"
            className="text-xs font-semibold text-slate-700"
          >
            Número de WhatsApp de {nombreTitular} (8 dígitos)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="wa-tel-resultado"
              type="tel"
              inputMode="numeric"
              maxLength={8}
              placeholder="Ej. 82937920"
              value={inputTelefono}
              onChange={(e) => setInputTelefono(e.target.value.replace(/\D/g, '').slice(0, 8))}
              className={`${CLASE_INPUT} flex-1`}
            />
            <button
              type="button"
              onClick={() => void alConfirmarTelefono()}
              disabled={guardandoTel}
              className="inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {guardandoTel ? 'Guardando…' : 'Guardar y enviar'}
            </button>
          </div>
          {errorTel && (
            <p role="alert" className="text-xs text-red-700">
              {errorTel}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setPidiendoTelefono(false)
                abrirWhatsAppRecibo(construirMensaje(), null)
              }}
              className="font-medium text-emerald-700 hover:underline"
            >
              Enviar sin guardar
            </button>
            <button
              type="button"
              onClick={() => setPidiendoTelefono(false)}
              className="font-medium text-slate-500 hover:underline"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {onNuevoCobro && (
        <button
          type="button"
          onClick={onNuevoCobro}
          className="inline-flex min-h-[36px] w-full items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          Nuevo cobro
        </button>
      )}

      {!pdfDisponible && (
        <p className="text-xs text-emerald-800">
          El cobro quedó registrado; el archivo digital está pendiente y puede regenerarse sin
          afectar el registro.
        </p>
      )}
    </section>
  )
}
