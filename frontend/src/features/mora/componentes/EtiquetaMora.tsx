/** Etiquetas de estado de mora (CU-04): siempre texto, nunca solo color. */

import type { EstadoMora } from '../tipos'

const CHIP_BASE =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium'

const ETIQUETAS: Record<EstadoMora, { texto: string; clases: string; punto: string }> = {
  MOROSO: {
    texto: 'Moroso',
    clases: 'border-amber-200 bg-amber-50 text-amber-800',
    punto: 'bg-amber-500',
  },
  AL_DIA: {
    texto: 'Al día',
    clases: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    punto: 'bg-emerald-500',
  },
  CORTADA: {
    texto: 'Cortada',
    clases: 'border-red-200 bg-red-50 text-red-700',
    punto: 'bg-red-500',
  },
}

export function EtiquetaMora({ estado }: { estado: EstadoMora }) {
  const e = ETIQUETAS[estado] ?? ETIQUETAS.AL_DIA
  return (
    <span className={`${CHIP_BASE} ${e.clases}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${e.punto}`} />
      {e.texto}
    </span>
  )
}
