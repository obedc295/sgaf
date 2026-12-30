import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import { api, ErrorApi } from '../../lib/api'
import { borrarSesion, guardarSesion, leerSesion } from '../../lib/sesion'
import type { JuntaInfo, LoginRespuesta, SesionInfo, SesionLocal } from '../../lib/tipos'

interface ResultadoLogin {
  ok: boolean
  /** true si hay varias juntas y debe mostrarse el selector. */
  variasJuntas: boolean
  /** true si aún debe cambiar la contraseña (obligatorio antes de usar el sistema). */
  cambioPassword?: boolean
  mensaje?: string
}

interface AuthValor {
  sesion: SesionLocal | null
  junta: JuntaInfo | null
  /** true mientras se rehidrata la sesión o se cambia de junta. */
  cargando: boolean
  error: string | null
  /** true si el servidor obliga a cambiar la contraseña (Fase 14). */
  cambioPasswordPendiente: boolean
  login: (nombre: string, password: string) => Promise<ResultadoLogin>
  activarJunta: (juntaId: number) => Promise<void>
  salir: () => Promise<void>
  limpiarError: () => void
  /** Marca el cambio de contraseña como cumplido (tras POST /perfil/password). */
  passwordCambiada: () => void
}

const AuthContext = createContext<AuthValor | null>(null)

function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) return e.message
  return 'No se pudo completar la operación. Intente de nuevo.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useContext(QueryClientContext)
  const [sesion, setSesion] = useState<SesionLocal | null>(() => leerSesion())
  const [junta, setJunta] = useState<JuntaInfo | null>(null)
  const [cargando, setCargando] = useState<boolean>(() => leerSesion() !== null)
  const [error, setError] = useState<string | null>(null)
  const [cambioPasswordPendiente, setCambioPasswordPendiente] = useState(false)

  const limpiarCache = useCallback(async () => {
    if (!queryClient) return
    await queryClient.cancelQueries()
    queryClient.clear()
  }, [queryClient])

  // Rehidrata la junta activa desde el servidor (la junta vive ahí, D-030).
  useEffect(() => {
    if (!sesion) return
    let vivo = true
    api<SesionInfo>('/api/v1/auth/sesion')
      .then((info) => {
        if (!vivo) return
        setJunta(info.junta)
        setCambioPasswordPendiente(info.debe_cambiar_password === true)
        setCargando(false)
      })
      .catch(() => {
        if (!vivo) return
        borrarSesion()
        void limpiarCache()
        setSesion(null)
        setJunta(null)
        setCambioPasswordPendiente(false)
        setCargando(false)
      })
    return () => {
      vivo = false
    }
  }, [sesion, limpiarCache])

  // Sesión rechazada por el servidor (401): volver a login y limpiar caché.
  useEffect(() => {
    const al401 = () => {
      void limpiarCache()
      setSesion(null)
      setJunta(null)
      setCambioPasswordPendiente(false)
      setCargando(false)
    }
    window.addEventListener('sgaf:401', al401)
    return () => window.removeEventListener('sgaf:401', al401)
  }, [limpiarCache])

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
      queryClient?.clear()
      guardarSesion(r)
      setSesion(r)
      setJunta(juntaActiva)
      setCambioPasswordPendiente(r.debe_cambiar_password === true)
      setCargando(false)
      return {
        ok: true,
        variasJuntas: r.membresias.length > 1,
        cambioPassword: r.debe_cambiar_password === true,
      }
    } catch (e) {
      setCargando(false)
      setError(mensajeDeError(e))
      return { ok: false, variasJuntas: false }
    }
  }, [queryClient])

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
    await limpiarCache()
    borrarSesion()
    setSesion(null)
    setJunta(null)
    setCambioPasswordPendiente(false)
    setCargando(false)
    setError(null)
  }, [limpiarCache])

  const limpiarError = useCallback(() => setError(null), [])

  const passwordCambiada = useCallback(() => setCambioPasswordPendiente(false), [])

  const valor = useMemo<AuthValor>(
    () => ({
      sesion,
      junta,
      cargando,
      error,
      cambioPasswordPendiente,
      login,
      activarJunta,
      salir,
      limpiarError,
      passwordCambiada,
    }),
    [
      sesion,
      junta,
      cargando,
      error,
      cambioPasswordPendiente,
      login,
      activarJunta,
      salir,
      limpiarError,
      passwordCambiada,
    ],
  )

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValor {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
