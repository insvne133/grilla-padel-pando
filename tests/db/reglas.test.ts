import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, como, conectar, foto, sembrar, uno, VIERNES } from './ayuda'

let c: pg.Client
let J1: string, J2: string
const DIA = '2027-01-29'
beforeAll(async () => { c = await conectar() })
afterAll(async () => { await c.end() })
beforeEach(async () => {
  await sembrar()
  J1 = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 1'`)).id
  J2 = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 2'`)).id
})
const alquiler = (x: object = {}) => ({ cancha_id: 'C4', jugador_id: J1, jugadores: 4, fecha: DIA, hora: '10:00', duracion: 90, ...x })
const particular = (x: object = {}) => ({ tipo: 'particular', cancha_id: 'C4', personal_id: 'B', nivel_id: 'intermedio', jugador_id: J1, jugadores: 1, fecha: DIA, hora: '10:00', duracion: 60, ...x })
const agenda = async () => (await uno(c, 'select revision from padel_agenda')).revision as number
const mover = async (reloj: string) => uno(c, `set padel.reloj = '${reloj}'`)

describe('Reglas de cancha', () => {
  it('no se superpone con otro de igual o mayor prioridad y dice con cuál choca', async () => {
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())).ok).toBe(true)
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ hora: '11:00' }))
    expect(r.codigo).toBe('SUPERPOSICION_CANCHA')
    expect(r.mensaje).toContain('Cancha 4 ya está tomada por Alquiler de 10 a 11:30')
    const t = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ fecha: '2027-01-09', hora: '15:00' }))
    expect(t.mensaje).toContain('Cancha 4 ya está tomada por Torneo de enero de 14 a 17')
  })
  it('una clase sobre un alquiler no lo pisa: hay que pasar por una propuesta', async () => {
    await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
    const r = await comando(c, 'direccion', 'crear_bloque', null, particular())
    expect(r.codigo).toBe('SUPERPOSICION_DESPLAZABLE')
  })
  it('dos bloques pegados no se superponen', async () => {
    await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ hora: '11:30' }))).ok).toBe(true)
  })
  it('horario, múltiplos de 30, pasado y duración', async () => {
    const cod = async (x: object) => (await comando(c, 'recepcion', 'crear_alquiler', null, alquiler(x))).codigo
    expect(await cod({ hora: '10:15' })).toBe('HORA_INVALIDA')
    expect(await cod({ hora: '07:30' })).toBe('FUERA_DE_HORARIO')
    expect(await cod({ hora: '23:00' })).toBe('FUERA_DE_HORARIO')
    expect(await cod({ hora: '22:30' })).toBeUndefined()
    expect(await cod({ fecha: '2026-12-01' })).toBe('EN_EL_PASADO')
    expect(await cod({ duracion: 45 })).toBe('DURACION_INVALIDA')
    expect(await cod({ cancha_id: 'P1', duracion: 90 })).toBe('DURACION_INVALIDA')
    expect(await cod({ jugadores: 5 })).toBe('JUGADORES_INVALIDOS')
    expect(await cod({ fecha: 'ayer' })).toBe('DATOS_INVALIDOS')
  })
  it('el Sector A el sábado de 9 a 12 es de la escuela', async () => {
    const r = await comando(c, 'direccion', 'crear_alquiler', null, alquiler({ cancha_id: 'C1', fecha: '2027-03-06', hora: '08:30' }))
    expect(r.codigo).toBe('ESCUELA_INTOCABLE')
  })
})

describe('Reglas de profesor', () => {
  const cod = async (x: object) => (await comando(c, 'recepcion', 'crear_bloque', null, particular(x))).codigo
  it('nivel y sector habilitados', async () => {
    expect(await cod({ nivel_id: 'iniciacion' })).toBe('NIVEL_NO_HABILITADO')
    expect(await cod({ personal_id: 'C', nivel_id: 'iniciacion' })).toBe('SECTOR_NO_HABILITADO')
    expect(await cod({ personal_id: 'E' })).toBe('PUESTO_INCORRECTO')
    expect(await cod({ personal_id: '' })).toBe('FALTA_PROFESOR')
    expect(await cod({ cancha_id: 'P1' })).toBe('DEPORTE_INCOMPATIBLE')
  })
  it('después de 3 h seguidas necesita 30 minutos', async () => {
    for (const hora of ['10:00', '11:00', '12:00']) expect(await cod({ hora })).toBeUndefined()
    expect(await cod({ hora: '13:00' })).toBe('DESCANSO_MINIMO')
    expect(await cod({ hora: '09:00' })).toBe('DESCANSO_MINIMO')
    expect(await cod({ hora: '13:30' })).toBeUndefined()
  })
  it('no supera sus 7 horas por día', async () => {
    for (const hora of ['08:00', '09:00', '10:00', '12:00', '13:00', '14:00', '16:00']) expect(await cod({ hora })).toBeUndefined()
    const r = await comando(c, 'recepcion', 'crear_bloque', null, particular({ hora: '18:00' }))
    expect(r.codigo).toBe('HORAS_MAXIMAS')
    expect(r.mensaje).toContain('llegaría a 8 h y su máximo es 7 h')
  })
  it('una ausencia bloquea y abre excepciones por lo ya agendado', async () => {
    const rev = (await uno(c, `select revision from padel_personal where id = 'B'`)).revision
    const r = await comando(c, 'direccion', 'guardar_ausencia', rev, { personal_id: 'B', desde: VIERNES, hasta: VIERNES, motivo: 'Viaje personal' })
    expect(r.mensaje).toContain('Hay 1 bloque para')
    expect(await cod({ fecha: VIERNES })).toBe('PERSONAL_AUSENTE')
  })
})

describe('Precios y estados de alquiler', () => {
  it('los tres alquileres de control', async () => {
    const r = await uno(c, `select jsonb_agg(jsonb_build_array(precio, jugadores, precio_jugador, sena) order by nota) v from padel_bloques where nota like 'Alquiler de control%'`)
    expect(r.v).toEqual([[2200, 4, 550, 660], [1600, 3, 540, 480], [1100, 4, 280, 330]])
  })
  it('Jugada suma uso y cobra saldo y redondeo', async () => {
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ jugadores: 3 }))
    await comando(c, 'recepcion', 'registrar_sena', 1, { bloque_id: r.id })
    expect((await comando(c, 'recepcion', 'marcar_jugada', 2, { bloque_id: r.id })).codigo).toBe('TODAVIA_NO')
    const antes = (await uno(c, `select padel.horas_uso('C4')::float h`)).h
    await mover(`${DIA} 11:30`)
    expect((await comando(c, 'recepcion', 'marcar_jugada', 2, { bloque_id: r.id })).ok).toBe(true)
    expect((await uno(c, `select padel.horas_uso('C4')::float h`)).h).toBe(antes + 1.5)
    const i = await uno(c, `select sum(importe)::int t, count(*)::int n from padel_ingresos where bloque_id = $1`, [r.id])
    expect(i).toEqual({ t: 1620, n: 3 }) // 3 × $540
    await mover('2026-12-29 15:20')
  })
  it('Ausente retiene la seña y libera la franja', async () => {
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
    await comando(c, 'recepcion', 'registrar_sena', 1, { bloque_id: r.id })
    await mover(`${DIA} 10:10`)
    expect((await comando(c, 'recepcion', 'marcar_ausente', 2, { bloque_id: r.id })).ok).toBe(true)
    expect((await uno(c, `select sum(importe)::int t from padel_ingresos where bloque_id = $1`, [r.id])).t).toBe(480)
    expect((await uno(c, `select ocupa from padel_bloques where id = $1`, [r.id])).ocupa).toBe(false)
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ hora: '10:30', duracion: 60 }))).ok).toBe(true)
    await mover('2026-12-29 15:20')
  })
  it('cancelar con más de 12 h devuelve la seña; con 12 o menos se pierde', async () => {
    for (const [reloj, total] of [[`2027-01-28 21:59`, 0], [`2027-01-28 22:00`, 480]] as const) {
      await sembrar(); await mover('2026-12-29 15:20')
      J1 = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 1'`)).id
      const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
      await comando(c, 'recepcion', 'registrar_sena', 1, { bloque_id: r.id })
      await mover(reloj)
      expect((await comando(c, 'jugador1', 'cancelar', 2, { bloque_id: r.id })).ok).toBe(true)
      expect((await uno(c, `select sum(importe)::int t from padel_ingresos where bloque_id = $1`, [r.id])).t).toBe(total)
    }
    await mover('2026-12-29 15:20')
  })
  it('cambiar un precio no toca lo ya reservado', async () => {
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler())
    expect((await comando(c, 'direccion', 'guardar_precio', 1, { deporte: 'padel', duracion: 90, franja: 'valle', precio: 2000 })).ok).toBe(true)
    expect((await uno(c, `select precio from padel_bloques where id = $1`, [r.id])).precio).toBe(1600)
    const n = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ hora: '13:00' }))
    expect((await uno(c, `select precio from padel_bloques where id = $1`, [n.id])).precio).toBe(2000)
    await uno(c, `update padel_precios set precio = 1600, revision = 1 where precio = 2000`)
  })
})

describe('Torneos y propuestas', () => {
  it('simular muestra a quién desplaza y no modifica nada', async () => {
    const pl = await uno(c, `select id from padel_planes where estado = 'Pendiente'`); const f = await foto(c)
    await como(c, 'recepcion')
    const s = (await c.query('select padel_simular_plan($1) s', [pl.id])).rows[0].s
    expect(s.conflictos).toEqual([]); expect(s.desplazados).toHaveLength(2); expect(s.aplicados).toBe(4)
    expect(s.propuesta.demanda).toBe(s.base.demanda)
    expect(await foto(c)).toEqual(f)
  })
  it('aplicar desplaza con aviso, no toca la escuela y es solo de dirección', async () => {
    const pl = await uno(c, `select id from padel_planes where estado = 'Pendiente'`)
    await expect(comando(c, 'recepcion', 'aplicar_plan', await agenda(), { plan_id: pl.id, motivo: 'Vamos' })).rejects.toThrow(/permiso/)
    const esc = `select md5(string_agg(b::text, '' order by id)) h from padel_bloques b where tipo = 'escuela'`
    const antes = await uno(c, esc)
    const r = await comando(c, 'direccion', 'aplicar_plan', await agenda(), { plan_id: pl.id, motivo: 'Se juega el sábado' })
    expect(r.mensaje).toBe('Propuesta aplicada: 4 cambios y 2 actividades desplazadas con aviso.')
    expect((await uno(c, `select count(*)::int n from padel_avisos a join padel_bloques b on b.id = a.bloque_id where b.estado = 'Desplazada' and b.inicio::date = '2027-01-02'`)).n).toBe(2)
    expect(await uno(c, esc)).toEqual(antes)
  })
  it('aplicar con una agenda desactualizada se rechaza entero', async () => {
    const pl = await uno(c, `select id from padel_planes where estado = 'Pendiente'`); const rev = await agenda()
    await comando(c, 'recepcion', 'crear_alquiler', null, alquiler()); const f = await foto(c)
    expect((await comando(c, 'direccion', 'aplicar_plan', rev, { plan_id: pl.id, motivo: 'Se juega' })).codigo).toBe('REVISION_DESACTUALIZADA')
    expect(await foto(c)).toEqual(f)
  })
  it('un torneo sobre la escuela se simula con conflicto y no se puede aplicar', async () => {
    const t = await comando(c, 'direccion', 'crear_torneo', null, { nombre: 'Madrugón', canchas: ['C1', 'C3'], categorias: ['Mixta'], ventanas: [{ fecha: '2027-01-23', desde: '09:00', hasta: '12:00' }], cupo_parejas: 8 })
    expect(t.ok).toBe(true)
    await como(c, 'direccion')
    const s = (await c.query('select padel_simular_plan($1) s', [t.id])).rows[0].s
    expect(s.conflictos.map((x: any) => x.codigo)).toEqual(['ESCUELA_INTOCABLE'])
    const f = await foto(c)
    expect((await comando(c, 'direccion', 'aplicar_plan', await agenda(), { plan_id: t.id, motivo: 'Intento' })).codigo).toBe('ESCUELA_INTOCABLE')
    expect(await foto(c)).toEqual(f)
  })
  it('una propuesta puede intercambiar dos bloques de lugar', async () => {
    const x = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ cancha_id: 'C3' })), y = await comando(c, 'recepcion', 'crear_alquiler', null, alquiler({ jugador_id: J2 }))
    const p = await comando(c, 'recepcion', 'crear_plan', null, { nombre: 'Cambio', motivo: 'Lo pidieron ellos', cambios: [
      { operacion: 'mover', bloque_id: x.id, datos: { fecha: DIA, hora: '10:00', cancha_id: 'C4' } },
      { operacion: 'mover', bloque_id: y.id, datos: { fecha: DIA, hora: '10:00', cancha_id: 'C3' } }] })
    const r = await comando(c, 'direccion', 'aplicar_plan', await agenda(), { plan_id: p.id, motivo: 'De acuerdo' })
    expect(r.ok).toBe(true)
    expect((await uno(c, 'select cancha_id, estado from padel_bloques where id = $1', [x.id]))).toEqual({ cancha_id: 'C4', estado: 'Pendiente' })
  })
  it('cupo de parejas por categoría', async () => {
    const t = await uno(c, `select id, revision from padel_torneos where nombre = 'Torneo de enero'`)
    expect((await comando(c, 'recepcion', 'inscribir_pareja', t.revision, { torneo_id: t.id, categoria: 'Mixta', nombre: 'Pareja X' })).codigo).toBe('CUPO_COMPLETO')
    expect((await comando(c, 'recepcion', 'inscribir_pareja', t.revision, { torneo_id: t.id, categoria: 'Menores', nombre: 'Pareja X' })).ok).toBe(true)
  })
})

describe('Cupos y lista de espera', () => {
  const grupo = (n: string) => uno(c, `select id, revision from padel_grupos where nombre = $1`, [n])
  it('descuenta, pasa a espera en cero y sube el primero al darse de baja', async () => {
    let g = await grupo('Intermedio')
    expect((await comando(c, 'jugador2', 'inscribir', g.revision, { grupo_id: g.id })).estado).toBe('Inscripto')
    const j = await uno(c, `select id from padel_jugadores where nombre = 'Jugador 20'`), k = await uno(c, `select id from padel_jugadores where nombre = 'Jugador 21'`)
    g = await grupo('Intermedio')
    expect((await comando(c, 'recepcion', 'inscribir', g.revision, { grupo_id: g.id, jugador_id: j.id })).estado).toBe('En espera')
    g = await grupo('Intermedio')
    expect((await comando(c, 'recepcion', 'inscribir', g.revision, { grupo_id: g.id, jugador_id: k.id })).estado).toBe('En espera')
    g = await grupo('Intermedio')
    const i = await uno(c, `select id from padel_inscripciones where grupo_id = $1 and jugador_id = $2`, [g.id, J2])
    expect((await comando(c, 'jugador2', 'baja', g.revision, { inscripcion_id: i.id })).promovido).toBe('Jugador 20')
  })
  it('dos sesiones por el último lugar: una entra y la otra recibe el conflicto', async () => {
    const d = await conectar(); const g = await grupo('Intermedio')
    const rs = await Promise.all([comando(c, 'jugador2', 'inscribir', g.revision, { grupo_id: g.id }), comando(d, 'recepcion', 'inscribir', g.revision, { grupo_id: g.id, jugador_id: (await uno(d, `select id from padel_jugadores where nombre = 'Jugador 22'`)).id })])
    await d.end()
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
    expect((await uno(c, `select count(*)::int n from padel_inscripciones where grupo_id = $1 and estado = 'Inscripto'`, [g.id])).n).toBe(4)
  })
})

describe('Mantenimiento', () => {
  it('una cancha en el umbral no acepta bloques hasta registrar la tarea', async () => {
    const p = alquiler({ cancha_id: 'P2', duracion: 60 })
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, p)).codigo).toBe('MANTENIMIENTO_VENCIDO')
    const k = await uno(c, `select revision from padel_canchas where id = 'P2'`)
    expect((await comando(c, 'recepcion', 'registrar_mantenimiento', k.revision, { cancha_id: 'P2', tarea_id: 'superficie', personal_id: 'E' })).ok).toBe(true)
    expect(await uno(c, `select estado, padel.horas_uso('P2')::int h from padel_canchas where id = 'P2'`)).toEqual({ estado: 'Habilitada', h: 0 })
    expect((await comando(c, 'recepcion', 'crear_alquiler', null, p)).ok).toBe(true)
    expect((await uno(c, `select estado from padel_excepciones where causa = 'mantenimiento'`)).estado).toBe('Resuelta')
  })
  it('al llegar al umbral pasa a En mantenimiento, salvo que haya un bloque en curso', async () => {
    const b = await uno(c, `select id, revision from padel_bloques where cancha_id = 'C1' and tipo = 'alquiler' and inicio = '${VIERNES} 17:30'`)
    await mover(`${VIERNES} 19:05`)
    for (const x of (await c.query(`select id, revision from padel_bloques where cancha_id = 'C1' and estado = 'Confirmada' and tipo = 'clase' and fin < '${VIERNES}' order by inicio`)).rows) await comando(c, 'recepcion', 'cerrar_bloque', x.revision, { bloque_id: x.id })
    await comando(c, 'recepcion', 'marcar_jugada', b.revision, { bloque_id: b.id })
    expect(await uno(c, `select estado, padel.horas_uso('C1')::float h from padel_canchas where id = 'C1'`)).toEqual({ estado: 'En mantenimiento', h: 60.5 })
    await mover('2026-12-29 15:20')
  })
  it('el saldo inicial más los movimientos da el contador', async () => {
    const r = await uno(c, `select bool_and(padel.horas_uso(c.id) = (select sum(horas) from padel_uso u where u.cancha_id = c.id)) ok from padel_canchas c`)
    expect(r.ok).toBe(true)
  })
})

describe('Excepciones', () => {
  it('cada causa tiene alternativas que de verdad se pueden aplicar', async () => {
    const es = (await c.query(`select id, causa, revision from padel_excepciones where estado = 'Abierta' order by causa`)).rows
    expect(es.map((e) => e.causa)).toEqual(['ausencia', 'bloqueo', 'demanda', 'mantenimiento'])
    for (const e of es) {
      await como(c, 'recepcion')
      const alt = (await c.query('select padel_alternativas($1) a', [e.id])).rows[0].a
      expect(alt.length, e.causa).toBeGreaterThan(0)
      await expect(comando(c, 'recepcion', 'resolver_excepcion', e.revision, { excepcion_id: e.id, alternativa: alt[0], motivo: 'Probando' })).rejects.toThrow(/permiso/)
      await como(c, null)
      const r = await comando(c, 'coordinacion', 'resolver_excepcion', e.revision, { excepcion_id: e.id, alternativa: alt[0], motivo: 'Es la opción más cercana' })
      expect(r.ok, `${e.causa}: ${r.mensaje}`).toBe(true)
      const x = await uno(c, `select estado, motivo, resuelto_por is not null quien, cambios is not null cambios from padel_excepciones where id = $1`, [e.id])
      expect(x).toEqual({ estado: 'Resuelta', motivo: 'Es la opción más cercana', quien: true, cambios: true })
    }
  })
})

describe('Clases y liquidación', () => {
  it('la asistencia al terminar dicta la clase y suma las horas al profesor', async () => {
    const b = await uno(c, `select b.id, b.revision, b.grupo_id from padel_bloques b where personal_id = 'B' and tipo = 'clase' and inicio > '2026-12-29 15:20' order by inicio limit 1`)
    await mover('2026-12-29 23:00')
    const al = (await c.query(`select jugador_id from padel_inscripciones where grupo_id = $1 and estado = 'Inscripto'`, [b.grupo_id])).rows
    await expect(comando(c, 'profesor.a', 'asistencia', b.revision, { bloque_id: b.id, presentes: {} })).rejects.toThrow(/no es tuyo/)
    const r = await comando(c, 'profesor.b', 'asistencia', b.revision, { bloque_id: b.id, presentes: Object.fromEntries(al.map((x, i) => [x.jugador_id, i > 0])) })
    expect(r.mensaje).toContain('3 de 4. La clase quedó Dictada')
    expect(await uno(c, `select horas::float, tarifa::int, importe::float from padel_horas where bloque_id = $1`, [b.id])).toEqual({ horas: 1.5, tarifa: 650, importe: 975 })
    await mover('2026-12-29 15:20')
  })
  it('las horas de torneo llevan 20 % de adicional', async () => {
    const r = await uno(c, `select bool_and(importe = horas * tarifa * 1.2) ok, count(*)::int n from padel_horas where tipo = 'torneo'`)
    expect(r.ok).toBe(true); expect(r.n).toBeGreaterThan(0)
  })
  it('cerrar el mes lo deja en solo lectura, repetir no duplica y el ajuste no reescribe el cierre', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const r = await comando(c, 'direccion', 'cerrar_mes', null, { periodo: '2026-11' }, id)
    expect(r.ok).toBe(true)
    expect((await comando(c, 'direccion', 'cerrar_mes', null, { periodo: '2026-11' }, id)).repetido).toBe(true)
    expect((await comando(c, 'direccion', 'cerrar_mes', null, { periodo: '2026-11' })).codigo).toBe('MES_CERRADO')
    const l = await uno(c, `select l.importe = (select sum(importe) from padel_horas h where h.periodo = l.periodo) ok from padel_liquidaciones l where periodo = '2026-11'`)
    expect(l.ok).toBe(true)
    const b = await uno(c, `select id, revision from padel_bloques where tipo = 'clase' and to_char(inicio, 'YYYY-MM') = '2026-11' limit 1`)
    expect((await comando(c, 'direccion', 'asistencia', b.revision, { bloque_id: b.id, presentes: {} })).codigo).toBe('MES_CERRADO')
    const antes = await uno(c, `select horas, importe from padel_liquidaciones where periodo = '2026-11'`)
    const aj = await comando(c, 'direccion', 'crear_ajuste', null, { periodo: '2026-11', personal_id: 'A', importe: -550, horas: -1, motivo: 'Se cargó una hora de más' })
    const did = '22222222-2222-4222-8222-222222222222'
    for (let i = 0; i < 2; i++) expect((await comando(c, 'coordinacion', 'decidir_ajuste', 1, { ajuste_id: aj.id, aplicar: true, motivo: 'Verificado' }, did)).ok).toBe(true)
    expect(await uno(c, `select horas, importe from padel_liquidaciones where periodo = '2026-11'`)).toEqual(antes)
    expect((await uno(c, `select count(*)::int n from padel_ajustes where periodo = '2026-11' and estado = 'Aplicado'`)).n).toBe(1)
  })
  it('no se cierra un mes en curso', async () => {
    expect((await comando(c, 'direccion', 'cerrar_mes', null, { periodo: '2026-12' })).codigo).toBe('TODAVIA_NO')
  })
  it('un grupo nuevo se agenda entero o no se crea', async () => {
    const f = await foto(c)
    const d = { nombre: 'Intermedio mañana', nivel_id: 'intermedio', personal_id: 'A', cancha_id: 'C4', dias: [2, 4], hora: '10:00', desde: '2027-01-11', semanas: 3 }
    expect((await comando(c, 'recepcion', 'crear_grupo', null, { ...d, personal_id: 'B', dias: [2], hora: '21:00' })).codigo).toBe('SUPERPOSICION_PROFESOR')
    expect(await foto(c)).toEqual(f)
    expect((await comando(c, 'recepcion', 'crear_grupo', null, d)).mensaje).toContain('6 clases')
  })
})

describe('Métricas', () => {
  it('una semana sin bloques no muestra 0 %', async () => {
    await como(c, 'direccion')
    const m = (await c.query(`select padel_metricas('2025-01-06') m`)).rows[0].m
    expect(m.hay_datos).toBe(false); expect(m.ocupacion.every((o: any) => o.pct === null)).toBe(true)
    expect(m.ingresos.every((i: any) => i.importe === null)).toBe(true)
  })
  it('la ocupación y los ingresos concilian con los bloques y movimientos', async () => {
    await como(c, 'direccion')
    const m = (await c.query(`select padel_metricas('2026-12-21') m`)).rows[0].m
    const h = await uno(c, `select sum(padel.horas(inicio, fin))::float h from padel_bloques where ocupa and inicio >= '2026-12-21' and inicio < '2026-12-28'`)
    expect(m.ocupacion.reduce((s: number, o: any) => s + o.ocupadas, 0)).toBeCloseTo(h.h, 5)
    expect(m.ocupacion.filter((o: any) => o.cancha_id === 'C1').map((o: any) => o.abiertas)).toEqual([45, 67])
    const i = await uno(c, `select sum(importe)::int t from padel_ingresos where fecha between '2026-12-21' and '2026-12-27'`)
    expect(m.ingresos.reduce((s: number, x: any) => s + (x.importe ?? 0), 0)).toBe(i.t)
  })
})

describe('Semilla', () => {
  it('trae lo que pide el encargo', async () => {
    const r = await uno(c, `select (select count(*)::int from padel_canchas) canchas, (select count(*)::int from padel_personal) personal, (select count(*)::int from padel_bloques where tipo = 'alquiler') alquileres,
      (select count(*)::int from padel_comandos) comandos, (select count(*)::int from padel_comandos where estado = 'Aplicado') aplicados, (select count(*)::int from padel_eventos) eventos,
      (select array_agg(estado order by codigo) from padel_planes) planes, (select 60 - padel.horas_uso('C3')::int) faltan, (select count(*)::int from padel_liquidaciones) cierres, (select count(*)::int from padel_ajustes where estado = 'Pendiente') ajustes,
      (select array_agg(agenda_revision order by agenda_revision) from padel_comandos where estado = 'Aplicado') revisiones, (select revision from padel_agenda) agenda`)
    expect(r).toEqual({ canchas: 6, personal: 5, alquileres: 40, comandos: 6, aplicados: 5, eventos: 5, planes: ['Pendiente', 'Rechazada'], faltan: 3, cierres: 1, ajustes: 1, revisiones: [1, 2, 3, 4, 5], agenda: 5 })
  })
  it('cumple las reglas del motor en cualquier día en que se cargue', async () => {
    for (const hoy of ['2026-12-31', '2027-01-04', '2027-01-08', '2027-01-09', '2027-01-15', '2027-01-24', '2027-02-28', '2027-03-06']) {
      await uno(c, `set padel.reloj = '${hoy} 12:00'`); await uno(c, `select padel.sembrar('${hoy}')`)
      const malos = (await c.query(`select x->>'mensaje' m from padel_bloques b, jsonb_array_elements(padel.revisar_cancha(b) || padel.revisar_personal(b)) x
        where b.estado in ('Pendiente','Confirmada') and b.inicio > padel.ahora() and b.cancha_id <> 'P2' and x->>'codigo' <> 'PERSONAL_AUSENTE'`)).rows
      expect(malos, hoy).toEqual([])
    }
    await mover('2026-12-29 15:20')
  })
})
