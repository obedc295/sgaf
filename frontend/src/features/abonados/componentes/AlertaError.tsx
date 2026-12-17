/** Alerta de error de servidor mostrada dentro de los formularios. */

export function AlertaError({ mensaje }: { mensaje: string | null }) {
  if (!mensaje) return null
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {mensaje}
    </div>
  )
}
