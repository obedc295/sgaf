import { SeccionEnConstruccion } from './estados'
import type { SeccionMenu } from '../../lib/permisos'

/**
 * Vistas base de las secciones pendientes: muestran el título y un estado
 * vacío honesto indicando la fase que las implementará. Nunca inventan datos.
 */
export function VistaSeccion({ seccion }: { seccion: SeccionMenu }) {
  return <SeccionEnConstruccion titulo={seccion.titulo} fase={seccion.fase} />
}
