import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { EgresosPage } from '../src/features/egresos/paginas/EgresosPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'
import type { Egreso, ListadoEgresos } from '../src/features/egresos/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-19T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

const PERMISOS = ['gestionar_egresos']

const comprobante = {
  id_comprobante: 5,
  id_tipo_comprobante: 1,
  tipo: 'Factura',
  numero_documento: 'FC-00123',
  proveedor: 'Ferretería El Progreso',
  fecha: '2026-12-10',
  archivo: true,
  creado_en: '2026-12-10T09:00:00Z',
  creado_por: 1,
}

const egreso: Egreso = {
  id_egreso: 9,
  id_concepto: 1,
  concepto: 'Material de construcción',
  id_comprobante: 5,
  comprobante,
  monto: '2500.00',
  fecha: '2026-12-12',
  descripcion: 'Compra de 10 sacos de cemento',
  beneficiario: 'Ferretería El Progreso',
  autorizado_por: 1,
  autorizado_por_nombre: 'Ana Martínez',
  creado_en: '2026-12-12T10:00:00Z',
  creado_por: 1,
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
  vigente: true,
}

const listado: ListadoEgresos = {
  items: [egreso],
  total: 1,
  total_vigentes: '2500.00',
  total_anulados: '0.00',
  totales_por_concepto: [
    { id_concepto: 1, concepto: 'Material de construcción', monto: '2500.00', cantidad: 1 },
  ],
}

const conceptos = [
  { id_concepto: 1, nombre: 'Material de construcción', activo: true },
  { id_concepto: 2, nombre: 'Mantenimiento', activo: true },
]

const tipos = [{ id_tipo_comprobante: 1, nombre: 'Factura' }]

/** Monta la página con sesión y fetch simulado por endpoint. */
function montar(permisos: string[] = PERMISOS) {
  guardarSesion(sesion)
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = []
  let anulado = false

  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((entrada: unknown, init?: RequestInit) => {
      const url = String(entrada)
      const metodo = init?.method ?? 'GET'
      const cuerpo = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : undefined
      llamadas.push({ url, metodo, cuerpo })

      if (url.includes('/api/v1/auth/sesion')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
              junta: {
                junta_id: 1,
                codigo: 'JG-001',
                nombre: 'Junta Guadalajara',
                rol: 'TESORERIA',
                permisos,
              },
              expira_en: '2026-12-19T22:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/egresos/conceptos')) {
        return Promise.resolve(new Response(JSON.stringify(conceptos), { status: 200 }))
      }
      if (url.includes('/api/v1/comprobantes/tipos')) {
        return Promise.resolve(new Response(JSON.stringify(tipos), { status: 200 }))
      }
      if (url.includes('/api/v1/comprobantes')) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [comprobante], total: 1 }), { status: 200 }),
        )
      }
      if (url.includes('/anular') && metodo === 'POST') {
        anulado = true
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id_egreso: 9,
              fecha: '2026-12-12',
              monto: '2500.00',
              anulado_en: '2026-12-19T15:00:00Z',
              motivo_anulacion: cuerpo ? (cuerpo as { motivo: string }).motivo : '',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/egresos') && metodo === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ ...egreso, id_egreso: 10 }), { status: 201 }),
        )
      }
      if (url.includes('/api/v1/egresos')) {
        const datos = anulado
          ? {
              ...listado,
              items: [
                {
                  ...egreso,
                  vigente: false,
                  anulado_en: '2026-12-19T15:00:00Z',
                  motivo_anulacion: 'Registro equivocado',
                },
              ],
              total_vigentes: '0.00',
              total_anulados: '2500.00',
              totales_por_concepto: [],
            }
          : listado
        return Promise.resolve(new Response(JSON.stringify(datos), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const vista = render(
    <MemoryRouter initialEntries={['/egresos']}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/egresos" element={<EgresosPage />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { ...vista, llamadas }
}

describe('EgresosPage (CU-05 consulta y registro)', () => {
  it('muestra totales por tipo de gasto y registra un egreso con comprobante nuevo', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar()

    expect(await screen.findByRole('heading', { name: 'Egresos' })).toBeInTheDocument()
    const montos = await screen.findAllByText('L 2,500.00')
    expect(montos.length).toBeGreaterThanOrEqual(2) // tarjeta, fila y total por tipo
    expect(screen.getAllByText(/Ferretería El Progreso/).length).toBeGreaterThanOrEqual(1)

    await user.click(screen.getByRole('button', { name: 'Nuevo egreso' }))
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo egreso' })
    expect(dialogo).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Tipo de gasto *'), '1')
    await user.type(screen.getByLabelText(/Monto en lempiras/), '2500.00')
    await user.type(
      screen.getByLabelText(/Descripción/),
      'Compra de 10 sacos de cemento',
    )
    await user.selectOptions(screen.getByLabelText(/Tipo de comprobante/), '1')
    await user.type(screen.getByLabelText('Número'), 'FC-00999')
    await user.click(screen.getByRole('button', { name: 'Registrar egreso' }))

    expect(await screen.findByText(/Egreso de L 2,500.00 registrado/)).toBeInTheDocument()

    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/egresos') && l.metodo === 'POST',
    )
    expect(llamada).toBeDefined()
    expect(llamada?.cuerpo).toMatchObject({
      id_concepto: 1,
      monto: '2500.00',
      descripcion: 'Compra de 10 sacos de cemento',
      comprobante: { id_tipo_comprobante: 1, numero_documento: 'FC-00999' },
    })
  })

  it('anula un egreso exigiendo el motivo y lo marca como anulado', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar()

    const tabla = await screen.findByRole('table')
    await user.click(within(tabla).getByRole('button', { name: 'Anular' }))
    expect(screen.getByRole('dialog', { name: 'Anular egreso' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))
    expect(await screen.findByText(/al menos 3 caracteres/)).toBeInTheDocument()

    await user.type(
      screen.getByLabelText(/Motivo de la anulación/),
      'Registro equivocado',
    )
    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))

    expect(await screen.findByText(/Egreso anulado/)).toBeInTheDocument()

    const llamada = llamadas.find((l) => l.url.includes('/anular') && l.metodo === 'POST')
    expect(llamada?.cuerpo).toEqual({ motivo: 'Registro equivocado' })

    await waitFor(() => {
      expect(within(tabla).getByText('Anulado')).toBeInTheDocument()
    })
    expect(within(tabla).getByText(/Registro equivocado/)).toBeInTheDocument()
  })

  it('oculta el alta y la anulación a quien no tiene gestionar_egresos', async () => {
    montar(['ver_informes'])

    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByRole('button', { name: 'Ver comprobante' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nuevo egreso' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument()
  })
})
