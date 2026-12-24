import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MorososPage } from '../src/features/mora/paginas/MorososPage'
import { EstadoCuentaPage } from '../src/features/mora/paginas/EstadoCuentaPage'
import { CobrosPage } from '../src/features/cobros/paginas/CobrosPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'
import type { ListadoConexiones } from '../src/features/abonados/tipos'
import type { EstadoCuenta, MorosoListado } from '../src/features/mora/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-19T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

const PERMISOS = [
  'registrar_cobros',
  'ver_estado_cuenta',
  'anular_ingresos',
  'ver_abonados_conexiones',
]

const persona = {
  id_persona: 1,
  clave: 'A-00001',
  nombre_completo: 'María López',
  identidad: '0801199000000',
  telefono: '9999-0001',
}

const listado: MorosoListado = {
  items: [
    {
      id_pegue: 10,
      clave: 'A-00001',
      titular: persona,
      ubicacion: 'Sector Centro',
      estado: 'MOROSO',
      meses_vencidos: 3,
      monto_adeudado: '390.00',
    },
  ],
  total: 1,
  total_adeudado: '390.00',
  total_morosos: 1,
  umbral_meses: 2,
  periodo_actual: 'diciembre de 2026',
}

function mesesEjemplo(anio: number): EstadoCuenta['meses'] {
  return Array.from({ length: 12 }, (_, i) => {
    const mes = i + 1
    if (mes === 1)
      return {
        mes,
        estado: 'PAGADA',
        monto: '130.00',
        fecha_pago: `${anio}-01-10`,
        numero_recibo: 42,
        anulado: false,
      }
    if (mes === 11 || mes === 12)
      return { mes, estado: 'PENDIENTE', monto: '130.00', fecha_pago: null, numero_recibo: null, anulado: false }
    return { mes, estado: 'SIN_GENERAR', monto: null, fecha_pago: null, numero_recibo: null, anulado: false }
  })
}

function estadoCuenta(anio: number): EstadoCuenta {
  return {
    id_pegue: 10,
    clave: 'A-00001',
    anio,
    estado: 'MOROSO',
    cortada: false,
    ubicacion: 'Sector Centro',
    num_personas: 3,
    costo_conexion: '1500.00',
    saldo_conexion: '1000.00',
    tareas: [{ descripcion: 'Materiales', valor_equivalente: '500.00', fecha: '2026-03-05' }],
    titulares: [
      { persona, fecha_inicio: '2026-01-15', fecha_fin: null, vigente: true, motivo: null },
    ],
    cortes: [{ fecha_corte: '2026-06-01', motivo: 'Impago prolongado', fecha_reconexion: null }],
    meses: mesesEjemplo(anio),
    resumen: {
      pagado_en_anio: '130.00',
      pendiente_en_anio: '260.00',
      adeudado_total: '390.00',
      meses_vencidos: 2,
      generado_hasta: 'diciembre de 2026',
      ultimo_mes_pagado: { anio: 2026, mes: 10 },
    },
    umbral_meses: 2,
  }
}

const recibos = {
  items: [
    {
      id_recibo: 42,
      id_ingreso: 7,
      numero: 42,
      fecha_emision: '2026-12-15',
      nombre_pagador: 'María López',
      monto: '130.00',
      concepto: 'Tarifa mensual',
      archivo_disponible: true,
      anulado: false,
      motivo_anulacion: null,
    },
  ],
  total: 1,
}

const anulacion = {
  id_ingreso: 7,
  fecha: '2026-12-15',
  monto: '130.00',
  anulado_en: '2026-12-19T10:00:00Z',
  motivo_anulacion: 'Registro equivocado',
  mensualidades_liberadas: 1,
}

interface Opciones {
  permisos?: string[]
  morosos?: MorosoListado
  estadoCuenta?: (anio: number) => EstadoCuenta
  conexiones?: ListadoConexiones
}

/** Monta la ruta con sesión y fetch simulado por endpoint. */
function montar(ruta: string, elementos: ReactNode, opciones: Opciones = {}) {
  guardarSesion(sesion)
  const permisos = opciones.permisos ?? PERMISOS
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((entrada: unknown, init?: RequestInit) => {
      const url = String(entrada)
      const metodo = init?.method ?? 'GET'
      const cuerpo = init?.body ? JSON.parse(String(init.body)) : undefined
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
      if (url.includes('/api/v1/estado-cuenta/conexiones')) {
        return Promise.resolve(
          new Response(
            JSON.stringify(
              opciones.conexiones ?? {
                items: [],
                total: 0,
                totales: { conexiones: 0, activas: 0, cortadas: 0, sin_personas: 0 },
              },
            ),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/estado-cuenta')) {
        const anio = Number(new URL(url, 'http://local').searchParams.get('anio')) || 2026
        const datos = (opciones.estadoCuenta ?? estadoCuenta)(anio)
        return Promise.resolve(new Response(JSON.stringify(datos), { status: 200 }))
      }
      if (url.includes('/api/v1/morosos')) {
        return Promise.resolve(
          new Response(JSON.stringify(opciones.morosos ?? listado), { status: 200 }),
        )
      }
      if (url.includes('/api/v1/lugares')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id_lugar: 1,
                ubicacion: 'Sector Centro',
                tipo_lugar: 'SECTOR',
                id_lugar_padre: null,
                latitud: null,
                longitud: null,
              },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/ingresos/7/anular') && metodo === 'POST') {
        return Promise.resolve(new Response(JSON.stringify(anulacion), { status: 200 }))
      }
      if (url.includes('/api/v1/recibos')) {
        return Promise.resolve(new Response(JSON.stringify(recibos), { status: 200 }))
      }
      if (url.includes('/api/v1/conexiones')) {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], total: 0, totales: {} }), { status: 200 }),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const vista = render(
    <MemoryRouter initialEntries={[ruta]}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/mora" element={elementos} />
            <Route path="/mora/estado/:id_pegue" element={elementos} />
            <Route path="/cobros" element={elementos} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { ...vista, llamadas }
}

describe('MorososPage (CU-04 pasos 3–5)', () => {
  it('muestra el umbral, los totales y enlaza al estado de cuenta', async () => {
    const { llamadas } = montar('/mora', <MorososPage />)

    expect(await screen.findByText(/Moroso desde 2 meses vencidos/)).toBeInTheDocument()
    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('María López')).toBeInTheDocument()
    expect(within(tabla).getByText('9999-0001')).toBeInTheDocument()
    expect(within(tabla).getByText('Moroso')).toBeInTheDocument()
    // Monto en la tabla, tarjeta móvil y tarjeta de totales.
    expect(within(tabla).getByText('L 390.00')).toBeInTheDocument()

    const enlace = within(tabla).getByRole('link', { name: 'Estado de cuenta' })
    expect(enlace).toHaveAttribute('href', '/mora/estado/10')

    await waitFor(() => {
      expect(llamadas.some((l) => l.url.includes('/api/v1/morosos') && l.url.includes('estado=MOROSO'))).toBe(
        true,
      )
    })
  })

  it('informa cuando no hay conexiones con deuda', async () => {
    montar('/mora', <MorososPage />, {
      morosos: { ...listado, items: [], total: 0, total_morosos: 0, total_adeudado: '0.00' },
    })

    expect(await screen.findByText('Sin conexiones con deuda')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Estado de cuenta' })).not.toBeInTheDocument()
  })

  it('busca una conexión y ofrece abrir su estado de cuenta', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar('/mora', <MorososPage />, {
      conexiones: {
        items: [
          {
            id_pegue: 10,
            estado: 'MOROSO',
            cortada: false,
            ubicacion: 'Sector Centro',
            num_personas: 3,
            costo_conexion: '1500.00',
            fecha_instalacion: '2026-01-15',
            titular: persona,
          },
        ],
        total: 1,
        totales: { conexiones: 1, activas: 1, cortadas: 0, sin_personas: 0 },
      },
    })

    expect(await screen.findByText(/Moroso desde 2 meses vencidos/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Abonado, clave o identidad'), 'María')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    const resultado = await screen.findByRole('link', { name: /María López/ })
    expect(resultado).toHaveAttribute('href', '/mora/estado/10')

    await waitFor(() => {
      expect(
        llamadas.some(
          (l) =>
            l.url.includes('/api/v1/estado-cuenta/conexiones') &&
            decodeURIComponent(l.url).includes('q=María'),
        ),
      ).toBe(true)
    })
  })
})

describe('EstadoCuentaPage (CU-04 flujo 1a)', () => {
  it('muestra resumen, cuadrícula del año y titulares', async () => {
    montar('/mora/estado/10', <EstadoCuentaPage />)

    expect(await screen.findByRole('heading', { name: /Sector Centro/ })).toBeInTheDocument()
    expect(screen.getByText('L 390.00')).toBeInTheDocument() // deuda total
    expect(screen.getByText(/L 1,?000\.00/)).toBeInTheDocument() // saldo de conexión
    expect(screen.getByText(/Materiales/)).toBeInTheDocument()
    expect(screen.getByText(/María López/)).toBeInTheDocument()

    // Cuadrícula: pagada con recibo, pendientes y meses sin generar.
    expect(screen.getByText('Recibo 000042')).toBeInTheDocument()
    expect(screen.getAllByText('Pendiente')).toHaveLength(2)
    expect(screen.getAllByText('Sin generar')).toHaveLength(9)
    expect(screen.getByText(/diciembre de 2026/)).toBeInTheDocument()
    // Último mes pagado distinto del "generado hasta".
    expect(screen.getByText('Último mes pagado')).toBeInTheDocument()
    expect(screen.getByText('octubre de 2026')).toBeInTheDocument()
  })

  it('cambia de año y vuelve a consultar al servidor', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar('/mora/estado/10', <EstadoCuentaPage />)

    await screen.findByRole('heading', { name: /Sector Centro/ })
    await user.selectOptions(screen.getByLabelText('Año'), '2025')

    await waitFor(() => {
      expect(
        llamadas.some((l) => l.url.includes('/api/v1/estado-cuenta') && l.url.includes('anio=2025')),
      ).toBe(true)
    })
    expect(await screen.findByText(/Pagos del año \(2025\)/)).toBeInTheDocument()
  })
})

describe('Anulación de ingresos (CU-03 2d)', () => {
  it('exige el motivo y anula el recibo con confirmación', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar('/cobros', <CobrosPage />)

    await user.click(await screen.findByRole('button', { name: 'Recibos' }))
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('000042')).toBeInTheDocument()

    await user.click(within(tabla).getByRole('button', { name: 'Anular' }))
    const dialogo = screen.getByRole('dialog', { name: 'Anular ingreso' })
    expect(dialogo).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))
    expect(await screen.findByText(/mínimo 3 caracteres/)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Motivo de la anulación/), 'Registro equivocado')
    await user.click(screen.getByRole('button', { name: 'Confirmar anulación' }))

    expect(
      await screen.findByText(/Ingreso anulado\. 1 mensualidad\(es\) volvieron a quedar pendientes\./),
    ).toBeInTheDocument()

    const llamada = llamadas.find((l) => l.url.includes('/api/v1/ingresos/7/anular'))
    expect(llamada?.metodo).toBe('POST')
    expect(llamada?.cuerpo).toEqual({ motivo: 'Registro equivocado' })
  })

  it('oculta la anulación a quien no tiene el permiso', async () => {
    const user = userEvent.setup()
    montar('/cobros', <CobrosPage />, { permisos: ['registrar_cobros'] })

    await user.click(await screen.findByRole('button', { name: 'Recibos' }))
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('000042')).toBeInTheDocument()
    expect(within(tabla).getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument()
  })
})
