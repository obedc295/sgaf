import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CobroPage } from '../src/features/cobros/paginas/CobroPage'
import { CobrosPage } from '../src/features/cobros/paginas/CobrosPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'
import { aPayloadCobro, esquemaPago } from '../src/features/cobros/esquemas'
import type { CobroConexionVista } from '../src/features/cobros/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-16T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

const vistaCobro: CobroConexionVista = {
  id_pegue: 10,
  estado: 'ACTIVO',
  cortada: false,
  num_personas: 3,
  ubicacion: 'Sector Centro',
  costo_conexion: '1500.00',
  saldo_conexion: '0.00',
  titular: {
    id_persona: 1,
    clave: 'A-00001',
    nombre_completo: 'María López',
    identidad: null,
    telefono: null,
  },
  tarifa: {
    id_tarifa: 1,
    descripcion: 'Tarifa inicial',
    cargo_base: '100.00',
    valor_x_persona: '10.00',
    vigente_desde: '2026-01-01',
    activa: true,
  },
  pendientes: [
    { id_mensualidad: 11, anio: 2026, mes: 10, monto: '130.00' },
    { id_mensualidad: 12, anio: 2026, mes: 11, monto: '130.00' },
  ],
  total_pendiente: '260.00',
  ultimo_mes_pagado: { anio: 2026, mes: 9 },
}

const preview = {
  mensualidades: [{ anio: 2026, mes: 10, monto: '130.00' }],
  adelantados: [],
  total: '130.00',
}

const resultadoCobro = {
  ingreso: {
    id_ingreso: 7,
    fecha: '2026-12-15',
    monto: '130.00',
    concepto: 'Tarifa mensual',
    nombre_pagador: 'María López',
    id_pegue: 10,
    anulado: false,
  },
  recibo: {
    id_recibo: 42,
    numero: 42,
    fecha_emision: '2026-12-15',
    nombre_pagador: 'María López',
    monto: '130.00',
    concepto: 'Tarifa mensual',
    id_pegue: 10,
    archivo_disponible: true,
    mensualidades: [{ anio: 2026, mes: 10, monto: '130.00' }],
  },
  archivo_disponible: true,
}

function montarRuta(ruta: string, elementos: ReactNode, vista: CobroConexionVista = vistaCobro) {
  guardarSesion(sesion)
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((entrada: unknown, opciones?: RequestInit) => {
      const url = String(entrada)
      const metodo = opciones?.method ?? 'GET'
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
                permisos: ['registrar_cobros', 'administrar_tarifas', 'ver_abonados_conexiones'],
              },
              expira_en: '2026-12-16T22:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/cobros/pendientes')) {
        return Promise.resolve(new Response(JSON.stringify(vista), { status: 200 }))
      }
      if (url.includes('/api/v1/cobros/preview') && metodo === 'POST') {
        return Promise.resolve(new Response(JSON.stringify(preview), { status: 200 }))
      }
      if (url.includes('/api/v1/cobros') && metodo === 'POST') {
        return Promise.resolve(new Response(JSON.stringify(resultadoCobro), { status: 201 }))
      }
      if (url.includes('/api/v1/conexiones')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id_pegue: 10,
                  estado: 'ACTIVO',
                  cortada: false,
                  ubicacion: 'Sector Centro',
                  num_personas: 3,
                  costo_conexion: '1500.00',
                  fecha_instalacion: '2026-01-15',
                  titular: {
                    id_persona: 1,
                    clave: 'A-00001',
                    nombre_completo: 'María López',
                    identidad: null,
                    telefono: null,
                  },
                },
              ],
              total: 1,
              totales: { conexiones: 1, activas: 1, cortadas: 0, sin_personas: 0 },
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/recibos')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id_recibo: 42,
                  numero: 42,
                  fecha_emision: '2026-12-15',
                  nombre_pagador: 'María López',
                  monto: '130.00',
                  concepto: 'Tarifa mensual',
                  archivo_disponible: true,
                },
              ],
              total: 1,
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/conceptos')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id_concepto: 1, nombre: 'Tarifa mensual' },
              { id_concepto: 2, nombre: 'Conexión (pago en efectivo)' },
              { id_concepto: 3, nombre: 'Reconexión' },
            ]),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/cobros" element={elementos} />
            <Route path="/cobros/:id_pegue" element={elementos} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('esquemas de cobros (CU-03)', () => {
  it('exige quién paga y la fecha', () => {
    expect(esquemaPago.safeParse({ nombre_pagador: '', fecha: '2026-12-15' }).success).toBe(false)
    expect(esquemaPago.safeParse({ nombre_pagador: 'María', fecha: '' }).success).toBe(false)
    expect(esquemaPago.safeParse({ nombre_pagador: 'María', fecha: '2026-12-15' }).success).toBe(true)
  })

  it('arma el cuerpo del cobro con la selección del navegador', () => {
    const cuerpo = aPayloadCobro(
      { nombre_pagador: 'María López', fecha: '2026-12-15' },
      10,
      [11],
      2,
    )
    expect(cuerpo).toEqual({
      id_pegue: 10,
      mensualidades: [11],
      adelantados: 2,
      nombre_pagador: 'María López',
      fecha: '2026-12-15',
    })
  })
})

describe('CobroPage (pantalla de cobro)', () => {
  it('muestra los meses pendientes y la tarifa vigente', async () => {
    montarRuta('/cobros/10', <CobroPage />)
    expect(await screen.findByText('Sector Centro')).toBeInTheDocument()
    expect(screen.getByText('octubre de 2026')).toBeInTheDocument()
    expect(screen.getByText('noviembre de 2026')).toBeInTheDocument()
    expect(screen.getByText(/Tarifa:/)).toBeInTheDocument()
    expect(screen.getByText(/L 100\.00/)).toBeInTheDocument()
    // Último mes pagado en la línea compacta.
    expect(screen.getByText(/Último pago: septiembre de 2026/)).toBeInTheDocument()
    // Sin selección no se puede calcular.
    expect(screen.getByRole('button', { name: 'Calcular total' })).toBeDisabled()
  })

  it('sin saldo de conexión y sin corte, los botones de conexión y tarea quedan deshabilitados', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros/10', <CobroPage />)
    expect(await screen.findByText('Sector Centro')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Más acciones/ }))
    expect(screen.getByRole('menuitem', { name: 'Cobrar conexión/reconexión' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: 'Registrar tarea en especie' })).toBeDisabled()
  })

  it('con corte abierto habilita el cobro de reconexión (la tarea en especie sigue deshabilitada)', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros/10', <CobroPage />, { ...vistaCobro, cortada: true })
    expect(await screen.findByText('Sector Centro')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Más acciones/ }))
    expect(screen.getByRole('menuitem', { name: 'Cobrar conexión/reconexión' })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: 'Registrar tarea en especie' })).toBeDisabled()

    await user.click(screen.getByRole('menuitem', { name: 'Cobrar conexión/reconexión' }))
    expect(await screen.findByText('Cobrar conexión o reconexión')).toBeInTheDocument()
    expect(screen.getByLabelText('Concepto *')).toBeInTheDocument()
    expect(
      screen.getByText(/con «Reconexión» u otro concepto de ingreso el monto es libre/),
    ).toBeInTheDocument()
  })

  it('calcula el total en el servidor y confirma el cobro', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros/10', <CobroPage />)
    await screen.findByText('Sector Centro')

    await user.click(screen.getByRole('checkbox', { name: /octubre de 2026/ }))
    await user.type(screen.getByLabelText('Quién paga *'), 'María López')

    await user.click(screen.getByRole('button', { name: 'Calcular total' }))
    expect(await screen.findByText(/Total calculado por el servidor/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cobrar L 130\.00/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Cobrar L 130\.00/ }))
    expect(await screen.findByText(/Cobro registrado · Recibo No. 000042/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'PDF' })).toBeInTheDocument()
    expect(screen.getByText('15/12/2026')).toBeInTheDocument()
    expect(screen.getByText(/octubre de 2026 · L 130.00/)).toBeInTheDocument()
  })

  it('deshabilita los meses por adelantado hasta marcar todas las pendientes', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros/10', <CobroPage />)
    await screen.findByText('Sector Centro')

    await user.click(screen.getByRole('button', { name: /\+ Pagar meses adelantados/ }))
    const input = screen.getByLabelText('Cantidad de meses por adelantado')
    expect(input).toBeDisabled()
    expect(
      screen.getByText('Primero seleccione todas las mensualidades pendientes.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /octubre de 2026/ }))
    expect(input).toBeDisabled()

    await user.click(screen.getByRole('checkbox', { name: /noviembre de 2026/ }))
    expect(input).toBeEnabled()
    expect(screen.getByText(/Se crean y cobran al monto vigente/)).toBeInTheDocument()
  })

  it('avisa de num_personas faltante solo cuando la tarifa cobra por persona', async () => {
    const user = userEvent.setup()
    const sinPersonas: CobroConexionVista = { ...vistaCobro, num_personas: null }
    const { unmount } = montarRuta('/cobros/10', <CobroPage />, sinPersonas)
    await screen.findByText('Sector Centro')
    await user.click(screen.getByRole('button', { name: /\+ Pagar meses adelantados/ }))
    expect(screen.getByText(/Falta el número de personas/)).toBeInTheDocument()
    unmount()

    const fija: CobroConexionVista = {
      ...sinPersonas,
      tarifa: {
        id_tarifa: 2,
        descripcion: 'Tarifa inicial',
        cargo_base: '100.00',
        valor_x_persona: '0.00',
        vigente_desde: '2026-01-01',
        activa: true,
      },
    }
    montarRuta('/cobros/10', <CobroPage />, fija)
    await screen.findByText('Sector Centro')
    expect(
      screen.getByText(
        (_content, element) =>
          element?.tagName === 'P' && /Tarifa:\s*L 100\.00\s*fijo/.test(element.textContent ?? ''),
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /\+ Pagar meses adelantados/ }))
    expect(screen.queryByText(/Falta el número de personas/)).not.toBeInTheDocument()
  })
})

describe('CobrosPage (sección de cobros)', () => {
  it('lista la conexión para cobrar y abre la pantalla de cobro', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros', <CobrosPage />)
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Sector Centro')).toBeInTheDocument()
    const enlace = within(tabla).getByRole('link', { name: 'Cobrar' })
    expect(enlace).toHaveAttribute('href', '/cobros/10')

    await user.click(screen.getByRole('button', { name: 'Recibos' }))
    const tablaRecibos = await screen.findByRole('table')
    expect(within(tablaRecibos).getByText('000042')).toBeInTheDocument()
    expect(within(tablaRecibos).getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument()
  })

  it('generar: mes actual preseleccionado, sin meses futuros y aviso de omitidas', async () => {
    const user = userEvent.setup()
    montarRuta('/cobros', <CobrosPage />)
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Mensualidades' }))

    const hoy = new Date()
    const anio = screen.getByLabelText('Año *')
    const mes = screen.getByLabelText('Mes *')
    expect(anio).toHaveValue(hoy.getFullYear())
    expect(mes).toHaveValue(hoy.getMonth() + 1)
    expect(anio).toHaveAttribute('max', String(hoy.getFullYear()))
    expect(mes).toHaveAttribute('max', String(hoy.getMonth() + 1))

    expect(screen.getByText(/solo se omiten cuando la tarifa cobra por persona/)).toBeInTheDocument()
    expect(screen.getByText(/No se generan meses futuros/)).toBeInTheDocument()

    // Un año futuro se rechaza en el formulario antes de llamar al servidor.
    await user.clear(anio)
    await user.type(anio, String(hoy.getFullYear() + 1))
    await user.click(screen.getByRole('button', { name: 'Generar período' }))
    expect(await screen.findByText('No se pueden generar meses futuros')).toBeInTheDocument()
  })
})
