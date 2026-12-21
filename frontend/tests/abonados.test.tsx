import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AbonadosPage } from '../src/features/abonados/paginas/AbonadosPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'

const listado = {
  items: [
    {
      persona: {
        id_persona: 1,
        clave: 'A-00001',
        nombre_completo: 'María López',
        identidad: '0801199001234',
        telefono: null,
      },
      conexiones: [
        {
          id_pegue: 10,
          estado: 'ACTIVO',
          cortada: false,
          ubicacion: 'Sector Centro',
          num_personas: 3,
          costo_conexion: '1500.00',
          fecha_instalacion: '2026-01-15',
          titular: null,
        },
      ],
    },
  ],
  total: 1,
  totales: { personas: 1, conexiones: 1, activas: 1, cortadas: 0, sin_personas: 0 },
}

interface Opciones {
  permisos?: string[]
  listadoRespuesta?: unknown
  statusListado?: number
}

function montar({ permisos, listadoRespuesta = listado, statusListado = 200 }: Opciones = {}) {
  guardarSesion({
    token: 'tok',
    expira_en: '2026-12-16T22:00:00Z',
    usuario: { id_usuario: 1, nombre_usuario: 'admin' },
    membresias: [
      { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
    ],
  })

  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((ruta: unknown) => {
      const url = String(ruta)
      if (url.includes('/api/v1/auth/sesion')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              usuario: { id_usuario: 1, nombre_usuario: 'admin' },
              junta: {
                junta_id: 1,
                codigo: 'JG-001',
                nombre: 'Junta Guadalajara',
                rol: 'TESORERIA',
                permisos: permisos ?? ['ver_abonados_conexiones', 'gestionar_datos_maestros'],
              },
              expira_en: '2026-12-16T22:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/abonados')) {
        return Promise.resolve(
          new Response(JSON.stringify(listadoRespuesta), { status: statusListado }),
        )
      }
      if (url.includes('/api/v1/estados-conexion')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id_estado_pegue: 1, nombre: 'ACTIVO' },
              { id_estado_pegue: 2, nombre: 'INACTIVO' },
            ]),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/api/v1/lugares')) {
        return Promise.resolve(
          new Response(JSON.stringify([{ id_lugar: 5, ubicacion: 'Sector Centro', tipo_lugar: 'SECTOR', id_lugar_padre: null, latitud: null, longitud: null }]), {
            status: 200,
          }),
        )
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/abonados']}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <AbonadosPage />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('AbonadosPage (listado del padrón)', () => {
  it('muestra la persona, su conexión y los totales', async () => {
    montar()
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('María López')).toBeInTheDocument()
    expect(within(tabla).getByText('A-00001')).toBeInTheDocument()
    // Aparece en la tabla, tarjetas móviles y en el filtro de lugares; basta con que exista.
    expect(screen.getAllByText('Sector Centro').length).toBeGreaterThan(0)
    // Los totales mezclan <strong> con texto: se comparan como texto plano.
    const textos = screen.getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(textos).toContain('1 personas')
    expect(textos).toContain('1 activas')
    expect(within(tabla).getByRole('link', { name: 'Ver ficha' })).toHaveAttribute(
      'href',
      '/abonados/1',
    )
  })

  it('muestra estado vacío cuando no hay abonados', async () => {
    montar({ listadoRespuesta: { items: [], total: 0, totales: { personas: 0, conexiones: 0, activas: 0, cortadas: 0, sin_personas: 0 } } })
    expect(await screen.findByText('Aún no hay abonados')).toBeInTheDocument()
    // Botón en el encabezado y en el estado vacío.
    expect(screen.getAllByRole('button', { name: 'Nuevo abonado' }).length).toBeGreaterThan(0)
  })

  it('muestra error del servidor con opción de reintentar', async () => {
    montar({ statusListado: 500, listadoRespuesta: { detail: 'boom' } })
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(/No se pudo cargar el listado/)
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })

  it('sin permiso de gestión no ofrece el alta', async () => {
    montar({ permisos: ['ver_abonados_conexiones'] })
    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('María López')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nuevo abonado' })).not.toBeInTheDocument()
  })

  it('abre el formulario de alta en un paso', async () => {
    const user = userEvent.setup()
    montar()
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Nuevo abonado' }))
    const dialogo = await screen.findByRole('dialog', { name: /Nuevo abonado/ })
    expect(dialogo).toBeInTheDocument()
    expect(screen.getByLabelText(/Nombre completo/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar abonado' })).toBeInTheDocument()
  })

  it('la búsqueda viaja como parámetro q en la API', async () => {
    const user = userEvent.setup()
    montar()
    await screen.findByRole('table')
    const buscar = vi.mocked(fetch)
    await user.type(screen.getByLabelText(/Buscar por nombre/), 'María')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() => {
      const llamadas = buscar.mock.calls.map((c) => String(c[0]))
      expect(llamadas.some((u) => u.includes('/api/v1/abonados') && u.includes('q=Mar%C3%ADa'))).toBe(true)
    })
  })
})
