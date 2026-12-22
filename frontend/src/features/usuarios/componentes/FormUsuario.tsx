import { useForm, type UseFormRegisterReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ErrorApi } from '../../../lib/api'
import type { UsuarioJunta } from '../../../lib/tipos'
import { CampoPassword } from '../../comun/CampoPassword'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { useCrearUsuario, useEditarUsuario, useRoles } from '../hooks'
import type { UsuarioCreado } from '../api'

function mensajeError(e: unknown): string {
  if (e instanceof ErrorApi) return e.message
  return 'No se pudo completar la operación. Intente de nuevo.'
}

function CampoRol({
  id,
  registro,
  error,
  rolesCargando,
  roles,
}: {
  id: string
  registro: UseFormRegisterReturn
  error?: string | undefined
  rolesCargando: boolean
  roles: { nombre: string }[]
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        Rol
      </label>
      <select
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={CLASE_INPUT}
        disabled={rolesCargando}
        {...registro}
      >
        <option value="">{rolesCargando ? 'Cargando roles…' : 'Seleccione un rol'}</option>
        {roles.map((r) => (
          <option key={r.nombre} value={r.nombre}>
            {r.nombre}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

const esquemaCrear = z.object({
  nombre_usuario: z
    .string()
    .trim()
    .min(3, 'Mínimo 3 caracteres')
    .regex(/^[A-Za-z0-9._-]+$/, 'Solo letras, números, punto, guion o guion bajo'),
  password: z
    .string()
    .optional()
    .refine((v) => !v || v.length >= 8, 'Mínimo 8 caracteres o déjela vacía para generarla'),
  rol: z.string().min(1, 'Seleccione un rol'),
})

type FormularioCrear = z.infer<typeof esquemaCrear>

/** Alta de usuario: si la contraseña se deja vacía, el backend la genera. */
export function FormCrearUsuario({ onExito }: { onExito: (r: UsuarioCreado) => void }) {
  const roles = useRoles()
  const crear = useCrearUsuario()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormularioCrear>({ resolver: zodResolver(esquemaCrear) })

  const alEnviar = async (datos: FormularioCrear) => {
    try {
      const r = await crear.mutateAsync({
        nombre_usuario: datos.nombre_usuario,
        rol: datos.rol,
        password: datos.password || undefined,
      })
      onExito(r)
    } catch (e) {
      setError('root', { message: mensajeError(e) })
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <div>
        <label htmlFor="nuevo-usuario" className="mb-1 block text-sm font-medium text-slate-700">
          Usuario
        </label>
        <input
          id="nuevo-usuario"
          type="text"
          autoComplete="off"
          aria-invalid={!!errors.nombre_usuario}
          aria-describedby={errors.nombre_usuario ? 'error-nuevo-usuario' : undefined}
          className={CLASE_INPUT}
          placeholder="p. ej. secretaria01"
          {...register('nombre_usuario')}
        />
        {errors.nombre_usuario && (
          <p id="error-nuevo-usuario" role="alert" className="mt-1 text-xs text-red-700">
            {errors.nombre_usuario.message}
          </p>
        )}
      </div>

      <CampoPassword
        id="nueva-password"
        etiqueta="Contraseña temporal"
        autoComplete="new-password"
        placeholder="Déjela vacía para generar una"
        error={errors.password?.message}
        registro={register('password')}
      />

      <CampoRol
        id="nuevo-rol"
        registro={register('rol')}
        error={errors.rol?.message}
        rolesCargando={roles.isLoading}
        roles={roles.data ?? []}
      />

      <AlertaError mensaje={errors.root?.message ?? null} />

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="submit" disabled={isSubmitting} className={CLASE_BOTON_PRIMARIO}>
          {isSubmitting ? 'Creando…' : 'Crear usuario'}
        </button>
      </div>
    </form>
  )
}

const esquemaEditar = z.object({
  rol: z.string().min(1, 'Seleccione un rol'),
  estado: z.enum(['ACTIVA', 'INACTIVA']),
})

type FormularioEditar = z.infer<typeof esquemaEditar>

/** Edición de rol y activación/desactivación de la membresía. */
export function FormEditarUsuario({
  usuario,
  onExito,
}: {
  usuario: UsuarioJunta
  onExito: () => void
}) {
  const roles = useRoles()
  const editar = useEditarUsuario()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormularioEditar>({
    resolver: zodResolver(esquemaEditar),
    defaultValues: { rol: usuario.rol, estado: usuario.estado as 'ACTIVA' | 'INACTIVA' },
  })

  const alEnviar = async (datos: FormularioEditar) => {
    try {
      await editar.mutateAsync({
        id: usuario.id_usuario,
        datos: { rol: datos.rol, estado: datos.estado },
      })
      onExito()
    } catch (e) {
      setError('root', { message: mensajeError(e) })
    }
  }

  return (
    <form onSubmit={handleSubmit(alEnviar)} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        Editando a <span className="font-medium text-slate-900">{usuario.nombre_usuario}</span>
      </p>

      <CampoRol
        id="editar-rol"
        registro={register('rol')}
        error={errors.rol?.message}
        rolesCargando={roles.isLoading}
        roles={roles.data ?? []}
      />

      <div>
        <label htmlFor="editar-estado" className="mb-1 block text-sm font-medium text-slate-700">
          Membresía en esta junta
        </label>
        <select id="editar-estado" className={CLASE_INPUT} {...register('estado')}>
          <option value="ACTIVA">Activa</option>
          <option value="INACTIVA">Inactiva (sin acceso a esta junta)</option>
        </select>
        {errors.estado && (
          <p role="alert" className="mt-1 text-xs text-red-700">
            {errors.estado.message}
          </p>
        )}
      </div>

      <AlertaError mensaje={errors.root?.message ?? null} />

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onExito} className={CLASE_BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button type="submit" disabled={isSubmitting} className={CLASE_BOTON_PRIMARIO}>
          {isSubmitting ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}
