import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Perfil } from '../../lib/tipos'
import { EstadoCarga, EstadoError } from '../comun/estados'
import { FormCambioPassword } from '../auth/CambioPassword'

/**
 * Mi perfil (Fase 14): datos de la cuenta en solo lectura (nombre, usuario,
 * junta y rol) y cambio de la propia contraseña con validación de la actual.
 */
export function PerfilPage() {
  const [exito, setExito] = useState(false)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['perfil'],
    queryFn: () => api<Perfil>('/api/v1/perfil'),
  })

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Mi perfil</h1>

      {isLoading && <EstadoCarga texto="Cargando perfil…" />}
      {error && (
        <EstadoError
          mensaje="No se pudo cargar su perfil. Intente de nuevo."
          onReintentar={() => void refetch()}
        />
      )}

      {data && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          <section
            aria-label="Datos de la cuenta"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="mb-4 text-base font-semibold text-slate-900">Datos de la cuenta</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-slate-500">Nombre</dt>
                <dd className="font-medium text-slate-900">{data.nombre || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Usuario</dt>
                <dd className="font-medium text-slate-900">{data.nombre_usuario}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Junta</dt>
                <dd className="font-medium text-slate-900">
                  {data.junta ? `${data.junta} (${data.codigo_junta})` : 'Sin junta activa'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Rol</dt>
                <dd className="font-medium text-slate-900">{data.rol || '—'}</dd>
              </div>
            </dl>
          </section>

          <section
            aria-label="Cambiar contraseña"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="mb-1 text-base font-semibold text-slate-900">Cambiar contraseña</h2>
            <p className="mb-4 text-sm text-slate-500">
              Al guardar, se cierran las demás sesiones abiertas con su usuario.
            </p>
            {exito ? (
              <output className="block rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
                Contraseña actualizada correctamente.
              </output>
            ) : (
              <FormCambioPassword onExito={() => setExito(true)} />
            )}
          </section>
        </div>
      )}
    </div>
  )
}
