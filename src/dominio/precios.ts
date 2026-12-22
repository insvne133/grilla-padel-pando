// Mismas fórmulas que padel.precio_alquiler(). La pantalla las usa para anticipar el precio;
// el importe que vale es el que calcula y congela la base.
import { aMinutos, diaSemana } from './tiempo.ts'

export type Franja = 'valle' | 'pico'
export type Precio = { deporte: string; duracion: number; franja: Franja; precio: number }
export type ReglasPrecio = { precios: Precio[]; pico_desde: number; sena_pct: number; redondeo: number }

export const franjaDe = (fecha: string, hora: string, picoDesde: number): Franja =>
  diaSemana(fecha) >= 6 || aMinutos(hora) >= picoDesde * 60 ? 'pico' : 'valle'

export function calcularAlquiler(r: ReglasPrecio, a: { deporte: string; fecha: string; hora: string; duracion: number; jugadores: number }) {
  const franja = franjaDe(a.fecha, a.hora, r.pico_desde)
  const precio = r.precios.find((p) => p.deporte === a.deporte && p.duracion === a.duracion && p.franja === franja)?.precio
  if (precio === undefined || a.jugadores < 2 || a.jugadores > 4) return null
  const porJugador = Math.ceil(precio / a.jugadores / r.redondeo) * r.redondeo
  return { franja, precio, porJugador, diferencia: porJugador * a.jugadores - precio, sena: Math.round((precio * r.sena_pct) / 100) }
}

const formato = new Intl.NumberFormat('es-UY', { maximumFractionDigits: 2 })
export const plata = (n: number) => `${n < 0 ? '−' : ''}$${formato.format(Math.abs(n))}`
export const numero = (n: number) => formato.format(n)
