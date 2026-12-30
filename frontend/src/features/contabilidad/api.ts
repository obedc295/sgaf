/**
 * Acceso HTTP a contabilidad (CU-05 2d–2e): una función por endpoint.
 * Solo traduce parámetros a URLs y delega en el cliente `lib/api`; ningún
 * total viaja calculado por el navegador.
 */

import { api } from '../../lib/api'
import type {
  ControlMensual,
  CierreSalida,
  DatosCierre,
  DatosReapertura,
  EstadosMeses,
  ReaperturaSalida,
  SaldoInicial,
} from './tipos'

export function estadosMeses(anio: number): Promise<EstadosMeses> {
  return api<EstadosMeses>(`/api/v1/contabilidad/meses?anio=${anio}`)
}

export function controlMensual(anio: number, mes: number): Promise<ControlMensual> {
  return api<ControlMensual>(`/api/v1/contabilidad/control-mensual?anio=${anio}&mes=${mes}`)
}

export function establecerSaldoInicial(datos: SaldoInicial): Promise<ControlMensual> {
  return api<ControlMensual>('/api/v1/contabilidad/saldo-inicial', {
    metodo: 'POST',
    cuerpo: datos,
  })
}

export function cambiarInicioContable(datos: SaldoInicial): Promise<ControlMensual> {
  return api<ControlMensual>('/api/v1/contabilidad/inicio-contable', {
    metodo: 'PUT',
    cuerpo: datos,
  })
}

export function cerrarMes(datos: DatosCierre): Promise<CierreSalida> {
  return api<CierreSalida>('/api/v1/contabilidad/cierres', { metodo: 'POST', cuerpo: datos })
}

export function reabrirMes(datos: DatosReapertura): Promise<ReaperturaSalida> {
  return api<ReaperturaSalida>(`/api/v1/contabilidad/periodos/${datos.anio}/${datos.mes}/reabrir`, {
    metodo: 'POST',
    cuerpo: { motivo: datos.motivo },
  })
}
