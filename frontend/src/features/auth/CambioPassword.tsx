import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { api, ErrorApi } from '../../lib/api'
import { CampoPassword } from '../comun/CampoPassword'
import { EstadoCarga } from '../comun/estados'
import {
  CLASE_ALERTA_ERROR,
  CLASE_BOTON_PRIMARIO,
} from '../abonados/componentes/campos'
import { useAuth } from './AuthContext'

const esquema = z
  .object({
    actual: z.string().min(1, 'Ingrese su contraseña actual'),
    nueva: z.string().min(8, 'La nueva contraseña debe tener al menos 8 caracteres'),
    confirmacion: z.string().min(1, 'Confirme la nueva contraseña'),
  })
  .refine((d) => d.nueva === d.confirmacion, {
    message: 'La confirmación no coincide con la nueva contraseña',
    path: ['confirmacion'],
  })

type Formulario = z.infer<typeof esquema>

/**
 * Formulario de cambio de contraseña propio (Fase 14): valida la actual,
 * la nueva (mínimo 8) y la confirmación, y cierra las demás sesiones en el
 * servidor. Lo usan «Mi perfil» y el cambio obligatorio tras un reseteo.
 */
export function FormCambioPassword({ onExito }: { onExito: () => void }) {
  const { passwordCambiada } = useAuth()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Formulario>({ resolver: zodResolver(esquema) })

  const alEnviar = async (datos: Formulario) => {
    try {
      await api('/api/v1/perfil/password', {
        metodo: 'POST',
        cuerpo: {
          password_actual: datos.actual,
          password_nueva: datos.nueva,
          password_confirmacion: datos.confirmacion,
        },
      })
      passwordCambiada()
      onExito()
    } catch (e) {
      const mensaje =
        e instanceof ErrorApi ? e.message : 'No se pudo cambiar la contraseña. Intente de nuevo.'
      setError('root', { message: mensaje })
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <CampoPassword
        id="password-actual"
        etiqueta="Contraseña actual"
        autoComplete="current-password"
        error={errors.actual?.message}
        registro={register('actual')}
      />
      <CampoPassword
        id="password-nueva"
        etiqueta="Nueva contraseña"
        autoComplete="new-password"
        error={errors.nueva?.message}
        registro={register('nueva')}
      />
      <CampoPassword
        id="password-confirmacion"
        etiqueta="Confirmar nueva contraseña"
        autoComplete="new-password"
        error={errors.confirmacion?.message}
        registro={register('confirmacion')}
      />

      {errors.root && (
        <div role="alert" className={CLASE_ALERTA_ERROR}>
          {errors.root.message}
        </div>
      )}

      <button type="submit" disabled={isSubmitting} className={CLASE_BOTON_PRIMARIO}>
        {isSubmitting ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  )
}

/**
 * Pantalla de cambio obligatorio (Fase 14): el servidor responde 403 en
 * cualquier otra ruta mientras `debe_cambiar_password` esté activo.
 */
export function CambiarPasswordPage() {
  const { sesion, cargando, cambioPasswordPendiente } = useAuth()
  const navigate = useNavigate()

  if (!sesion) return <Navigate to="/login" replace />
  if (cargando && !cambioPasswordPendiente) return <EstadoCarga texto="Cargando sesión…" />
  if (!cambioPasswordPendiente) return <Navigate to="/inicio" replace />

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Cambie su contraseña</h1>
        <p className="mb-5 text-sm text-slate-500">
          Su contraseña es temporal. Defina una nueva para poder usar el sistema.
        </p>
        <FormCambioPassword onExito={() => navigate('/', { replace: true })} />
      </div>
    </main>
  )
}
