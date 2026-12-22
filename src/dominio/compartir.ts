import { fechaDe, fechaLarga, textoTramo } from './tiempo.ts'
import { plata } from './precios.ts'

type Turno = { inicio: string; fin: string }

export const enlaceWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`

export const textoInvitacion = (b: Turno & { cancha: string; precio_jugador: number | null }) =>
  `¡Hola! Reservé ${b.cancha} en Pando Padel Club el ${fechaLarga(fechaDe(b.inicio))} ${textoTramo(b)}.` +
  (b.precio_jugador ? ` Nos toca ${plata(b.precio_jugador)} por persona.` : '') + ' ¿Te sumás?'

const escapar = (t: string) => t.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n')
const sello = (momento: string) => momento.slice(0, 19).replace(/[-:]/g, '')

/** Calendario con hora de Montevideo. Uruguay no cambia la hora: el desfase es siempre −03. */
export function crearICS(bloques: (Turno & { id: string; nombre: string; cancha: string; nota?: string })[], generado = new Date()) {
  const lineas = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pando Padel Club//Grilla//ES', 'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE', 'TZID:America/Montevideo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'END:STANDARD', 'END:VTIMEZONE',
  ]
  for (const b of bloques) {
    lineas.push('BEGIN:VEVENT', `UID:${b.id}@pando-padel-club`, `DTSTAMP:${generado.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`,
      `DTSTART;TZID=America/Montevideo:${sello(b.inicio)}`, `DTEND;TZID=America/Montevideo:${sello(b.fin)}`,
      `SUMMARY:${escapar(`${b.nombre} · ${b.cancha}`)}`, 'LOCATION:Pando Padel Club', ...(b.nota ? [`DESCRIPTION:${escapar(b.nota)}`] : []), 'END:VEVENT')
  }
  return [...lineas, 'END:VCALENDAR', ''].join('\r\n')
}
