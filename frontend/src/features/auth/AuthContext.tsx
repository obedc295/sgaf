import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, ErrorApi } from '../../lib/api'
import { borrarSesion, guardarSesion, leerSesion } from '../../lib/sesion'
import type { JuntaInfo, LoginRespuesta, SesionInfo, SesionLocal } from '../../lib/tipos'

interface ResultadoLogin {
  ok: boolean
  /** true si hay varias juntas y debe mostrarse el selector. */
  variasJuntas: boolean
  mensaje?: string
}

interface AuthValor {
  sesion: SesionLocal | null
  junta: JuntaInfo | null
  /** true mientras se rehidrata la sesión o se cambia de junta. */
  cargando: boolean
  error: string | null
  login: (nombre: string, password: string) => Promise<ResultadoLogin>
  activarJunta: (juntaId: number) => Promise<void>
  salir: () => Promise<void>
  limpiarError: () => void
}

const AuthContext = createContext<AuthValor | null>(null)

function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) return e.message
  return 'No se pudo completar la operación. Intente de nuevo.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<SesionLocal | null>(() => leerSesion())
  const [junta, setJunta] = useState<JuntaInfo | null>(null)
  const [cargando, setCargando] = useState<boolean>(() => leerSesion() !== null)
  const [error, setError] = useState<string | null>(null)

  // Rehidrata la junta activa desde el servidor (la junta vive ahí, D-030).
  useEffect(() => {
    if (!sesion) return
    let vivo = true
    api<SesionInfo>('/api/v1/auth/sesion')
      .then((info) => {
        if (!vivo) return
        setJunta(info.junta)
        setCargando(false)
      })
      .catch(() => {
        if (!vivo) return
        borrarSesion()
        setSesion(null)
        setJunta(null)
        setCargando(false)
      })
    return () => {
      vivo = false
    }
  }, [sesion])

  // Sesión rechazada por el servidor (401): volver a login.
  useEffect(() => {
    const al401 = () => {
      setSesion(null)
      setJunta(null)
      setCargando(false)
    }
    window.addEventListener('sgaf:401', al401)
    return () => window.removeEventListener('sgaf:401', al401)
  }, [])

  const login = useCallback(async (nombre: string, password: string): Promise<ResultadoLogin> => {
    setError(null)
    setCargando(true)
    try {
      const r = await api<LoginRespuesta>('/api/v1/auth/login', {
        metodo: 'POST',
        cuerpo: { nombre_usuario: nombre, password },
      })
      let juntaActiva: JuntaInfo | null = null
      if (r.membresias.length === 1) {
        // Token explícito: la sesión todavía no está persistida.
        juntaActiva = await api<JuntaInfo>('/api/v1/auth/junta', {
          metodo: 'POST',
          cuerpo: { junta_id: r.membresias[0].junta_id },
          token: r.token,
        })
      }
      guardarSesion(r)
      setSesion(r)
      setJunta(juntaActiva)
      setCargando(false)
      return { ok: true, variasJuntas: r.membresias.length > 1 }
    } catch (e) {
      setCargando(false)
      setError(mensajeDeError(e))
      return { ok: false, variasJuntas: false }
    }
  }, [])

  const activarJunta = useCallback(async (juntaId: number) => {
    setError(null)
    setCargando(true)
    try {
      const info = await api<JuntaInfo>('/api/v1/auth/junta', {
        metodo: 'POST',
        cuerpo: { junta_id: juntaId },
      })
      setJunta(info)
      setCargando(false)
    } catch (e) {
      setCargando(false)
      setError(mensajeDeError(e))
      throw e
    }
  }, [])

  const salir = useCallback(async () => {
    try {
      await api('/api/v1/auth/logout', { metodo: 'POST' })
    } catch {
      // Si falla, la sesión local se borra de todos modos.
    }
    borrarSesion()
    setSesion(null)
    setJunta(null)
    setCargando(false)
    setError(null)
  }, [])

  const limpiarError = useCallback(() => setError(null), [])

  const valor = useMemo<AuthValor>(
    () => ({ sesion, junta, cargando, error, login, activarJunta, salir, limpiarError }),
    [sesion, junta, cargando, error, login, activarJunta, salir, limpiarError],
  )

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValor {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
