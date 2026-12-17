import { Navigate, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from './AuthContext'
import { EstadoCarga } from '../comun/estados'
import { IconoGota } from '../../components/iconos'

const esquema = z.object({
  usuario: z.string().trim().min(1, 'Ingrese su usuario'),
  password: z.string().min(1, 'Ingrese su contraseña'),
})

type Formulario = z.infer<typeof esquema>

export function LoginPage() {
  const { sesion, junta, cargando, login, error } = useAuth()
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Formulario>({ resolver: zodResolver(esquema) })

  if (sesion && junta) return <Navigate to="/" replace />
  if (sesion && !cargando) return <Navigate to="/seleccionar-junta" replace />
  if (sesion && cargando) return <EstadoCarga texto="Cargando sesión…" />

  const alEnviar = async (datos: Formulario) => {
    const r = await login(datos.usuario, datos.password)
    if (r.ok) navigate(r.variasJuntas ? '/seleccionar-junta' : '/', { replace: true })
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-teal-700 text-white">
            <IconoGota className="size-7" />
          </span>
          <h1 className="text-xl font-semibold text-slate-900">SGAF</h1>
          <p className="text-sm text-slate-500">
            Sistema de gestión de agua potable — juntas administradoras
          </p>
        </div>

        <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
          <div>
            <label htmlFor="usuario" className="mb-1 block text-sm font-medium text-slate-700">
              Usuario
            </label>
            <input
              id="usuario"
              type="text"
              autoComplete="username"
              aria-invalid={!!errors.usuario}
              aria-describedby={errors.usuario ? 'error-usuario' : undefined}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              {...register('usuario')}
            />
            {errors.usuario && (
              <p id="error-usuario" role="alert" className="mt-1 text-xs text-red-700">
                {errors.usuario.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'error-password' : undefined}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              {...register('password')}
            />
            {errors.password && (
              <p id="error-password" role="alert" className="mt-1 text-xs text-red-700">
                {errors.password.message}
              </p>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'Iniciando sesión…' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </main>
  )
}
