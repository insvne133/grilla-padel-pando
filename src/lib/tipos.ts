import type { Precio } from '../dominio/precios.ts'

export type Rol = 'direccion' | 'recepcion' | 'profesor' | 'jugador'
export type Perfil = { rol: Rol; nombre: string; personal_id: string | null; jugador_id: string | null }
export type TipoBloque = 'torneo' | 'escuela' | 'clase' | 'particular' | 'alquiler' | 'mantenimiento'
export type Cancha = { id: string; nombre: string; deporte: 'padel' | 'pickleball'; sector_id: string; estado: string }
export type Nivel = { id: string; nombre: string; tipo: 'clase' | 'escuela'; deporte: string; duracion: number; cupo: number; cuota: number }
export type Catalogo = {
  ahora: string; apertura: number; cierre: number; pico_desde: number; sena_pct: number; redondeo: number; cancelacion_horas: number; precio_particular: number
  canchas: Cancha[]; precios: Precio[]; niveles: Nivel[]
}
export type Bloque = {
  id: string; numero: number; tipo: TipoBloque; nombre: string; cancha_id: string; personal_id: string | null; personal: string | null; nivel_id: string | null
  grupo_id: string | null; torneo_id: string | null; tarea_id: string | null; jugador_id: string | null; jugador: string | null; jugadores: number | null
  inicio: string; fin: string; estado: string; franja: string | null; precio: number | null; precio_jugador: number | null; sena: number | null
  nota: string; revision: number; ocupa: boolean
}
export type Problema = { codigo: string; mensaje: string; bloque_id: string | null; desplazable?: boolean }
export type Grupo = {
  id: string; nombre: string; nivel_id: string; tipo: string; profesor: string; cancha: string; dias: number[]; hora: string; duracion: number
  cuota: number; cupo: number; inscriptos: number; en_espera: number; revision: number
}
export type Persona = { id: string; nombre: string; puesto: 'profesor' | 'cancha'; horas_max_dia: number; descanso_min: number; archivado: boolean; revision: number }
export type Jugador = { id: string; nombre: string }

export const NOMBRE_TIPO: Record<TipoBloque, string> = {
  torneo: 'Torneo', escuela: 'Escuela de menores', clase: 'Clase grupal', particular: 'Clase particular', alquiler: 'Alquiler', mantenimiento: 'Mantenimiento',
}
export const PRIORIDAD: Record<TipoBloque, number> = { torneo: 1, escuela: 2, clase: 3, particular: 4, alquiler: 5, mantenimiento: 6 }
export const NOMBRE_ROL: Record<Rol, string> = { direccion: 'Dirección', recepcion: 'Recepción', profesor: 'Profesor', jugador: 'Jugador' }
