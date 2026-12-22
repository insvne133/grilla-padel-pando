import { leer, rpc, supabase } from './api.ts'
import type { Bloque, Grupo, Jugador, Persona } from './tipos.ts'

export const traerAgenda = (desde: string, hasta: string) => rpc<Bloque[]>('padel_agenda_rango', { p_desde: desde, p_hasta: hasta })
export const traerGrupos = () => rpc<Grupo[]>('padel_grupos_publicos')
export const traerPersonal = () => leer<Persona[]>(supabase.from('padel_personal').select('id,nombre,puesto,horas_max_dia,descanso_min,archivado,revision').order('nombre'))
export const traerJugadores = async () => {
  const j = await leer<Jugador[]>(supabase.from('padel_jugadores').select('id,nombre').eq('archivado', false))
  return j.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
}
export type Tarea = { id: string; nombre: string; deporte: string | null; frecuencia_horas: number | null; frecuencia_dias: number | null; reinicia_uso: boolean }
export const traerTareas = () => leer<Tarea[]>(supabase.from('padel_tareas').select('*').order('reinicia_uso', { ascending: false }))
export type Evento = { id: number; tipo: string; efecto: string; motivo: string | null; instante: string; actor: string }
export const traerHistorial = (entidad: string, id: string) => rpc<Evento[]>('padel_historial', { p_entidad: entidad, p_id: id })
