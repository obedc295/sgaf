import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { InformesPage } from '../src/features/informes/paginas/InformesPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion, borrarSesion } from '../src/lib/sesion'
import { descargarArchivo } from '../src/lib/descargas'
import { ErrorApi } from '../src/lib/api'
import type { ConciliacionPreview, InformeFinanciero } from '../src/features/informes/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-19T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

const PERMISOS = ['ver_informes', 'exportar_informes', 'gestionar_cierres']

const informe: InformeFinanciero = {
  anio: 2026,
  mes: 12,
  periodo: 'diciembre de 2026',
  estado: 'ABIERTO',
  cerrado_en: null,
  notas_aclaratorias: 'Cierre preliminar.',
  saldo_inicial: '5000.00',
  saldo_final: '8500.00',
  ingresos: {
    vigentes_cantidad: 2,
    vigentes_monto: '6000.00',
    anulados_cantidad: 1,
    anulados_monto: '130.00',
  },
  ingresos_por_concepto: [
    { id_concepto: 1, concepto: 'Mensualidad', monto: '6000.00', cantidad: 2 },
  ],
  egresos: {
    vigentes_cantidad: 1,
    vigentes_monto: '2500.00',
    anulados_cantidad: 0,
    anulados_monto: '0.00',
  },
  egresos_por_concepto: [
    { id_concepto: 2, concepto: 'Material de mantenimiento', monto: '2500.00', cantidad: 1 },
  ],
  abonados: {
    total_conexiones: 40,
    al_dia: 30,
    moroso: 8,
    cortada: 2,
    monto_adeudado: '1040.00',
  },
}

const preview: ConciliacionPreview = {
  fecha_desde: '2026-09-20',
  fecha_hasta: '2026-12-19',
  total_sistema: '130.00',
  vigentes_cantidad: 1,
  anulados_cantidad: 0,
  anulados_monto: '0.00',
  numeros_faltantes: [],
  ultima_conciliacion: null,
}

interface Llamada {
  url: string
  metodo: string
  cuerpo: unknown
  encabezados: Record<string, string>
}

/** Monta InformesPage con sesión y fetch simulado por endpoint. */
function montar(permisos: string[] = PERMISOS): { llamadas: Llamada[] } {
  guardarSesion(sesion)
  const llamadas: Llamada[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((entrada: unknown, init?: RequestInit) => {
      const url = String(entrada)
      const metodo = init?.method ?? 'GET'
      const cuerpo = init?.body && typeof init.body === 'string' ? JSON.parse(init.body) : undefined
      const encabezados = (init?.headers ?? {}) as Record<string, string>
      llamadas.push({ url, metodo, cuerpo, encabezados })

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
      if (url.includes('/api/v1/informes/financiero/archivo')) {
        // Cuerpo de texto: el Blob de jsdom no es compatible con Response.
        return Promise.resolve(
          new Response('%PDF-1.4 contenido', {
            status: 200,
            headers: {
              'content-disposition': 'attachment; filename="informe_financiero_2026-12.pdf"',
              'content-type': 'application/pdf',
            },
          }),
        )
      }
      if (url.includes('/api/v1/informes/financiero')) {
        return Promise.resolve(new Response(JSON.stringify(informe), { status: 200 }))
      }
      if (url.includes('/api/v1/conciliaciones/preview')) {
        return Promise.resolve(new Response(JSON.stringify(preview), { status: 200 }))
      }
      if (url.includes('/api/v1/conciliaciones') && metodo === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id_conciliacion: 7,
              fecha_desde: preview.fecha_desde,
              fecha_hasta: preview.fecha_hasta,
              total_sistema: preview.total_sistema,
              total_talonarios: (cuerpo as { total_talonarios: string }).total_talonarios,
              diferencia: '30.00',
              observaciones: (cuerpo as { observaciones?: string }).observaciones ?? null,
              creado_en: '2026-12-19T16:00:00Z',
            }),
            { status: 201 },
          ),
        )
      }
      if (url.includes('/api/v1/conciliaciones')) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter initialEntries={['/informes']}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/informes" element={<InformesPage />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { llamadas }
}

/** Simula la descarga en el navegador (jsdom no implementa object URLs). */
function stubDescarga(): { creador: ReturnType<typeof vi.fn>; enlaces: string[] } {
  const creador = vi.fn(() => 'blob:prueba')
  const enlaces: string[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    enlaces.push(this.download)
  })
  vi.stubGlobal(
    'URL',
    Object.assign(Object.create(URL) as object, {
      createObjectURL: creador,
      revokeObjectURL: vi.fn(),
    }),
  )
  return { creador, enlaces }
}

describe('InformesPage (RF-12 y RF-14)', () => {
  it('muestra el informe y descarga el PDF con la sesión cuando puede exportar', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar()
    const { creador, enlaces } = stubDescarga()

    expect(await screen.findByText('Informe financiero de diciembre de 2026')).toBeInTheDocument()
    expect(screen.getByText('L 6,000.00 (2)')).toBeInTheDocument() // ingresos vigentes
    expect(screen.getByText('Mensualidad')).toBeInTheDocument() // desglose por concepto
    expect(screen.getByText('Cierre preliminar.')).toBeInTheDocument() // notas del período

    await user.click(screen.getByRole('button', { name: 'Descargar informe (PDF)' }))

    await waitFor(() => expect(enlaces).toContain('informe_financiero_2026-12.pdf'))
    const llamada = llamadas.find((l) => l.url.includes('/informes/financiero/archivo'))
    expect(llamada?.encabezados['Authorization']).toBe('Bearer tok')
    expect(creador).toHaveBeenCalled()
  })

  it('oculta las exportaciones a quien no tiene exportar_informes', async () => {
    montar(['ver_informes'])

    expect(await screen.findByText('Informe financiero de diciembre de 2026')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Descargar informe (PDF)' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Abonados (CSV)' })).not.toBeInTheDocument()
    expect(screen.getByText(/la descarga de archivos está disponible/)).toBeInTheDocument()
  })

  it('exige observaciones cuando la conciliación tiene diferencia y luego registra', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar()

    expect(await screen.findByText('Conciliación de talonarios')).toBeInTheDocument()
    expect(await screen.findByText('L 130.00 (1)')).toBeInTheDocument() // total del sistema

    await user.type(screen.getByLabelText(/Total según talonarios/), '100')
    await user.click(screen.getByRole('button', { name: 'Registrar conciliación' }))

    expect(
      await screen.findByText(/documente el motivo \(mínimo 5 caracteres\)/),
    ).toBeInTheDocument()
    expect(
      llamadas.filter((l) => l.metodo === 'POST' && l.url.includes('/conciliaciones')),
    ).toHaveLength(0)

    await user.type(screen.getByLabelText(/Observaciones/), 'Falta un recibo del talonario')
    await user.click(screen.getByRole('button', { name: 'Registrar conciliación' }))

    const post = await waitFor(() =>
      llamadas.find((l) => l.metodo === 'POST' && l.url.includes('/api/v1/conciliaciones')),
    )
    expect(post?.cuerpo).toEqual({
      fecha_desde: '2026-09-20',
      fecha_hasta: '2026-12-19',
      total_talonarios: '100',
      observaciones: 'Falta un recibo del talonario',
    })
    expect(await screen.findByText(/Conciliación registrada/)).toBeInTheDocument()
  })
})

describe('descargas (lib/descargas)', () => {
  it('usa el nombre del Content-Disposition y el Bearer de la sesión', async () => {
    guardarSesion(sesion)
    const { creador, enlaces } = stubDescarga()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('contenido', {
        status: 200,
        headers: { 'content-disposition': 'attachment; filename="morosos.csv"' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await descargarArchivo('/api/v1/informes/morosos.csv', 'respaldo.csv')

    expect(enlaces).toEqual(['morosos.csv'])
    const encabezados = fetchMock.mock.calls[0][1].headers as Record<string, string>
    expect(encabezados['Authorization']).toBe('Bearer tok')
    expect(creador).toHaveBeenCalled()
    borrarSesion()
  })

  it('traduce el detalle del servidor en un ErrorApi', async () => {
    guardarSesion(sesion)
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ detail: 'No tiene el permiso exportar_informes.' }), {
          status: 403,
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const error = await descargarArchivo('/api/v1/informes/abonados.csv', 'a.csv').catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(ErrorApi)
    expect((error as ErrorApi).status).toBe(403)
    expect((error as ErrorApi).message).toBe('No tiene el permiso exportar_informes.')
    borrarSesion()
  })
})
