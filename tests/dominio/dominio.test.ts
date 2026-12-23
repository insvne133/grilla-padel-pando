import { describe, expect, it } from 'vitest'
import { crearEmisor, type Pedido, type Resultado } from '../../src/dominio/comandos.ts'
import { crearICS, enlaceWhatsApp, textoInvitacion } from '../../src/dominio/compartir.ts'
import { csvLiquidacion, resumirLiquidacion, type Ajuste, type ItemLiquidacion } from '../../src/dominio/liquidacion.ts'
import { chocaCon, coincide, esIntocable, mediaHora, porMomento, posicion, textoPorcentaje } from '../../src/dominio/ocupacion.ts'
import { calcularAlquiler, franjaDe, plata, type ReglasPrecio } from '../../src/dominio/precios.ts'
import { ahoraEnClub, diaSemana, horasDe, lunesDe, semanaDe, sumarDias, sumarMeses, textoTramo } from '../../src/dominio/tiempo.ts'

const reglas: ReglasPrecio = {
  pico_desde: 17, sena_pct: 30, redondeo: 10,
  precios: [
    { deporte: 'padel', duracion: 90, franja: 'valle', precio: 1600 }, { deporte: 'padel', duracion: 90, franja: 'pico', precio: 2200 },
    { deporte: 'padel', duracion: 60, franja: 'valle', precio: 1100 }, { deporte: 'padel', duracion: 60, franja: 'pico', precio: 1500 },
    { deporte: 'pickleball', duracion: 60, franja: 'valle', precio: 800 }, { deporte: 'pickleball', duracion: 60, franja: 'pico', precio: 1100 },
  ],
}

describe('Tiempo', () => {
  it('semana, meses y medianoche', () => {
    expect(lunesDe('2027-01-03')).toBe('2026-12-28')
    expect(semanaDe('2027-01-01')).toHaveLength(7)
    expect(diaSemana('2027-01-01')).toBe(5)
    expect(sumarDias('2027-02-28', 1)).toBe('2027-03-01')
    expect(sumarMeses('2027-01', -1)).toBe('2026-12')
    expect(textoTramo({ inicio: '2027-01-01T22:30:00', fin: '2027-01-02T00:00:00' })).toBe('de 22:30 a 24')
    expect(horasDe({ inicio: '2027-01-01T22:30:00', fin: '2027-01-02T00:00:00' })).toBe(1.5)
  })
  it('el reloj es el de Montevideo aunque el dispositivo esté en otra zona', () => {
    expect(ahoraEnClub(new Date('2027-01-01T01:30:00Z'))).toBe('2026-12-31T22:30:00')
  })
})

describe('Precio de alquiler', () => {
  it('franjas', () => {
    expect(franjaDe('2027-01-01', '16:30', 17)).toBe('valle')
    expect(franjaDe('2027-01-01', '17:00', 17)).toBe('pico')
    expect(franjaDe('2027-01-02', '09:00', 17)).toBe('pico')
  })
  it('los tres alquileres de control', () => {
    const c = (deporte: string, hora: string, duracion: number, jugadores: number) => calcularAlquiler(reglas, { deporte, fecha: '2027-01-01', hora, duracion, jugadores })
    expect(c('padel', '18:00', 90, 4)).toEqual({ franja: 'pico', precio: 2200, porJugador: 550, diferencia: 0, sena: 660 })
    expect(c('padel', '10:00', 90, 3)).toEqual({ franja: 'valle', precio: 1600, porJugador: 540, diferencia: 20, sena: 480 })
    expect(c('pickleball', '19:00', 60, 4)).toEqual({ franja: 'pico', precio: 1100, porJugador: 280, diferencia: 20, sena: 330 })
  })
  it('sin precio para esa duración o con jugadores fuera de rango no inventa un número', () => {
    expect(calcularAlquiler(reglas, { deporte: 'pickleball', fecha: '2027-01-01', hora: '10:00', duracion: 90, jugadores: 4 })).toBeNull()
    expect(calcularAlquiler(reglas, { deporte: 'padel', fecha: '2027-01-01', hora: '10:00', duracion: 60, jugadores: 5 })).toBeNull()
  })
  it('formato', () => { expect(plata(1600)).toBe('$1.600'); expect(plata(-480)).toBe('−$480') })
})

describe('Emisor de comandos', () => {
  const pedido: Pedido = { tipo: 'crear_alquiler', revision: null, datos: { cancha_id: 'C1' } }
  const armar = (transporte: (id: string) => Promise<Resultado>) => { let n = 0; const ids: string[] = []; return { ids, enviar: crearEmisor((id) => { ids.push(id); return transporte(id) }, () => `id-${++n}`) } }
  it('si se pierde la respuesta reintenta con el mismo id', async () => {
    let falla = true
    const e = armar(async () => { if (falla) { falla = false; throw new Error('sin conexión') } return { ok: true, mensaje: '' } })
    await expect(e.enviar(pedido)).rejects.toThrow()
    await e.enviar(pedido)
    expect(e.ids).toEqual(['id-1', 'id-1'])
  })
  it('con otros datos, o después de una respuesta, usa un id nuevo', async () => {
    const e = armar(async () => ({ ok: false, codigo: 'X', mensaje: '' }))
    await e.enviar(pedido); await e.enviar(pedido); await e.enviar({ ...pedido, datos: { cancha_id: 'C2' } })
    expect(e.ids).toEqual(['id-1', 'id-2', 'id-3'])
  })
})

const item = (x: Partial<ItemLiquidacion>): ItemLiquidacion => ({ bloque_id: 'b', numero: 1, inicio: '2026-11-03T21:00:00', fin: '2026-11-03T22:30:00', nombre: 'Avanzado', cancha_id: 'C2', personal_id: 'B', personal: 'Profesor B', tipo: 'clase', horas: 1.5, tarifa: 650, adicional_pct: 0, importe: 975, ...x })
const ajuste = (x: Partial<Ajuste>): Ajuste => ({ id: 'a', personal_id: 'B', personal: 'Profesor B', numero: 1, bloque_id: 'b', horas: 0.5, importe: 325, motivo: '=media hora', estado: 'Aplicado', revision: 2, creado: null, creado_en: '2026-12-05T11:00:00', decidio: null, decision: null, ...x })

describe('Liquidación', () => {
  const items = [item({}), item({ tipo: 'torneo', horas: 3, adicional_pct: 20, importe: 2340 }), item({ personal_id: 'A', personal: 'Profesor A', horas: 1, importe: 550.1 })]
  it('suma por profesor y solo cuenta ajustes aplicados', () => {
    const r = resumirLiquidacion(items, [ajuste({}), ajuste({ estado: 'Pendiente', importe: 9999 })])
    expect(r.filas.map((f) => [f.personal, f.horas, f.importe, f.ajuste, f.total])).toEqual([['Profesor A', 1, 550.1, 0, 550.1], ['Profesor B', 4.5, 3315, 325, 3640]])
    expect(r.total).toBe(4190.1)
  })
  it('el CSV concilia con el resumen y neutraliza fórmulas', () => {
    const filas = csvLiquidacion('2026-11', items, [ajuste({})]).slice(1).split('\r\n').map((f) => f.split(';'))
    const n = (t: string) => Number(t.replace(',', '.'))
    const detalle = filas.filter((f) => f[1] === 'bloque' || f[1] === 'ajuste')
    for (const col of [9, 12]) expect(detalle.reduce((s, f) => s + n(f[col]), 0)).toBeCloseTo(n(filas.at(-1)![col]), 2)
    expect(filas.at(-2)![1]).toBe('subtotal bloques'); expect(n(filas.at(-2)![12])).toBe(3865.1)
    expect(n(filas.at(-1)![12])).toBe(4190.1)
    expect(filas[4][6]).toBe("'=media hora")
  })
})

describe('Compartir y grilla', () => {
  it('invitación e .ics', () => {
    const t = textoInvitacion({ inicio: '2027-01-02T18:00:00', fin: '2027-01-02T19:30:00', cancha: 'Cancha 3', precio_jugador: 550 })
    expect(t).toBe('¡Hola! Reservé Cancha 3 en Pando Padel Club el sábado 2 de enero de 18 a 19:30. Nos toca $550 por persona. ¿Te sumás?')
    expect(decodeURIComponent(enlaceWhatsApp(t).split('text=')[1])).toBe(t)
    const ics = crearICS([{ id: 'x', inicio: '2027-01-01T22:30:00', fin: '2027-01-02T00:00:00', nombre: 'Avanzado, extra', cancha: 'Cancha 2' }], new Date('2026-12-29T18:00:00Z'))
    expect(ics).toContain('DTSTART;TZID=America/Montevideo:20270101T223000\r\nDTEND;TZID=America/Montevideo:20270102T000000')
    expect(ics).toContain('SUMMARY:Avanzado\\, extra · Cancha 2')
  })
  it('posición en la grilla, momentos del día y porcentaje sin datos', () => {
    expect(posicion({ inicio: '2027-01-01T08:30:00', fin: '2027-01-01T10:00:00' }, 8, 20)).toEqual({ top: 20, alto: 60 })
    expect(porMomento(['09:00', '19:30']).map((m) => m.nombre)).toEqual(['Mañana', 'Noche'])
    expect(textoPorcentaje(null)).toBe('Sin datos'); expect(textoPorcentaje(12.5)).toBe('12,5 %')
  })
  it('arrastrar cae en la media hora más cercana, dentro del horario, y avisa con qué choca', () => {
    expect(mediaHora(614, 90, 8, 24)).toBe(600); expect(mediaHora(616, 90, 8, 24)).toBe(630)
    expect(mediaHora(300, 60, 8, 24)).toBe(480); expect(mediaHora(1430, 90, 8, 24)).toBe(1350)
    const a = { id: 'a', inicio: '2027-01-01T10:00:00', fin: '2027-01-01T11:30:00' }
    expect(chocaCon([a], 660, 720)).toBe(a); expect(chocaCon([a], 690, 750)).toBeUndefined(); expect(chocaCon([a], 660, 720, 'a')).toBeUndefined()
  })
  it('la escuela del sábado de 9 a 12 no se arrastra, y el buscador ignora tildes', () => {
    expect(esIntocable({ tipo: 'escuela', inicio: '2027-01-02T09:00:00', fin: '2027-01-02T10:00:00' })).toBe(true)
    expect(esIntocable({ tipo: 'escuela', inicio: '2027-01-02T12:00:00', fin: '2027-01-02T13:00:00' })).toBe(false)
    expect(esIntocable({ tipo: 'clase', inicio: '2027-01-02T09:00:00', fin: '2027-01-02T10:00:00' })).toBe(false)
    expect(coincide('Iniciación adultos Profesor A', 'iniciacion prof')).toBe(true); expect(coincide('Alquiler Jugador 5', 'jugador 7')).toBe(false)
  })
})
