import { describe, expect, it, vi } from 'vitest'
import { api, ErrorApi, EVENTO_401 } from '../src/lib/api'
import { guardarSesion, leerSesion, borrarSesion } from '../src/lib/sesion'

function respuesta(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('sesion (sessionStorage, D-031)', () => {
  it('guarda, lee y borra la sesión', () => {
    guardarSesion({
      token: 'abc',
      expira_en: '2026-12-16T20:00:00Z',
      usuario: { id_usuario: 1, nombre_usuario: 'tesoreria' },
      membresias: [],
    })
    expect(leerSesion()?.token).toBe('abc')
    borrarSesion()
    expect(leerSesion()).toBeNull()
  })

  it('devuelve null con JSON corrupto', () => {
    sessionStorage.setItem('sgaf_sesion', 'no-json')
    expect(leerSesion()).toBeNull()
  })
})

describe('cliente api', () => {
  it('envía Authorization Bearer cuando hay sesión', async () => {
    guardarSesion({
      token: 'tok-123',
      expira_en: '',
      usuario: { id_usuario: 1, nombre_usuario: 'u' },
      membresias: [],
    })
    const fetchMock = vi.fn().mockResolvedValue(respuesta(200, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const datos = await api<{ ok: boolean }>('/api/v1/salud')
    expect(datos.ok).toBe(true)
    const encabezados = fetchMock.mock.calls[0][1].headers as Record<string, string>
    expect(encabezados['Authorization']).toBe('Bearer tok-123')
  })

  it('envía Content-Type JSON solo con cuerpo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respuesta(200, {}))
    vi.stubGlobal('fetch', fetchMock)

    await api('/api/v1/auth/login', { metodo: 'POST', cuerpo: { nombre_usuario: 'a' } })
    const opciones = fetchMock.mock.calls[0][1] as RequestInit
    expect((opciones.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(opciones.body).toContain('nombre_usuario')
  })

  it('el token explícito tiene prioridad sobre la sesión (tras login)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(respuesta(200, {}))
    vi.stubGlobal('fetch', fetchMock)

    await api('/api/v1/auth/junta', { metodo: 'POST', cuerpo: { junta_id: 1 }, token: 'nuevo-tok' })
    const encabezados = fetchMock.mock.calls[0][1].headers as Record<string, string>
    expect(encabezados['Authorization']).toBe('Bearer nuevo-tok')
  })

  it('en 401 borra la sesión y emite EVENTO_401', async () => {
    guardarSesion({
      token: 'mal',
      expira_en: '',
      usuario: { id_usuario: 1, nombre_usuario: 'u' },
      membresias: [],
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta(401, { detail: 'Token inválido' })))
    const oyente = vi.fn()
    window.addEventListener(EVENTO_401, oyente)

    await expect(api('/api/v1/auth/sesion')).rejects.toThrow('Token inválido')
    expect(leerSesion()).toBeNull()
    expect(oyente).toHaveBeenCalledTimes(1)
    window.removeEventListener(EVENTO_401, oyente)
  })

  it('lanza ErrorApi con el detalle del servidor', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta(400, { detail: 'Datos inválidos' })))
    const error = await api('/api/v1/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ErrorApi)
    expect((error as ErrorApi).status).toBe(400)
    expect((error as ErrorApi).message).toBe('Datos inválidos')
  })

  it('sin red lanza ErrorApi con status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')))
    const error = await api('/api/v1/x').catch((e: unknown) => e)
    expect((error as ErrorApi).status).toBe(0)
    expect((error as ErrorApi).message).toContain('conectar')
  })
})
