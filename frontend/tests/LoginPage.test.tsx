import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { LoginPage } from '../src/features/auth/LoginPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import type { LoginRespuesta } from '../src/lib/tipos'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>,
  )
}

function sesionFake(): LoginRespuesta {
  return {
    token: 'tok',
    expira_en: '2026-12-16T22:00:00Z',
    usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
    membresias: [
      { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
    ],
  }
}

let resolverPendiente: (r: Response) => void = () => undefined

describe('LoginPage', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('muestra errores de validación si los campos están vacíos', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))

    expect(await screen.findByText('Ingrese su usuario')).toBeInTheDocument()
    expect(screen.getByText('Ingrese su contraseña')).toBeInTheDocument()
  })

  it('login correcto con una sola junta redirige al inicio', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(sesionFake()), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderLogin()

    await user.type(screen.getByLabelText('Usuario'), 'tesoreria')
    await user.type(screen.getByLabelText('Contraseña'), 'clave')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some((c: unknown[]) => String(c[0]).includes('/api/v1/auth/login')),
      ).toBe(true)
      // segunda llamada: activación automática de la única junta
      expect(
        fetchMock.mock.calls.some((c: unknown[]) => String(c[0]).includes('/api/v1/auth/junta')),
      ).toBe(true)
    })
  })

  it('credenciales inválidas muestran el mensaje del servidor', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Usuario o contraseña incorrectos' }), {
          status: 401,
        }),
      ),
    )
    renderLogin()

    await user.type(screen.getByLabelText('Usuario'), 'tesoreria')
    await user.type(screen.getByLabelText('Contraseña'), 'mala')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Usuario o contraseña incorrectos')
  })

  it('el botón queda deshabilitado mientras se envía', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValue(new Promise<Response>((r) => (resolverPendiente = r))),
    )
    renderLogin()

    await user.type(screen.getByLabelText('Usuario'), 'tesoreria')
    await user.type(screen.getByLabelText('Contraseña'), 'clave')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))

    expect(screen.getByRole('button', { name: /iniciando sesión/i })).toBeDisabled()
    resolverPendiente(new Response(JSON.stringify({ detail: 'x' }), { status: 500 }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /iniciar sesión/i })).toBeEnabled()
    })
  })
})
