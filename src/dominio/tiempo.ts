// Fechas y horas del club: texto en hora local de Montevideo ("2027-01-01T21:00:00").
// Se operan como texto y minutos para que la zona horaria del dispositivo no corra ningún turno.

export const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
export const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

export const fechaDe = (momento: string) => momento.slice(0, 10)
export const horaDe = (momento: string) => momento.slice(11, 16)

/** Minutos desde la medianoche. */
export const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
export const deMinutos = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

const utc = (fecha: string) => new Date(`${fecha}T00:00:00Z`)
export const sumarDias = (fecha: string, dias: number) => new Date(utc(fecha).getTime() + dias * 86_400_000).toISOString().slice(0, 10)
/** 1 lunes … 7 domingo */
export const diaSemana = (fecha: string) => utc(fecha).getUTCDay() || 7
export const lunesDe = (fecha: string) => sumarDias(fecha, 1 - diaSemana(fecha))
export const semanaDe = (fecha: string) => Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(fecha), i))

/** Inicio y fin en minutos del día de inicio. La medianoche del cierre es 1440. */
export function tramoEnMinutos(b: { inicio: string; fin: string }) {
  const desde = aMinutos(horaDe(b.inicio))
  const hasta = aMinutos(horaDe(b.fin)) + (fechaDe(b.fin) === fechaDe(b.inicio) ? 0 : 1440)
  return { desde, hasta }
}
export const horasDe = (b: { inicio: string; fin: string }) => {
  const { desde, hasta } = tramoEnMinutos(b)
  return (hasta - desde) / 60
}

/** 21 · 22:30 · 24 */
export const horaCorta = (m: number) => (m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : String(m / 60))
export const textoTramo = (b: { inicio: string; fin: string }) => {
  const { desde, hasta } = tramoEnMinutos(b)
  return `de ${horaCorta(desde)} a ${horaCorta(hasta)}`
}
const dm = (fecha: string) => `${Number(fecha.slice(8, 10))}/${Number(fecha.slice(5, 7))}`
export const fechaCorta = (fecha: string) => `${DIAS_CORTOS[diaSemana(fecha) - 1]} ${dm(fecha)}`
export const fechaLarga = (fecha: string) => `${DIAS[diaSemana(fecha) - 1]} ${Number(fecha.slice(8, 10))} de ${MESES[Number(fecha.slice(5, 7)) - 1]}`
export const nombrePeriodo = (periodo: string) => `${MESES[Number(periodo.slice(5, 7)) - 1]} de ${periodo.slice(0, 4)}`
export const momentoCorto = (momento: string) => `${fechaCorta(fechaDe(momento))}, ${horaDe(momento)}`
export const sumarMeses = (periodo: string, n: number) => {
  const total = Number(periodo.slice(0, 4)) * 12 + Number(periodo.slice(5, 7)) - 1 + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
/** Ahora en Montevideo, en el mismo formato que usa la base. */
export const ahoraEnClub = (reloj = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Montevideo', dateStyle: 'short', timeStyle: 'medium' }).format(reloj).replace(' ', 'T')
