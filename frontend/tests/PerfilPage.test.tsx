import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { PerfilPage } from '../src/features/perfil/PerfilPage'

function renderPerfil() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <PerfilPage />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

const perfilFake = {
  id_usuario: 7,
  nombre_usuario: 'tesoreria',
  nombre: 'María López',
  junta: 'Junta Guadalajara',
  codigo_junta: 'JG-001',
  rol: 'TESORERIA',
}

describe('PerfilPage (Fase 14)', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  it('muestra nombre, usuario, junta y rol en solo lectura', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(perfilFake), { status: 200 })),
    )
    renderPerfil()

    expect(await screen.findByText('María López')).toBeInTheDocument()
    expect(screen.getByText('tesoreria')).toBeInTheDocument()
    expect(screen.getByText('Junta Guadalajara (JG-001)')).toBeInTheDocument()
    expect(screen.getByText('TESORERIA')).toBeInTheDocument()
    // No hay campos editables en la sección de datos.
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
  })

  it('envía la contraseña actual, la nueva y la confirmación', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockImplementation((url: unknown) => {
      if (String(url).includes('/api/v1/perfil/password')) {
        return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }))
      }
      return Promise.resolve(new Response(JSON.stringify(perfilFake), { status: 200 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPerfil()

    await screen.findByText('María López')
    await user.type(screen.getByLabelText('Contraseña actual'), 'clave_vieja')
    await user.type(screen.getByLabelText('Nueva contraseña'), 'clave_nueva_1')
    await user.type(screen.getByLabelText('Confirmar nueva contraseña'), 'clave_nueva_1')
    await user.click(screen.getByRole('button', { name: /guardar contraseña/i }))

    await waitFor(() => {
      const llamada = fetchMock.mock.calls.find((c: unknown[]) =>
        String(c[0]).includes('/api/v1/perfil/password'),
      )
      expect(llamada).toBeTruthy()
      const opciones = (llamada as unknown as [string, RequestInit])[1]
      const cuerpo = JSON.parse(String(opciones.body))
      expect(cuerpo).toEqual({
        password_actual: 'clave_vieja',
        password_nueva: 'clave_nueva_1',
        password_confirmacion: 'clave_nueva_1',
      })
    })
    expect(await screen.findByText(/contraseña actualizada correctamente/i)).toBeInTheDocument()
  })
})
