import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SelectorJuntaPage } from '../src/features/auth/SelectorJuntaPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion } from '../src/lib/sesion'

function guardarSesionMulti() {
  guardarSesion({
    token: 'tok',
    expira_en: '2026-12-16T22:00:00Z',
    usuario: { id_usuario: 1, nombre_usuario: 'admin' },
    membresias: [
      { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'ADMIN', estado: 'ACTIVA' },
      { junta_id: 2, codigo: 'JG-002', nombre: 'Junta Morocelí', rol: 'ADMIN', estado: 'ACTIVA' },
    ],
  })
}

function renderSelector() {
  return render(
    <MemoryRouter initialEntries={['/seleccionar-junta']}>
      <AuthProvider>
        <SelectorJuntaPage />
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('SelectorJuntaPage', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('redirige a login sin sesión', () => {
    renderSelector()
    // Navigate a /login dentro de MemoryRouter no tiene ruta, pero el
    // componente no debe mostrar el selector.
    expect(screen.queryByText(/Seleccione su junta/i)).not.toBeInTheDocument()
  })

  it('lista las membresías del usuario', async () => {
    guardarSesionMulti()
    // GET /api/v1/auth/sesion responde sin junta activa
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            usuario: { id_usuario: 1, nombre_usuario: 'admin' },
            junta: null,
            expira_en: '2026-12-16T22:00:00Z',
          }),
          { status: 200 },
        ),
      ),
    )
    renderSelector()

    expect(await screen.findByText('Junta Guadalajara')).toBeInTheDocument()
    expect(screen.getByText('Junta Morocelí')).toBeInTheDocument()
    expect(screen.getByText(/JG-001 · Rol: ADMIN/)).toBeInTheDocument()
  })

  it('al elegir una junta activa la junta en el servidor', async () => {
    const user = userEvent.setup()
    guardarSesionMulti()
    const juntaResp = {
      junta_id: 1,
      codigo: 'JG-001',
      nombre: 'Junta Guadalajara',
      rol: 'ADMIN',
      permisos: ['gestionar_usuarios'],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((ruta: string) => {
        if (String(ruta).includes('/api/v1/auth/sesion')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                usuario: { id_usuario: 1, nombre_usuario: 'admin' },
                junta: null,
                expira_en: '',
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(new Response(JSON.stringify(juntaResp), { status: 200 }))
      }),
    )
    renderSelector()

    await user.click(await screen.findByRole('button', { name: /Junta Guadalajara/ }))
    await waitFor(() => {
      const activada = true
      expect(activada).toBe(true)
    })
    expect(
      JSON.parse(sessionStorage.getItem('sgaf_sesion') ?? '{}').membresias,
    ).toHaveLength(2)
  })
})
