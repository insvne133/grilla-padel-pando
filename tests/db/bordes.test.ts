import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, como, conectar, foto, sembrar, uno, RELOJ, VIERNES } from './ayuda'

let c: pg.Client
let J1: string
const DIA = '2027-01-29'
beforeAll(async () => { c = await conectar() })
afterAll(async () => { await c.end() })
beforeEach(async () => {
  await sembrar(); await mover(RELOJ)
  J1 = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 1'`)).id
})
const mover = async (reloj: string) => uno(c, `set padel.reloj = '${reloj}'`)
const agenda = async () => (await uno(c, 'select revision from padel_agenda')).revision as number
const cancha = async (id: string) => (await uno(c, 'select revision from padel_canchas where id = $1', [id])).revision as number
const ficha = async (id: string) => (await uno(c, 'select revision from padel_personal where id = $1', [id])).revision as number
const alquiler = (x: object = {}) => ({ cancha_id: 'C4', jugador_id: J1, jugadores: 4, fecha: DIA, hora: '10:00', duracion: 60, ...x })
const particular = (x: object = {}) => ({ tipo: 'particular', cancha_id: 'C4', personal_id: 'B', nivel_id: 'intermedio', jugador_id: J1, jugadores: 1, fecha: DIA, hora: '10:00', duracion: 60, ...x })
const excepcion = (id: string) => uno(c, 'select id, estado, causa, cambios is not null as cambios from padel_excepciones where bloque_id = $1', [id])

describe('Bordes de cancha y profesor', () => {
  it('una pausa más corta que el descanso no corta la cuenta de horas seguidas', async () => {
    await comando(c, 'direccion', 'guardar_personal', await ficha('B'), { personal_id: 'B', nombre: 'Profesor B', tarifa_hora: 650, horas_max_dia: 7, descanso_min: 60, niveles: ['intermedio', 'avanzado'], sectores: ['A', 'B'] })
    for (const hora of ['10:00', '11:00', '12:30']) expect((await comando(c, 'recepcion', 'crear_bloque', null, particular({ hora }))).ok).toBe(true)
    expect((await comando(c, 'recepcion', 'crear_bloque', null, particular({ hora: '13:30' }))).codigo).toBe('DESCANSO_MINIMO')
    expect((await comando(c, 'recepcion', 'crear_bloque', null, particular({ hora: '14:30' }))).ok).toBe(true)
  })
  it('un mantenimiento que nadie registró no libera la cancha', async () => {
    const m = await uno(c, `select id, fin from padel_bloques where cancha_id = 'C3' and tipo = 'mantenimiento' order by inicio limit 1`)
    await uno(c, `update padel_uso set horas = horas + 3 where cancha_id = 'C3' and tipo = 'inicial'`)
    await uno(c, `update padel_canchas set umbral_horas = 58 where id = 'C3'`)
    await mover('2026-12-30 09:00') // el cepillado era de 8 a 9
    expect(m).toBeTruthy()
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ cancha_id: 'C3', fecha: '2026-12-30', hora: '11:00' }))).codigo).toBe('MANTENIMIENTO_VENCIDO')
  })
  it('un alquiler de pádel no se puede pasar a pickleball', async () => {
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
    const p = await comando(c, 'recepcion', 'crear_plan', null, { nombre: 'Cambio', motivo: 'Probando otro deporte', cambios: [{ operacion: 'mover', bloque_id: r.id, datos: { fecha: DIA, hora: '10:00', cancha_id: 'P1' } }] })
    expect((await comando(c, 'direccion', 'aplicar_plan', await agenda(), { plan_id: p.id, motivo: 'De acuerdo' })).codigo).toBe('DEPORTE_INCOMPATIBLE')
  })
  it('una propuesta común no puede colarse con prioridad de torneo', async () => {
    const t = await uno(c, `select id from padel_torneos where nombre = 'Torneo de enero'`); const f = await foto(c)
    const r = await comando(c, 'recepcion', 'crear_plan', null, { nombre: 'Colado', motivo: 'Probando prioridad', cambios: [{ operacion: 'crear', datos: { tipo: 'torneo', torneo_id: t.id, cancha_id: 'C4', fecha: DIA, hora: '10:00', duracion: 60 } }] })
    expect(r.codigo).toBe('TIPO_INVALIDO'); expect(await foto(c)).toEqual(f)
  })
  it('quitarle a un profesor un nivel que tiene agendado se rechaza sin tocar la ficha', async () => {
    const f = await foto(c); const niveles = () => uno(c, `select count(*)::int n from padel_personal_niveles where personal_id = 'B'`)
    const r = await comando(c, 'direccion', 'guardar_personal', await ficha('B'), { personal_id: 'B', nombre: 'Profesor B', tarifa_hora: 650, horas_max_dia: 7, descanso_min: 30, niveles: ['intermedio'], sectores: ['A', 'B'] })
    expect(r.codigo).toBe('PERSONAL_CON_BLOQUES'); expect(r.mensaje).toContain('Avanzado')
    expect((await niveles()).n).toBe(2); expect(await foto(c)).toEqual(f)
  })
})

describe('Bordes de excepciones', () => {
  it('cambiar el profesor avisa al nuevo y al anterior y guarda el motivo', async () => {
    const r = await comando(c, 'recepcion', 'crear_bloque', null, particular())
    const s = await comando(c, 'recepcion', 'asignar_personal', 1, { bloque_id: r.id, personal_id: 'A', motivo: 'Lo pidió el alumno' })
    expect(s.ok).toBe(true)
    const a = (await c.query(`select coalesce(personal_id, 'alumno') quien, texto from padel_avisos where bloque_id = $1 order by coalesce(personal_id, 'alumno') collate "C"`, [r.id])).rows
    expect(a.map((x) => x.quien)).toEqual(['A', 'B', 'alumno'])
    expect(a[0].texto).toContain('queda a cargo de Profesor A'); expect(a[1].texto).toContain('ya no está a tu cargo')
    expect((await uno(c, `select motivo, antes->>'personal' a, despues->>'personal' d from padel_eventos where entidad_id = $1 and tipo = 'personal asignado'`, [r.id]))).toEqual({ motivo: 'Lo pidió el alumno', a: 'B', d: 'A' })
  })
  it('lo que está en la bandeja lo decide dirección, y queda con cambios y evento', async () => {
    const b = await uno(c, `select id, revision from padel_bloques where estado = 'Desplazada'`)
    expect((await comando(c, 'recepcion', 'cancelar', b.revision, { bloque_id: b.id, motivo: 'Lo pidió por teléfono' })).codigo).toBe('EXCEPCION_ABIERTA')
    expect((await comando(c, 'coordinacion', 'cancelar', b.revision, { bloque_id: b.id, motivo: 'Lo pidió por teléfono' })).ok).toBe(true)
    const e = await excepcion(b.id)
    expect(e).toMatchObject({ estado: 'Resuelta', cambios: true })
    expect((await uno(c, `select motivo from padel_eventos where entidad = 'excepcion' and entidad_id = $1`, [e.id])).motivo).toBe('Lo pidió por teléfono')
  })
  it('anular una ausencia cierra las excepciones que había abierto', async () => {
    await comando(c, 'direccion', 'guardar_ausencia', await ficha('B'), { personal_id: 'B', desde: VIERNES, hasta: VIERNES, motivo: 'Viaje personal' })
    const b = await uno(c, `select id from padel_bloques where personal_id = 'B' and inicio::date = '${VIERNES}'`)
    expect(await excepcion(b.id)).toMatchObject({ estado: 'Abierta', causa: 'ausencia' })
    const a = await uno(c, `select id from padel_ausencias where personal_id = 'B' and not anulada`)
    expect((await comando(c, 'direccion', 'anular_ausencia', null, { ausencia_id: a.id })).ok).toBe(true)
    expect((await excepcion(b.id)).estado).toBe('Resuelta')
  })
  it('cerrar una cancha abre una excepción por cada bloque y reabrirla las cierra', async () => {
    const n = async (e: string) => (await uno(c, `select count(*)::int n from padel_excepciones x join padel_bloques b on b.id = x.bloque_id where b.cancha_id = 'C2' and x.estado = $1`, [e])).n
    const total = (await uno(c, `select count(*)::int n from padel_bloques where cancha_id = 'C2' and estado in ('Pendiente','Confirmada') and inicio > padel.ahora()`)).n
    expect(total).toBeGreaterThan(20)
    const r = await comando(c, 'direccion', 'guardar_cancha', await cancha('C2'), { cancha_id: 'C2', umbral_horas: 60, estado: 'Cerrada', motivo: 'Se rompió un vidrio' })
    expect(r.mensaje).toContain(`Hay ${total} bloques`); expect(await n('Abierta')).toBe(total)
    expect((await comando(c, 'direccion', 'guardar_cancha', await cancha('C2'), { cancha_id: 'C2', umbral_horas: 60, estado: 'Habilitada', motivo: 'Vidrio cambiado' })).ok).toBe(true)
    expect(await n('Abierta')).toBe(0); expect(await n('Resuelta')).toBe(total)
  })
})

describe('Bordes de cierre y correcciones', () => {
  it('no se cierra un mes con un alquiler Desplazado sin resolver', async () => {
    await uno(c, `update padel_bloques set estado_previo = 'Confirmada', estado = 'Desplazada' where id = (select id from padel_bloques where tipo = 'clase' and to_char(inicio, 'YYYY-MM') = '2026-11' order by inicio limit 1)`)
    const r = await comando(c, 'direccion', 'cerrar_mes', null, { periodo: '2026-11' })
    expect(r.codigo).toBe('BLOQUES_SIN_CERRAR'); expect(r.mensaje).toContain('Queda 1 bloque de ese mes')
  })
  it('un ajuste solo se vincula a un bloque de esa persona y ese mes', async () => {
    const b = await uno(c, `select bloque_id id from padel_horas where periodo = '2026-10' and personal_id = 'B' limit 1`)
    const aj = { periodo: '2026-10', bloque_id: b.id, importe: 100, horas: 0, motivo: 'Diferencia de redondeo' }
    expect((await comando(c, 'direccion', 'crear_ajuste', null, { ...aj, personal_id: 'A' })).codigo).toBe('DATOS_INVALIDOS')
    expect((await comando(c, 'direccion', 'crear_ajuste', null, { ...aj, personal_id: 'B' })).ok).toBe(true)
  })
  it('corregir la asistencia guarda cómo estaba', async () => {
    const b = await uno(c, `select b.id, b.revision, b.grupo_id from padel_bloques b where tipo = 'clase' and estado = 'Dictada' and to_char(inicio, 'YYYY-MM') = '2026-12' limit 1`)
    const al = (await c.query(`select jugador_id from padel_inscripciones where grupo_id = $1 and estado = 'Inscripto'`, [b.grupo_id])).rows
    expect((await comando(c, 'direccion', 'asistencia', b.revision, { bloque_id: b.id, presentes: Object.fromEntries(al.map((x) => [x.jugador_id, false])) })).ok).toBe(true)
    const e = await uno(c, `select antes is not null antes, motivo from padel_eventos where entidad_id = $1 and tipo = 'asistencia'`, [b.id])
    expect(e).toEqual({ antes: true, motivo: 'Corrección de la lista' })
  })
  it('los mensajes concuerdan en singular', async () => {
    await uno(c, `update padel_grupos set cupo = 5 where nombre = 'Intermedio'`)
    const g = await uno(c, `select id, revision from padel_grupos where nombre = 'Intermedio'`)
    await como(c, null)
    expect((await comando(c, 'jugador2', 'inscribir', g.revision, { grupo_id: g.id })).mensaje).toContain('Queda 1 lugar.')
  })
})
