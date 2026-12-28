/** Contratos de la API del padrón (CU-02), espejo de los schemas del backend. */

export interface Persona {
  id_persona: number
  clave: string
  nombre_completo: string
  identidad: string | null
  telefono: string | null
}

export interface Conexion {
  id_pegue: number
  estado: string
  cortada: boolean
  ubicacion: string | null
  num_personas: number | null
  costo_conexion: string
  fecha_instalacion: string | null
  titular: Persona | null
}

export interface Lugar {
  id_lugar: number
  ubicacion: string
  tipo_lugar: string
  id_lugar_padre: number | null
  latitud: number | null
  longitud: number | null
}

export interface Titularidad {
  id_titularidad: number
  id_persona: number
  nombre_persona: string
  fecha_inicio: string
  fecha_fin: string | null
  motivo: string | null
}

export interface Corte {
  id_corte: number
  fecha_corte: string
  motivo: string | null
  fecha_reconexion: string | null
}

export interface TareaConexion {
  id_tarea: number
  descripcion: string
  valor_equivalente: string
  fecha: string
}

export interface ConexionDetalle {
  pegue: Conexion
  titularidades: Titularidad[]
  cortes: Corte[]
  tareas: TareaConexion[]
  saldo_conexion: string
}

export interface AbonadoFila {
  persona: Persona
  conexiones: Conexion[]
}

export interface TotalesPadron {
  personas: number
  conexiones: number
  activas: number
  cortadas: number
  sin_personas: number
}

export interface AbonadoListado {
  items: AbonadoFila[]
  total: number
  totales: TotalesPadron
}

export interface AbonadoDetalle {
  persona: Persona
  conexiones: Conexion[]
}

export interface PersonaListado {
  items: Persona[]
  total: number
}

export interface TotalesConexiones {
  conexiones: number
  activas: number
  cortadas: number
  sin_personas: number
}

export interface ListadoConexiones {
  items: Conexion[]
  total: number
  totales: TotalesConexiones
}

/** Filtros compartidos del listado (abonados y conexiones). */
export interface FiltrosPadron {
  q?: string
  estado?: string
  id_lugar?: number
  sin_personas?: boolean
  cortado?: boolean
  pagina?: number
  por_pagina?: number
}

export interface EstadoConexion {
  id_estado_pegue: number
  nombre: string
}

export interface RegularizacionHistorica {
  id: number
  id_pegue: number
  periodo_desde: string
  periodo_hasta: string
  referencia_documento: string
  fecha_documento: string
  motivo: string
  creado_por: number
  creado_en: string
  estado: 'ACTIVA' | 'ANULADA'
  anulado_por: number | null
  anulado_en: string | null
  motivo_anulacion: string | null
}

export interface RegularizacionHistoricaEntrada {
  periodo_desde: string
  periodo_hasta: string
  referencia_documento: string
  fecha_documento: string
  motivo: string
}
