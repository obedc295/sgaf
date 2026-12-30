import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from '../src/features/auth/AuthContext'
import { EVENTO_401 } from '../src/lib/api'
import { borrarSesion, guardarSesion } from '../src/lib/sesion'
import type { LoginRespuesta } from '../src/lib/tipos'

const sesionFake: LoginRespuesta = {
  token: 'tok-nuevo',
  expira_en: '2026-12-30T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'TESORERIA', estado: 'ACTIVA' },
  ],
}

function crearWrapper(cliente: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={cliente}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    )
  }
}

describe('AuthContext — limpieza de caché de TanStack Query', () => {
  beforeEach(() => {
    borrarSesion()
    vi.unstubAllGlobals()
  })

  it('cancela peticiones en vuelo y vacía la caché al hacer logout manual', async () => {
    guardarSesion(sesionFake)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: unknown) => {
        if (String(url).includes('/api/v1/auth/sesion')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                usuario: sesionFake.usuario,
                junta: {
                  junta_id: 1,
                  codigo: 'JG-001',
                  nombre: 'Junta Guadalajara',
                  rol: 'TESORERIA',
                  permisos: ['ver_informes'],
                },
                expira_en: sesionFake.expira_en,
              }),
              { status: 200 },
            ),
          )
        }
        return Promise.resolve(new Response(null, { status: 204 }))
      }),
    )

    const cliente = new QueryClient()
    cliente.setQueryData(['abonados'], [{ id: 1 }])
    const spyCancelar = vi.spyOn(cliente, 'cancelQueries')
    const spyLimpiar = vi.spyOn(cliente, 'clear')

    const { result } = renderHook(() => useAuth(), { wrapper: crearWrapper(cliente) })
    await waitFor(() => expect(result.current.junta?.junta_id).toBe(1))

    await act(async () => {
      await result.current.salir()
    })

    expect(spyCancelar).toHaveBeenCalledTimes(1)
    expect(spyLimpiar).toHaveBeenCalledTimes(1)
    expect(cliente.getQueryData(['abonados'])).toBeUndefined()
  })

  it('cancela peticiones en vuelo y vacía la caché ante evento sgaf:401', async () => {
    guardarSesion(sesionFake)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            usuario: sesionFake.usuario,
            junta: {
              junta_id: 1,
              codigo: 'JG-001',
              nombre: 'Junta Guadalajara',
              rol: 'TESORERIA',
              permisos: ['ver_informes'],
            },
            expira_en: sesionFake.expira_en,
          }),
          { status: 200 },
        ),
      ),
    )

    const cliente = new QueryClient()
    cliente.setQueryData(['control-mensual', 2026, 12], { saldo_final: '500.00' })
    const spyCancelar = vi.spyOn(cliente, 'cancelQueries')
    const spyLimpiar = vi.spyOn(cliente, 'clear')

    const { result } = renderHook(() => useAuth(), { wrapper: crearWrapper(cliente) })
    await waitFor(() => expect(result.current.junta?.junta_id).toBe(1))

    await act(async () => {
      window.dispatchEvent(new Event(EVENTO_401))
    })

    await waitFor(() => expect(cliente.getQueryData(['control-mensual', 2026, 12])).toBeUndefined())
    expect(spyCancelar).toHaveBeenCalledTimes(1)
    expect(spyLimpiar).toHaveBeenCalledTimes(1)
    expect(result.current.sesion).toBeNull()
  })

  it('limpia la caché al completar login exitoso antes de continuar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: unknown) => {
        if (String(url).includes('/api/v1/auth/login')) {
          return Promise.resolve(new Response(JSON.stringify(sesionFake), { status: 200 }))
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              junta_id: 1,
              codigo: 'JG-001',
              nombre: 'Junta Guadalajara',
              rol: 'TESORERIA',
              permisos: ['ver_informes'],
            }),
            { status: 200 },
          ),
        )
      }),
    )

    const cliente = new QueryClient()
    cliente.setQueryData(['datos-junta-anterior'], { secreto: true })
    const spyLimpiar = vi.spyOn(cliente, 'clear')

    const { result } = renderHook(() => useAuth(), { wrapper: crearWrapper(cliente) })

    let respuesta: { ok: boolean } | undefined
    await act(async () => {
      respuesta = await result.current.login('tesoreria', 'clave')
    })

    expect(respuesta?.ok).toBe(true)
    expect(spyLimpiar).toHaveBeenCalledTimes(1)
    expect(cliente.getQueryData(['datos-junta-anterior'])).toBeUndefined()
  })
})
