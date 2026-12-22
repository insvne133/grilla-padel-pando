import { createClient } from '@supabase/supabase-js'
import type { Pedido, Resultado } from '../dominio/comandos.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const clave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const configurada = Boolean(url && clave)

export const supabase = createClient(url || 'http://sin-configurar.local', clave || 'sin-configurar', {
  auth: { storageKey: 'pando-padel:sesion', autoRefreshToken: configurada, persistSession: true },
})

export class ErrorDeRed extends Error {}
export class ErrorDePermiso extends Error {}

/** Para el recorrido de prueba: corta el próximo guardado antes de salir o justo después de que la base confirmó. */
export type Corte = 'antes' | 'despues' | null
let corte: Corte = null
export const programarCorte = (c: Corte) => { corte = c }
export const corteProgramado = () => corte

const interpretar = (e: { message?: string; code?: string }, estado: number) => {
  if (estado === 401) return new ErrorDePermiso('Tu sesión venció. Salí y volvé a ingresar.')
  if (e.code === '42501' || estado === 403) return new ErrorDePermiso(e.message || 'Tu rol no tiene permiso para esto.')
  if (e.code === '22023') return new Error(e.message)
  return new ErrorDeRed('No pudimos comunicarnos con la base.')
}

export async function rpc<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await supabase.rpc(nombre, args)
  if (error) throw interpretar(error, status)
  return data as T
}

export async function leer<T>(consulta: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status: number }>): Promise<T> {
  const { data, error, status } = await consulta
  if (error) throw interpretar(error, status)
  return data as T
}

export async function enviarComando(id: string, p: Pedido): Promise<Resultado> {
  const c = corte
  corte = null
  if (c === 'antes') throw new ErrorDeRed('Corte simulado antes de enviar.')
  const r = await rpc<Resultado>('padel_comando', { p_id: id, p_tipo: p.tipo, p_revision: p.revision, p_datos: p.datos })
  if (c === 'despues') throw new ErrorDeRed('Corte simulado después de confirmar.')
  return r
}
