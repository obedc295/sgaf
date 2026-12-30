import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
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
    contabilidad_inicio_anio: 2026,
    contabilidad_inicio_mes: 12,
    es_previo_inicio: false,
    es_primer_periodo: true,
    puede_editar_saldo_inicial: true,
    puede_cambiar_inicio: true,
    mes_finalizado: true,
    mes_anterior_cerrado: true,
    mes_anterior_periodo: null,
    motivo_bloqueo_cierre: null,
    puede_reabrir: false,
    motivo_bloqueo_reapertura: null,
    ...parcial,
  }
}

const meses = {
  anio: 2026,
  contabilidad_inicio_anio: 2026,
  contabilidad_inicio_mes: 12,
  puede_cambiar_inicio: true,
  meses: Array.from({ length: 12 }, (_, i) => ({
    anio: 2026,
    mes: i + 1,
    estado: 'ABIERTO' as const,
    cerrado_en: null,
    es_previo_inicio: i + 1 < 12,
  })),
}

interface Opciones {
  permisos?: string[]
  rol?: string
  controlInicial?: ControlMensual
}

/** Monta la página con sesión y fetch simulado por endpoint. */
function montar(opciones: Opciones = {}): { llamadas: { url: string; metodo: string; cuerpo: unknown }[] } {
  guardarSesion(sesion)
  const permisos = opciones.permisos ?? PERMISOS
  const rol = opciones.rol ?? 'TESORERIA'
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
                rol,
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
      if (url.includes('/api/v1/contabilidad/inicio-contable') && metodo === 'PUT') {
        const datos = cuerpo as { anio: number; mes: number; saldo: string }
        controlActual = control({
          anio: datos.anio,
          mes: datos.mes,
          periodo: `noviembre de ${datos.anio}`,
          contabilidad_inicio_anio: datos.anio,
          contabilidad_inicio_mes: datos.mes,
          saldo_inicial: datos.saldo,
          saldo_final: datos.saldo,
        })
        return Promise.resolve(new Response(JSON.stringify(controlActual), { status: 200 }))
      }
      if (url.includes('/api/v1/contabilidad/periodos/') && url.endsWith('/reabrir') && metodo === 'POST') {
        controlActual = control({
          estado: 'ABIERTO',
          cerrado_en: null,
          saldo_final: '8500.00',
          puede_reabrir: false,
        })
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id_cierre: 3,
              anio: 2026,
              mes: 12,
              periodo: 'diciembre de 2026',
              estado: 'ABIERTO',
              saldo_final_anterior: '8500.00',
              motivo: (cuerpo as { motivo: string }).motivo,
            }),
            { status: 200 },
          ),
        )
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

  it('oculta el formulario de saldo inicial, avisa mes previo abierto y deshabilita cerrar mes', async () => {
    montar({
      controlInicial: control({
        saldo_inicial: null,
        saldo_final: null,
        es_primer_periodo: false,
        puede_editar_saldo_inicial: false,
        mes_anterior_cerrado: false,
        mes_anterior_periodo: 'noviembre de 2026',
        motivo_bloqueo_cierre: 'Debe cerrar noviembre de 2026 antes de cerrar diciembre de 2026.',
      }),
    })

    expect(
      await screen.findByText(/Primero debe cerrarse el mes anterior \(noviembre de 2026\)/),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/Saldo inicial del período/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar mes' })).toBeDisabled()
    expect(
      screen.getByText('Debe cerrar noviembre de 2026 antes de cerrar diciembre de 2026.'),
    ).toBeInTheDocument()
  })

  it('permite reabrir el último mes cerrado a TESORERIA con gestionar_cierres y motivo de 20 caracteres', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar({
      rol: 'TESORERIA',
      permisos: ['gestionar_cierres'],
      controlInicial: control({
        estado: 'CERRADO',
        cerrado_en: '2026-12-19T16:00:00Z',
        puede_reabrir: true,
        motivo_bloqueo_reapertura: null,
      }),
    })

    expect(await screen.findByText('Mes cerrado')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reabrir mes' }))
    expect(screen.getByRole('dialog', { name: 'Reabrir diciembre de 2026' })).toBeInTheDocument()

    const botonConfirmar = screen.getByRole('button', { name: 'Confirmar reapertura' })
    expect(botonConfirmar).toBeDisabled()

    const motivo = 'Se encontró una factura de materiales omitida en el registro.'
    await user.type(screen.getByLabelText(/Motivo de reapertura/), motivo)
    expect(botonConfirmar).toBeEnabled()
    await user.click(botonConfirmar)

    expect(
      await screen.findByText(/diciembre de 2026 ha sido reabierto y el evento quedó registrado en auditoría/),
    ).toBeInTheDocument()

    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/contabilidad/periodos/2026/12/reabrir') && l.metodo === 'POST',
    )
    expect(llamada?.cuerpo).toEqual({ motivo })
  })

  it('muestra "Iniciar contabilidad en este mes" sin inicio configurado y distingue meses previos', async () => {
    montar({
      controlInicial: control({
        saldo_inicial: null,
        saldo_final: null,
        contabilidad_inicio_anio: null,
        contabilidad_inicio_mes: null,
        es_previo_inicio: false,
        es_primer_periodo: true,
        puede_editar_saldo_inicial: true,
        mes_anterior_cerrado: true,
      }),
    })

    expect(await screen.findByText('Iniciar contabilidad en este mes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar aquí y guardar saldo' })).toBeInTheDocument()
    expect(screen.queryByText(/Primero debe cerrarse el mes anterior/)).not.toBeInTheDocument()
    expect(screen.getAllByText('Previo al inicio').length).toBe(11)
  })

  it('permite editar el saldo inicial inline mientras el mes siga abierto y cancelar', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar({ controlInicial: control({ saldo_inicial: '5000.00' }) })

    expect(
      await screen.findByText('Una vez cerrado este mes, el saldo inicial ya no podrá modificarse.'),
    ).toBeInTheDocument()
    const botonEditar = screen.getByRole('button', { name: 'Editar saldo inicial' })
    await user.click(botonEditar)

    const input = screen.getByLabelText('Nuevo saldo inicial')
    expect(input).toHaveValue('5000.00')

    // Cancelar vuelve a la vista sin enviar petición.
    await user.clear(input)
    await user.type(input, '9999.00')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByLabelText('Nuevo saldo inicial')).not.toBeInTheDocument()
    expect(
      llamadas.some((l) => l.url.includes('/api/v1/contabilidad/saldo-inicial') && l.metodo === 'POST'),
    ).toBe(false)

    // Volver a abrir y guardar cambios.
    await user.click(screen.getByRole('button', { name: 'Editar saldo inicial' }))
    const input2 = screen.getByLabelText('Nuevo saldo inicial')
    await user.clear(input2)
    await user.type(input2, '6500.00')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText('Saldo inicial de diciembre de 2026 actualizado.'),
    ).toBeInTheDocument()
    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/contabilidad/saldo-inicial') && l.metodo === 'POST',
    )
    expect(llamada?.cuerpo).toEqual({ anio: 2026, mes: 12, saldo: '6500.00' })
  })

  it('permite abrir el modal Cambiar mes de inicio y reubicarlo cuando no hay meses cerrados', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar({ controlInicial: control({ saldo_inicial: '5000.00' }) })

    await user.click(await screen.findByRole('button', { name: 'Cambiar mes de inicio' }))
    const dialogo = screen.getByRole('dialog', { name: 'Cambiar mes de inicio contable' })
    expect(dialogo).toBeInTheDocument()
    expect(within(dialogo).getByText('Previo al inicio')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Nuevo mes de inicio'), '11')
    const inputSaldo = screen.getByLabelText('Saldo inicial del nuevo mes')
    await user.clear(inputSaldo)
    await user.type(inputSaldo, '3200.00')
    await user.click(screen.getByRole('button', { name: 'Confirmar cambio' }))

    expect(
      await screen.findByText(/Inicio contable actualizado a noviembre de 2026/),
    ).toBeInTheDocument()
    const llamada = llamadas.find(
      (l) => l.url.includes('/api/v1/contabilidad/inicio-contable') && l.metodo === 'PUT',
    )
    expect(llamada?.cuerpo).toEqual({ anio: 2026, mes: 11, saldo: '3200.00' })
  })
})
