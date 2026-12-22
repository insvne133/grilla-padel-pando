import { tramoEnMinutos } from './tiempo.ts'

/** Agrupa horarios libres consecutivos para mostrarlos en una sola columna: mañana, tarde y noche. */
export function porMomento(horas: string[]) {
  const de = (desde: number, hasta: number) => horas.filter((h) => Number(h.slice(0, 2)) >= desde && Number(h.slice(0, 2)) < hasta)
  return [{ nombre: 'Mañana', horas: de(0, 12) }, { nombre: 'Tarde', horas: de(12, 18) }, { nombre: 'Noche', horas: de(18, 24) }].filter((m) => m.horas.length)
}

/** Porcentaje legible: sin datos aplicables no hay porcentaje, y nunca se muestra 0 % en su lugar. */
export const textoPorcentaje = (pct: number | null) => (pct === null ? 'Sin datos' : `${String(pct).replace('.', ',')} %`)

/** Filas de media hora que ocupa un bloque dentro de la grilla. */
export function posicion(b: { inicio: string; fin: string }, apertura: number, altoMedia: number) {
  const { desde, hasta } = tramoEnMinutos(b)
  return { top: ((desde - apertura * 60) / 30) * altoMedia, alto: ((hasta - desde) / 30) * altoMedia }
}
