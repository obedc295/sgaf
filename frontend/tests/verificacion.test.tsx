import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VerificacionPage } from '../src/features/verificacion/VerificacionPage'

const recibo = {
  estado: 'VIGENTE',
  numero: 42,
  fecha_emision: '2026-12-15',
  monto: '260.00',
  concepto: 'Tarifa mensual',
  mensualidades: [
    { anio: 2026, mes: 10, monto: '130.00' },
    { anio: 2026, mes: 11, monto: '130.00' },
  ],
  nombre_pagador: 'Maria Lopez',
  nombre_titular: 'Carlos Lopez',
}

function responder(datos: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(JSON.stringify(datos), { status })),
  )
}

function montar(codigo: string) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={[`/verificar/${codigo}`]}>
        <Routes>
          <Route path="/verificar/:codigo" element={<VerificacionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('VerificacionPage (página pública del QR)', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('muestra la insignia verde y el detalle para comparar con el papel', async () => {
    responder(recibo)
    montar('abc123DEF456')

    expect(await screen.findByText('RECIBO VÁLIDO')).toBeInTheDocument()
    expect(screen.getByText('000042')).toBeInTheDocument()
    expect(screen.getByText('Maria Lopez')).toBeInTheDocument()
    expect(screen.getByText('Carlos Lopez')).toBeInTheDocument()
    expect(screen.getByText('L 260.00')).toBeInTheDocument()
    expect(screen.getByText('octubre de 2026')).toBeInTheDocument()
    expect(screen.getByText('noviembre de 2026')).toBeInTheDocument()

    // La consulta va al endpoint público con el código de la ruta.
    const llamada = vi.mocked(fetch).mock.calls[0]
    expect(String(llamada?.[0])).toBe('/api/v1/verificar/abc123DEF456')
  })

  it('marca en rojo un recibo anulado', async () => {
    responder({ ...recibo, estado: 'ANULADO' })
    montar('abc123DEF456')

    expect(await screen.findByText('RECIBO ANULADO')).toBeInTheDocument()
    expect(screen.getByText(/anulado por la junta/i)).toBeInTheDocument()
  })

  it('informa «No encontrado» cuando el código no existe', async () => {
    responder({ detail: 'Recibo no encontrado.' }, 404)
    montar('noexiste12345678')

    expect(await screen.findByText('No encontrado')).toBeInTheDocument()
    expect(screen.getByText(/no existe ningún recibo/i)).toBeInTheDocument()
  })
})
