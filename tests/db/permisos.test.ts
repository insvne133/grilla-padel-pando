import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, como, conectar, foto, randomUUID, type Rol, sembrar, uno } from './ayuda'

let c: pg.Client
beforeAll(async () => { await sembrar(); c = await conectar() })
afterAll(async () => { await c.end() })
const filas = async (rol: Rol, sql: string, v: unknown[] = []) => { await como(c, rol); const r = await c.query(sql, v); await como(c, null); return r.rows }

describe('RLS de lectura', () => {
  it('cada jugador lee solo sus reservas, también pidiendo un id ajeno', async () => {
    const id = async (n: string) => (await uno(c, `select id from padel_jugadores where nombre = $1`, [n])).id
    const [i1, i2] = [await id('Jugador 1'), await id('Jugador 2')]
    const b1 = await filas('jugador1', 'select id, jugador_id from padel_bloques'), b2 = await filas('jugador2', 'select id, jugador_id from padel_bloques')
    expect(b1.length).toBeGreaterThan(0); expect(b2.length).toBeGreaterThan(0)
    expect(b1.every((b) => b.jugador_id === i1)).toBe(true); expect(b2.every((b) => b.jugador_id === i2)).toBe(true)
    expect(await filas('jugador2', 'select * from padel_bloques where id = $1', [b1[0].id])).toEqual([])
    expect(await filas('jugador1', 'select * from padel_jugadores')).toHaveLength(1)
  })
  it('las tablas hijas también se filtran', async () => {
    const yo = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 2'`)).id
    for (const t of ['inscripciones', 'asistencias', 'avisos']) expect((await filas('jugador2', `select jugador_id from padel_${t}`)).every((x) => x.jugador_id === yo), t).toBe(true)
  })
  it('jugador no ve dinero, personal, propuestas ni auditoría', async () => {
    for (const t of ['config', 'tarifas', 'horas', 'ingresos', 'liquidaciones', 'ajustes', 'personal', 'planes', 'plan_cambios', 'excepciones', 'eventos', 'comandos', 'torneos', 'parejas', 'uso', 'canchas', 'mantenimientos', 'ausencias'])
      expect(await filas('jugador1', `select * from padel_${t}`), t).toEqual([])
  })
  it('recepción no ve tarifas ni liquidación', async () => {
    for (const t of ['tarifas', 'horas', 'ingresos', 'liquidaciones', 'ajustes', 'config', 'eventos']) expect(await filas('recepcion', `select * from padel_${t}`), t).toEqual([])
    expect((await filas('recepcion', 'select * from padel_bloques')).length).toBeGreaterThan(100)
    await expect(filas('recepcion', `select padel_liquidacion('2026-10')`)).rejects.toThrow(/permiso/); await como(c, null)
    await expect(filas('recepcion', `select padel_metricas('2026-12-21')`)).rejects.toThrow(/permiso/); await como(c, null)
  })
  it('profesor ve solo sus bloques y a sus alumnos', async () => {
    const b = await filas('profesor.b', 'select distinct personal_id from padel_bloques')
    expect(b).toEqual([{ personal_id: 'B' }])
    expect((await filas('profesor.b', 'select * from padel_jugadores')).length).toBeLessThan(15)
    expect(await filas('profesor.b', 'select * from padel_tarifas')).toEqual([])
    const ag = (await filas('profesor.b', `select padel_agenda_rango('2026-12-28','2027-01-03') a`))[0].a
    expect(ag.every((x: any) => x.personal_id === 'B')).toBe(true)
  })
  it('una cuenta sin perfil del club y un visitante no leen nada', async () => {
    await uno(c, `set request.jwt.claims = '{"sub":"${randomUUID()}"}'`)
    await c.query('set role authenticated')
    for (const t of ['bloques', 'niveles', 'jugadores']) expect((await c.query(`select * from padel_${t}`)).rows).toEqual([])
    await expect(c.query(`select padel_comando('${randomUUID()}','crear_alquiler',null,'{}')`)).rejects.toThrow(/cuenta del club/)
    await c.query('reset role; set role anon')
    await expect(c.query('select * from padel_bloques')).rejects.toThrow(/permission denied/)
    const d = (await c.query(`select * from padel_disponibilidad('2026-12-29')`))
    expect(d.fields.map((f) => f.name)).toEqual(['cancha_id', 'inicio', 'fin', 'actividad']); expect(d.rows.length).toBeGreaterThan(0)
    await como(c, null)
  })
})

describe('Escritura', () => {
  it('nadie escribe directo en las tablas, ni dirección', async () => {
    for (const rol of ['jugador1', 'profesor.b', 'recepcion', 'direccion'] as Rol[]) {
      for (const sql of [`update padel_bloques set precio = 1`, `delete from padel_bloques`, `insert into padel_sectores values ('Z','Z')`, `update padel_perfiles set rol = 'direccion'`, `truncate padel_bloques`]) {
        await expect(filas(rol, sql), `${rol}: ${sql}`).rejects.toThrow(/permission denied/); await como(c, null)
      }
    }
  })
  it('un jugador no opera sobre reservas o inscripciones ajenas ni a nombre de otro', async () => {
    const f = await foto(c)
    const aj = await uno(c, `select b.id, b.revision from padel_bloques b join padel_jugadores j on j.id = b.jugador_id where j.nombre <> 'Jugador 1' and b.tipo = 'alquiler' and b.estado = 'Confirmada' and b.inicio > padel.ahora() limit 1`)
    await expect(comando(c, 'jugador1', 'cancelar', aj.revision, { bloque_id: aj.id })).rejects.toThrow(/no es tuya/); await como(c, null)
    const ins = await uno(c, `select i.id, g.revision from padel_inscripciones i join padel_grupos g on g.id = i.grupo_id join padel_jugadores j on j.id = i.jugador_id where j.nombre = 'Jugador 9'`)
    await expect(comando(c, 'jugador1', 'baja', ins.revision, { inscripcion_id: ins.id })).rejects.toThrow(/no es tuya/); await como(c, null)
    expect(await foto(c)).toEqual(f)
    const otro = (await uno(c, `select id from padel_jugadores where nombre = 'Jugador 2'`)).id
    const r = await comando(c, 'jugador1', 'crear_alquiler', null, { cancha_id: 'C4', jugador_id: otro, jugadores: 2, fecha: '2027-01-28', hora: '09:00', duracion: 60 })
    expect((await uno(c, `select j.nombre from padel_bloques b join padel_jugadores j on j.id = b.jugador_id where b.id = $1`, [r.id])).nombre).toBe('Jugador 1')
  })
  it('cada comando respeta la matriz de roles', async () => {
    const m = (await c.query('select comando, array_agg(rol) roles from padel_permisos group by comando')).rows
    expect(m.length).toBeGreaterThan(30)
    for (const { comando: k, roles } of m) for (const [rol, u] of [['recepcion', 'recepcion'], ['profesor', 'profesor.b'], ['jugador', 'jugador1']] as const)
      if (!roles.includes(rol)) { await expect(comando(c, u, k, 0, {}), `${rol} ${k}`).rejects.toThrow(/permiso/); await como(c, null) }
  })
  it('las funciones internas y el alta de jugador no se pueden llamar desde la API', async () => {
    for (const sql of [`select padel.sembrar('2027-01-01')`, `select padel.ejecutar('cerrar_mes', null, '{}')`, `select padel_alta_jugador('${randomUUID()}', 'X X')`]) { await expect(filas('jugador1', sql)).rejects.toThrow(/permission denied/); await como(c, null) }
    await expect(filas('recepcion', 'select padel_restaurar_demo()')).rejects.toThrow(/permiso/); await como(c, null)
  })
})
