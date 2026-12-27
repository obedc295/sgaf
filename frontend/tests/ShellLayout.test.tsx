import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ShellLayout } from '../src/features/shell/ShellLayout'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'
import type { SesionInfo } from '../src/lib/tipos'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const JUNTA_TESORERIA: SesionInfo = {
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  junta: {
    junta_id: 1,
    codigo: 'JG-001',
    nombre: 'Junta Guadalajara',
    rol: 'TESORERIA',
    permisos: [
      'ver_abonados_conesiones' as string, // no existe: no debe romper
      'ver_abonados_conexiones',
      'registrar_cobros',
      'gestionar_egresos',
      'gestionar_documentos',
    ],
  },
  expira_en: '2026-12-16T22:00:00Z',
}

function guardar() {
  guardarSesion({
    token: 'tok',
    expira_en: '2026-12-16T22:00:00Z',
    usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
    membresias: [
      { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
    ],
  })
}

function renderShell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <ShellLayout />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ShellLayout', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('muestra el contexto de junta y el usuario', async () => {
    guardar()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(JUNTA_TESORERIA), { status: 200 }),
      ),
    )
    renderShell()

    expect(await screen.findByText('Junta Guadalajara')).toBeInTheDocument()
    expect(screen.getByText(/JG-001 · Rol: TESORERIA/)).toBeInTheDocument()
    expect(screen.getByText('tesoreria')).toBeInTheDocument()
  })

  it('filtra el menú según permisos (sin Administración para tesorería)', async () => {
    guardar()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(JUNTA_TESORERIA), { status: 200 }),
      ),
    )
    renderShell()

    const nav = await screen.findByRole('navigation', { name: /menú principal/i })
    expect(nav).toHaveTextContent('Inicio')
    expect(nav).toHaveTextContent('Abonados y conexiones')
    expect(nav).toHaveTextContent('Cobros y recibos')
    expect(nav).toHaveTextContent('Egresos')
    expect(nav).toHaveTextContent('Documentos')
    expect(nav).not.toHaveTextContent('Administración')
    expect(nav).not.toHaveTextContent('Contabilidad')
  })

  it('sin sesión redirige (no muestra el armazón)', () => {
    renderShell()
    expect(screen.queryByRole('navigation', { name: /menú principal/i })).not.toBeInTheDocument()
  })

  it('tiene botón de menú accesible en móvil (aria-label)', async () => {
    guardar()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(JUNTA_TESORERIA), { status: 200 }),
      ),
    )
    renderShell()
    expect(await screen.findByRole('button', { name: /abrir menú/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cerrar sesión/i })).toBeInTheDocument()
  })
})
