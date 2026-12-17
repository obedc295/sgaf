import { describe, expect, it } from 'vitest'
import {
  aPayloadAlta,
  aPayloadConexionEdicion,
  esquemaAltaAbonado,
  esquemaConexionEdicion,
  esquemaTitular,
} from '../src/features/abonados/esquemas'

const baseAlta = {
  nombre_completo: 'María López',
  identidad: '0801199001234',
  telefono: '',
  num_personas: '3',
  costo_conexion: '1500',
  fecha_instalacion: '2026-01-15',
  modoLugar: 'existente' as const,
  id_lugar: '5',
  ubicacion_lugar: '',
  padre_lugar: '',
}

describe('esquemas del padrón (CU-02)', () => {
  it('el alta válida pasa la validación', () => {
    expect(esquemaAltaAbonado.safeParse(baseAlta).success).toBe(true)
  })

  it('exige el nombre completo', () => {
    const r = esquemaAltaAbonado.safeParse({ ...baseAlta, nombre_completo: '  ' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].message).toContain('nombre completo')
  })

  it('rechaza personas no numéricas o menores a uno', () => {
    expect(esquemaAltaAbonado.safeParse({ ...baseAlta, num_personas: 'x' }).success).toBe(false)
    expect(esquemaAltaAbonado.safeParse({ ...baseAlta, num_personas: '0' }).success).toBe(false)
    expect(esquemaAltaAbonado.safeParse({ ...baseAlta, num_personas: '' }).success).toBe(true)
  })

  it('exige lugar existente o lugar nuevo con ubicación', () => {
    const sinLugar = esquemaAltaAbonado.safeParse({ ...baseAlta, id_lugar: '' })
    expect(sinLugar.success).toBe(false)

    const nuevoSinUbicacion = esquemaAltaAbonado.safeParse({
      ...baseAlta,
      modoLugar: 'nuevo',
      id_lugar: '',
      ubicacion_lugar: ' ',
    })
    expect(nuevoSinUbicacion.success).toBe(false)

    const nuevoOk = esquemaAltaAbonado.safeParse({
      ...baseAlta,
      modoLugar: 'nuevo',
      id_lugar: '',
      ubicacion_lugar: 'Sector Nueva',
    })
    expect(nuevoOk.success).toBe(true)
  })

  it('aPayloadAlta convierte números y lugar al contrato de la API', () => {
    const payload = aPayloadAlta({ ...baseAlta, num_personas: '', costo_conexion: '' })
    expect(payload['num_personas']).toBeNull()
    expect(payload['costo_conexion']).toBe('0')
    expect(payload['id_lugar']).toBe(5)
    expect(payload['lugar_nuevo']).toBeUndefined()

    const conLugarNuevo = aPayloadAlta({
      ...baseAlta,
      modoLugar: 'nuevo',
      id_lugar: '',
      ubicacion_lugar: 'Sector Nuevo',
      padre_lugar: '7',
    })
    expect(conLugarNuevo['id_lugar']).toBeNull()
    expect(conLugarNuevo['lugar_nuevo']).toEqual({
      ubicacion: 'Sector Nuevo',
      id_lugar_padre: 7,
    })
  })

  it('la edición de conexión permite dejar el lugar sin cambios', () => {
    const datos = {
      num_personas: '4',
      costo_conexion: '',
      estado: 'ACTIVO',
      confirmar: false,
      modoLugar: 'existente' as const,
      id_lugar: '',
      ubicacion_lugar: '',
      padre_lugar: '',
    }
    expect(esquemaConexionEdicion.safeParse(datos).success).toBe(true)
    const payload = aPayloadConexionEdicion(datos)
    expect(payload['id_lugar']).toBeUndefined()
    expect(payload['lugar_nuevo']).toBeUndefined()
    expect(payload['num_personas']).toBe(4)
    expect(payload['costo_conexion']).toBeUndefined()
  })

  it('el cambio de titular exige persona, fecha y motivo', () => {
    expect(esquemaTitular.safeParse({ id_persona: 0, fecha: '2026-01-01', motivo: '' }).success).toBe(
      false,
    )
    expect(
      esquemaTitular.safeParse({ id_persona: 9, fecha: '2026-01-01', motivo: 'Venta' }).success,
    ).toBe(true)
  })
})
