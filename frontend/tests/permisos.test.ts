import { describe, expect, it } from 'vitest'
import { puede, seccionesPermitidas, SECCIONES } from '../src/lib/permisos'

describe('mapa menú → permisos (D-033)', () => {
  it('Inicio es visible con solo tener sesión', () => {
    expect(puede([], null)).toBe(true)
  })

  it('fiscalía no ve cobros ni egresos', () => {
    const fiscalia = ['ver_abonados_conexiones', 'ver_estado_cuenta', 'ver_informes', 'exportar_informes', 'gestionar_documentos']
    const rutas = seccionesPermitidas(fiscalia).map((s) => s.ruta)
    expect(rutas).toContain('/inicio')
    expect(rutas).toContain('/abonados')
    expect(rutas).toContain('/mora')
    expect(rutas).toContain('/informes')
    expect(rutas).toContain('/documentos')
    expect(rutas).not.toContain('/cobros')
    expect(rutas).not.toContain('/egresos')
    expect(rutas).not.toContain('/contabilidad')
    expect(rutas).not.toContain('/administracion')
  })

  it('administrador ve las 9 secciones', () => {
    const admin = [
      'ver_abonados_conexiones',
      'registrar_cobros',
      'ver_estado_cuenta',
      'gestionar_egresos',
      'gestionar_cierres',
      'ver_informes',
      'gestionar_documentos',
      'gestionar_usuarios',
    ]
    expect(seccionesPermitidas(admin)).toHaveLength(SECCIONES.length)
  })

  it('sin permisos solo ve Inicio', () => {
    expect(seccionesPermitidas([]).map((s) => s.ruta)).toEqual(['/inicio'])
  })

  it('puede exige el código exacto', () => {
    expect(puede(['ver_informes'], 'ver_informes')).toBe(true)
    expect(puede(['ver_informes'], 'gestionar_cierres')).toBe(false)
  })
})
