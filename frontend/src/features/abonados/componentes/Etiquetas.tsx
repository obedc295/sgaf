/** Etiquetas de estado del padrón (CU-02): estado de conexión y corte. */

const CHIP_BASE =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium'

export function EtiquetaEstado({ estado }: { estado: string }) {
  const activo = estado === 'ACTIVO'
  return (
    <span
      className={`${CHIP_BASE} ${
        activo
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-100 text-slate-600'
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${activo ? 'bg-emerald-500' : 'bg-slate-400'}`}
      />
      {activo ? 'Activa' : 'Inactiva'}
    </span>
  )
}

export function EtiquetaCorte({ cortada }: { cortada: boolean }) {
  if (!cortada) return null
  return (
    <span className={`${CHIP_BASE} border-red-200 bg-red-50 font-semibold text-red-700`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-red-500" />
      Cortada
    </span>
  )
}

/**
 * Muestra un único estado principal de conexión: si está cortada, `Cortada`
 * toma el protagonismo para evitar confundir al tesorero con `Activa` + `Cortada`.
 */
export function EtiquetaEstadoConexion({
  estado,
  cortada,
}: {
  estado: string
  cortada: boolean
}) {
  if (cortada) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <EtiquetaCorte cortada />
        {estado !== 'ACTIVO' && <EtiquetaEstado estado={estado} />}
      </span>
    )
  }
  return <EtiquetaEstado estado={estado} />
}

export function Etiqueta({ texto, tono = 'slate' }: { texto: string; tono?: 'slate' | 'teal' }) {
  const colores =
    tono === 'teal'
      ? 'border-teal-200 bg-teal-50 text-teal-700'
      : 'border-slate-200 bg-slate-100 text-slate-600'
  return <span className={`${CHIP_BASE} ${colores}`}>{texto}</span>
}
