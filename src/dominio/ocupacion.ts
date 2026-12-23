import { diaSemana, fechaDe, tramoEnMinutos } from './tiempo.ts'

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

/** La escuela del sábado de 9 a 12 no se mueve ni se cancela. */
export function esIntocable(b: { tipo: string; inicio: string; fin: string }) {
  const { desde, hasta } = tramoEnMinutos(b)
  return b.tipo === 'escuela' && diaSemana(fechaDe(b.inicio)) === 6 && desde < 720 && hasta > 540
}

/** Dónde cae un bloque al soltarlo: media hora más cercana, siempre dentro del horario. */
export function mediaHora(minutos: number, duracion: number, apertura: number, cierre: number) {
  return Math.max(apertura * 60, Math.min(Math.round(minutos / 30) * 30, cierre * 60 - duracion))
}

/** Primer bloque que ya ocupa ese tramo. Solo orienta mientras se arrastra: quien decide es la base. */
export const chocaCon = <T extends { id: string; inicio: string; fin: string }>(bloques: T[], desde: number, hasta: number, menos?: string) =>
  bloques.find((b) => { const t = tramoEnMinutos(b); return b.id !== menos && t.desde < hasta && t.hasta > desde })

/** Busca sin distinguir mayúsculas ni tildes; todas las palabras tienen que estar. */
export function coincide(texto: string, busqueda: string) {
  const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const t = llano(texto)
  return llano(busqueda).split(/\s+/).every((x) => t.includes(x))
}
