import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { EstadoCarga, EstadoError } from '../comun/estados'

/**
 * Selector de junta: solo se muestra si el usuario pertenece a varias
 * (con una sola, el login la activa solo). La elección se guarda en el
 * servidor (D-030), no en el navegador.
 */
export function SelectorJuntaPage() {
  const { sesion, junta, cargando, error, activarJunta, cambioPasswordPendiente } = useAuth()
  const navigate = useNavigate()

  if (!sesion) return <Navigate to="/login" replace />
  // Contraseña temporal sin cambiar: primero se define la definitiva.
  if (cambioPasswordPendiente) return <Navigate to="/cambiar-password" replace />
  if (junta && !cargando) return <Navigate to="/inicio" replace />

  const elegir = async (juntaId: number) => {
    try {
      await activarJunta(juntaId)
      navigate('/', { replace: true })
    } catch {
      // El error ya quedó en el contexto y se muestra abajo.
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Seleccione su junta</h1>
        <p className="mb-5 text-sm text-slate-500">
          Su cuenta ({sesion.usuario.nombre_usuario}) pertenece a más de una junta. Elija con cuál
          desea trabajar hoy.
        </p>

        {cargando && <EstadoCarga texto="Activando junta…" />}
        {error && <EstadoError mensaje={error} />}

        {!cargando && (
          <ul className="flex flex-col gap-3">
            {sesion.membresias.map((m) => (
              <li key={m.junta_id}>
                <button
                  type="button"
                  onClick={() => void elegir(m.junta_id)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:border-teal-600 hover:bg-teal-50"
                >
                  <span className="block font-medium text-slate-900">{m.nombre}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">
                    {m.codigo} · Rol: {m.rol}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
