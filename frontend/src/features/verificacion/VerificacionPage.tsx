import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ErrorApi } from '../../lib/api'
import { EstadoCarga, EstadoError } from '../comun/estados'
import { formatoMonto, formatoPeriodo } from '../cobros/utilidades'
import { IconoGota } from '../../components/iconos'
import { verificarRecibo } from './api'
import type { VerificacionRecibo } from './tipos'

type Insignia = {
  texto: string
  clase: string
  icono: 'ok' | 'no' | 'consulta'
}

const INSIGNIAS: Record<VerificacionRecibo['estado'] | 'NO_ENCONTRADO', Insignia> = {
  VIGENTE: {
    texto: 'RECIBO VÁLIDO',
    clase: 'bg-emerald-600 text-white',
    icono: 'ok',
  },
  ANULADO: {
    texto: 'RECIBO ANULADO',
    clase: 'bg-red-600 text-white',
    icono: 'no',
  },
  NO_ENCONTRADO: {
    texto: 'No encontrado',
    clase: 'bg-slate-600 text-white',
    icono: 'consulta',
  },
}

function IconoInsignia({ tipo }: { tipo: Insignia['icono'] }) {
  if (tipo === 'ok') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="size-8 shrink-0"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 12.5 2.5 2.5 4.5-5" />
      </svg>
    )
  }
  if (tipo === 'no') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="size-8 shrink-0"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m9 9 6 6m0-6-6 6" />
      </svg>
    )
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="size-8 shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.3M12 16.5h.01" />
    </svg>
  )
}

function Insignia({ estado }: { estado: VerificacionRecibo['estado'] | 'NO_ENCONTRADO' }) {
  const insignia = INSIGNIAS[estado]
  return (
    <output
      aria-live="polite"
      className={`flex items-center justify-center gap-3 rounded-2xl px-5 py-5 text-center text-2xl font-bold tracking-tight shadow-sm ${insignia.clase}`}
    >
      <IconoInsignia tipo={insignia.icono} />
      {insignia.texto}
    </output>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-2.5 last:border-b-0">
      <dt className="shrink-0 text-sm text-slate-500">{etiqueta}</dt>
      <dd className="text-right text-sm font-medium text-slate-900">{valor}</dd>
    </div>
  )
}

function Detalle({ recibo }: { recibo: VerificacionRecibo }) {
  const fecha = new Date(`${recibo.fecha_emision}T00:00:00`).toLocaleDateString('es-HN')
  return (
    <section
      aria-label="Detalle del recibo"
      className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <dl>
        <Dato etiqueta="Número" valor={String(recibo.numero).padStart(6, '0')} />
        <Dato etiqueta="Fecha de emisión" valor={fecha} />
        <Dato etiqueta="Monto" valor={formatoMonto(recibo.monto)} />
        <Dato etiqueta="Concepto" valor={recibo.concepto} />
        <Dato etiqueta="Pagador" valor={recibo.nombre_pagador} />
        {recibo.nombre_titular && <Dato etiqueta="Titular" valor={recibo.nombre_titular} />}
      </dl>

      {recibo.mensualidades.length > 0 && (
        <div className="mt-4 border-t border-slate-200 pt-4">
          <h2 className="text-sm font-semibold text-slate-700">Mensualidades cubiertas</h2>
          <ul className="mt-2 space-y-1.5">
            {recibo.mensualidades.map((m) => (
              <li
                key={`${m.anio}-${m.mes}`}
                className="flex items-baseline justify-between gap-4 text-sm"
              >
                <span className="text-slate-600">{formatoPeriodo(m.anio, m.mes)}</span>
                <span className="font-medium text-slate-900">{formatoMonto(m.monto)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/**
 * Página pública de verificación (D-086): destino del QR del recibo.
 * Sin sesión ni junta; muestra solo lo impreso en el papel para comparar.
 */
export function VerificacionPage() {
  const { codigo = '' } = useParams()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['verificacion', codigo],
    queryFn: () => verificarRecibo(codigo),
    enabled: codigo.trim().length > 0,
    retry: false,
  })

  const noEncontrado = error instanceof ErrorApi && error.status === 404
  const falla = error !== null && !noEncontrado

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-md items-center gap-2.5 px-4 py-4">
          <span className="flex size-9 items-center justify-center rounded-full bg-teal-700 text-white">
            <IconoGota className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">SGAF</p>
            <p className="text-xs text-slate-500">Verificación de recibo</p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
        {isLoading && <EstadoCarga texto="Verificando recibo…" />}

        {!isLoading && noEncontrado && (
          <>
            <Insignia estado="NO_ENCONTRADO" />
            <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
              <p className="text-sm text-slate-600">
                No existe ningún recibo con el código <span className="font-mono">{codigo}</span>.
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Verifique que el código coincide con el impreso en su recibo.
              </p>
            </section>
          </>
        )}

        {!isLoading && falla && (
          <EstadoError
            mensaje={
              error instanceof ErrorApi
                ? error.message
                : 'No se pudo consultar el recibo. Revise su conexión.'
            }
            onReintentar={() => refetch()}
          />
        )}

        {!isLoading && data && (
          <>
            <Insignia estado={data.estado} />
            <Detalle recibo={data} />
            {data.estado === 'ANULADO' && (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                Este recibo fue anulado por la junta y no tiene validez.
              </p>
            )}
            <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">
              Compare estos datos con el recibo en papel o con su PDF. Esta página no muestra
              identidad, teléfono ni estado de cuenta.
            </p>
          </>
        )}

        {codigo.trim().length === 0 && !isLoading && (
          <p className="text-center text-sm text-slate-600">
            Falta el código de verificación del recibo.
          </p>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <p className="mx-auto max-w-md px-4 text-center text-xs leading-relaxed text-slate-500">
          SGAF — Sistema de gestión administrativa y financiera para juntas administradoras de agua
          potable.
        </p>
      </footer>
    </div>
  )
}
