/**
 * Acceso HTTP a la verificación pública de recibos (D-086).
 *
 * Sin token ni junta: el destino es cualquier teléfono que escanea el QR
 * del papel. El código viaja en la URL (encodeURIComponent) y el cliente
 * `lib/api` solo aporta el manejo unificado de errores.
 */

import { api } from '../../lib/api'
import type { VerificacionRecibo } from './tipos'

export function verificarRecibo(codigo: string): Promise<VerificacionRecibo> {
  return api<VerificacionRecibo>(`/api/v1/verificar/${encodeURIComponent(codigo)}`)
}
