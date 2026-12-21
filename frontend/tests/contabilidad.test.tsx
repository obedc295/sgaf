import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ContabilidadPage } from '../src/features/contabilidad/paginas/ContabilidadPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'
import type { ControlMensual } from '../src/features/contabilidad/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-19T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

const PERMISOS = ['gestionar_cierres']

function control(parcial: Partial<ControlMensual> = {}): ControlMensual {
  return {
    anio: 2026,
    mes: 12,
    periodo: 'diciembre de 2026',
    estado: 'ABIERTO',
    saldo_inicial: '5000.00',
    ingresos: {
      vigentes_cantidad: 2,
      vigentes_monto: '6000.00',
      anulados_cantidad: 1,
      anulados_monto: '130.00',
    },
    egresos: {
      vigentes_cantidad: 1,
      vigentes_monto: '2500.00',
      anulados_cantidad: 0,
      anulados_monto: '0.00',
    },
    saldo_final: '8500.00',
    cerrado_en: null,
    notas_aclaratorias: null,
    abonados: {
      total_conexiones: 40,
      al_dia: 30,
      moroso: 8,
      cortada: 2,
      monto_adeudado: '1040.00',
    },
    movimientos: [],
    ...parcial,
  }
}

const meses = {
  anio: 2026,
  meses: Array.from({ length: 12 }, (_, i) => ({
    anio: 2026,
    mes: i + 1,
    estado: 'ABIERTO' as const,
    cerrado_en: null,
  })),
}

interface Opciones {
  permisos?: string[]
  controlInicial?: ControlMensual
}

/** Monta la página con sesión y fetch simulado por endpoint. */
function montar(opciones: Opciones = {}): { llamadas: { url: string; metodo: string; cuerpo: unknown }[] } {
  guardarSesion(sesion)
  const permisos = opciones.permisos ?? PERMISOS
  const llamadas: { url: string; metodo: string; cuerpo: unknown }[] = []
  let controlActual = opciones.controlInicial ?? control({ saldo_inicial: null, saldo_final: null })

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
      if (url.includes('/api/v1/contabilidad/meses')) {
        return Promise.resolve(new Response(JSON.stringify(meses), { status: 200 }))
      }
      if (url.includes('/api/v1/contabilidad/saldo-inicial') && metodo === 'POST') {
        const saldo = String((cuerpo as { saldo: string }).saldo)
        controlActual = control({ saldo_inicial: saldo, saldo_final: '5000.00' })
        return Promise.resolve(new Response(JSON.stringify(controlActual), { status: 200 }))
      }
      if (url.includes('/api/v1/contabilidad/cierres') && metodo === 'POST') {
        controlActual = control({
          estado: 'CERRADO',
          saldo_final: '5000.00',
          cerrado_en: '2026-12-19T16:00:00Z',
          notas_aclaratorias:
            (cuerpo as { notas_aclaratorias?: string })?.notas_aclaratorias ?? null,
        })
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id_cierre: 3,
              anio: 2026,
              mes: 12,
              saldo_inicial: '5000.00',
              saldo_final: '5000.00',
              notas_aclaratorias:
                (cuerpo as { notas_aclaratorias?: string })?.notas_aclaratorias ?? null,
              cerrado_en: '2026-12-19T16:00:00Z',
              trasladado_a: 'enero de 2027',
            }),
            { status: 201 },
          ),
        )
      }
      if (url.includes('/api/v1/contabilidad/control-mensual')) {
        return Promise.resolve(new Response(JSON.stringify(controlActual), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const vista = render(
    <MemoryRouter initialEntries={['/contabilidad']}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/contabilidad" element={<ContabilidadPage />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { ...vista, llamadas }
}

describe('ContabilidadPage (CU-05 control y cierre)', () => {
  it('pide el saldo inicial cuando el período no lo tiene y lo guarda en el servidor', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar()

    expect(await screen.findByText('Saldo inicial del período (lo digita la junta)')).toBeInTheDocument()
    expect(screen.getByText('Mes abierto')).toBeInTheDocument()
    expect(screen.getByText(/Sin este saldo no se puede cerrar el mes/)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Saldo inicial del período/), '5000.00')
    await user.click(screen.getByRole('button', { name: 'Guardar saldo inicial' }))

    const montos = await screen.findAllByText('L 5,000.00')
    expect(montos.length).toBe(2) // saldo inicial guardado y saldo final recalculado

    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/contabilidad/saldo-inicial') && l.metodo === 'POST',
    )
    expect(llamada?.cuerpo).toEqual({ anio: 2026, mes: 12, saldo: '5000.00' })
  })

  it('cierra el mes con notas, congela el período y traslada el saldo', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar({ controlInicial: control() })

    expect(await screen.findByText('Mes abierto')).toBeInTheDocument()
    expect(screen.getByText(/Estado de abonados/)).toBeInTheDocument()
    expect(await screen.findByText('L 1,040.00')).toBeInTheDocument() // deuda total del resumen

    await user.click(screen.getByRole('button', { name: 'Cerrar mes' }))
    expect(screen.getByRole('dialog', { name: 'Cerrar diciembre de 2026' })).toBeInTheDocument()

    await user.type(screen.getByLabelText(/Notas aclaratorias/), 'Sin observaciones.')
    await user.click(screen.getByRole('button', { name: 'Confirmar cierre' }))

    expect(
      await screen.findByText(
        /diciembre de 2026 cerrado con saldo final L 5,000\.00; se trasladó a enero de 2027/,
      ),
    ).toBeInTheDocument()

    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/contabilidad/cierres') && l.metodo === 'POST',
    )
    expect(llamada?.cuerpo).toEqual({
      anio: 2026,
      mes: 12,
      notas_aclaratorias: 'Sin observaciones.',
    })

    // El período queda cerrado y ya no ofrece el cierre.
    await waitFor(() => {
      expect(screen.getByText('Mes cerrado')).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: 'Cerrar mes' })).not.toBeInTheDocument()
  })

  it('oculta el cierre a quien no tiene gestionar_cierres', async () => {
    montar({ permisos: ['ver_informes'], controlInicial: control() })

    expect(await screen.findByText('Mes abierto')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar mes' })).not.toBeInTheDocument()
  })
})
