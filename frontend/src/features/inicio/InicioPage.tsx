import { useAuth } from '../auth/AuthContext'
import { EstadoVacio } from '../comun/estados'

/** Inicio: contexto de la junta del usuario + resumen (datos en Fase 10). */
export function InicioPage() {
  const { sesion, junta } = useAuth()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Inicio</h1>
        <p className="mt-1 text-sm text-slate-600">
          Bienvenido, {sesion?.usuario.nombre_usuario}. Sesión activa en {junta?.nombre}.
        </p>
      </div>

      <section aria-labelledby="titulo-resumen" className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 id="titulo-resumen" className="text-sm font-semibold text-slate-700">
            Junta activa
          </h2>
          <p className="mt-2 text-lg font-medium text-slate-900">{junta?.nombre}</p>
          <p className="text-sm text-slate-500">
            {junta?.codigo} · Rol {junta?.rol} · {junta?.permisos.length} permisos
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-700">Resumen del mes</h2>
          <p className="mt-2 text-sm text-slate-500">
            Recaudación, egresos y mora del mes en curso.
          </p>
        </div>
      </section>

      <EstadoVacio
        titulo="Sin datos de resumen todavía"
        mensaje="El tablero con recaudación del mes, egresos y alertas se mostrará en la Fase 10 (dashboard e informes)."
      />
    </div>
  )
}
