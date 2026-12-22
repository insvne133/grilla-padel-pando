import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, como, conectar, foto, sembrar, uno, RELOJ, VIERNES } from './ayuda'

let c: pg.Client
const DIA = '2027-01-29'
beforeAll(async () => { c = await conectar() })
afterAll(async () => { await c.end() })
beforeEach(async () => { await sembrar(); await uno(c, `set padel.reloj = '${RELOJ}'`) })
const jugador = async (n: number) => (await uno(c, 'select id from padel_jugadores where nombre = $1', [`Jugador ${n}`])).id as string
const cancha = (id: string) => uno(c, 'select estado, revision, umbral_horas::float umbral from padel_canchas where id = $1', [id])

describe('Un alta nunca toca un bloque que ya existe', () => {
  it('un jugador no puede mandar el id de una reserva ajena para moverla', async () => {
    const r = await comando(c, 'recepcion', 'crear_alquiler', null, { cancha_id: 'C4', jugador_id: await jugador(2), jugadores: 4, fecha: DIA, hora: '10:00', duracion: 60 })
    const antes = await uno(c, 'select * from padel_bloques where id = $1', [r.id])
    const x = await comando(c, 'jugador1', 'crear_alquiler', null, { id: r.id, cancha_id: 'C4', jugadores: 4, fecha: DIA, hora: '15:00', duracion: 60 })
    expect(await uno(c, 'select * from padel_bloques where id = $1', [r.id])).toEqual(antes)
    expect(x.ok).toBe(true); expect(x.id).not.toBe(r.id)
  })
  it('recepción tampoco puede mover un bloque sin su revisión, disfrazándolo de alta', async () => {
    const b = await uno(c, `select id, inicio from padel_bloques where tipo = 'clase' and estado = 'Confirmada' and inicio > '${VIERNES}' limit 1`)
    await comando(c, 'recepcion', 'crear_bloque', null, { id: b.id, tipo: 'particular', cancha_id: 'C4', personal_id: 'B', nivel_id: 'intermedio', jugador_id: await jugador(1), jugadores: 1, fecha: DIA, hora: '10:00' })
    expect((await uno(c, 'select inicio from padel_bloques where id = $1', [b.id])).inicio).toEqual(b.inicio)
  })
})

describe('Suplencias', () => {
  it('quien cubre una clase ve a los alumnos del grupo y puede pasar lista', async () => {
    const b = await uno(c, `select b.id, b.revision, b.grupo_id, b.fin::text from padel_bloques b join padel_grupos g on g.id = b.grupo_id
      where b.nivel_id = 'intermedio' and b.estado = 'Confirmada' and b.inicio > '${VIERNES}' and g.personal_id = 'A'
        and exists (select 1 from padel_inscripciones i where i.grupo_id = g.id and i.estado = 'Inscripto') order by b.inicio limit 1`)
    const r = await comando(c, 'recepcion', 'asignar_personal', b.revision, { bloque_id: b.id, personal_id: 'B' })
    expect(r.mensaje).toContain('Profesor B')
    await como(c, 'profesor.b')
    const alumnos = (await c.query(`select i.jugador_id, j.nombre from padel_inscripciones i join padel_jugadores j on j.id = i.jugador_id where i.grupo_id = $1 and i.estado = 'Inscripto'`, [b.grupo_id])).rows
    expect(alumnos.length).toBeGreaterThan(0)
    await uno(c, `set padel.reloj = '${b.fin}'`)
    const s = await comando(c, 'profesor.b', 'asistencia', b.revision + 1, { bloque_id: b.id, presentes: Object.fromEntries(alumnos.map((a) => [a.jugador_id, true])) })
    expect(s.ok).toBe(true)
  })
})

describe('Fichas y ajustes', () => {
  it('subir el umbral por encima del uso vuelve a habilitar la cancha y cierra su excepción', async () => {
    const p = await cancha('P2'); expect(p.estado).toBe('En mantenimiento')
    const r = await comando(c, 'direccion', 'guardar_cancha', p.revision, { cancha_id: 'P2', umbral_horas: 500, estado: 'En mantenimiento' })
    expect(r.ok).toBe(true); expect((await cancha('P2')).estado).toBe('Habilitada')
    expect((await uno(c, `select count(*)::int n from padel_excepciones where cancha_id = 'P2' and causa = 'mantenimiento' and estado = 'Abierta'`)).n).toBe(0)
  })
  it('el horario no se puede dar vuelta ni cargar con decimales', async () => {
    const rev = async (k: string) => (await uno(c, 'select revision from padel_config where clave = $1', [k])).revision
    for (const [clave, valor] of [['cierre', 7], ['apertura', 8.5], ['redondeo', 0.5], ['pico_desde', 7], ['ausente_suma_uso', 0.4]] as const) {
      const f = await foto(c)
      expect((await comando(c, 'direccion', 'guardar_config', await rev(clave), { clave, valor })).codigo, clave).toBe('DATOS_INVALIDOS')
      expect(await foto(c)).toEqual(f)
    }
  })
  it('un torneo que termina a una hora partida se marca como conflicto', async () => {
    const r = await comando(c, 'recepcion', 'crear_torneo', null, { nombre: 'Copa corta', categorias: ['Mixta'], canchas: ['C4'], ventanas: [{ fecha: DIA, desde: '10:00', hasta: '11:15' }] })
    const a = await comando(c, 'direccion', 'aplicar_plan', (await uno(c, 'select revision from padel_agenda')).revision, { plan_id: r.id, motivo: 'De acuerdo' })
    expect(a.codigo).toBe('HORA_INVALIDA')
  })
})

describe('Lista de espera', () => {
  const llenar = async () => {
    const g = await uno(c, `select id, cupo from padel_grupos where not archivado and nivel_id = 'iniciacion' limit 1`)
    const js = (await c.query(`select id from padel_jugadores j where not archivado and not exists (select 1 from padel_inscripciones i where i.jugador_id = j.id and i.grupo_id = $1 and i.estado <> 'Baja') order by nombre`, [g.id])).rows
    const espera = async () => (await uno(c, `select count(*)::int n from padel_inscripciones where grupo_id = $1 and estado = 'En espera'`, [g.id])).n
    while (await espera() < 2) {
      const rev = (await uno(c, 'select revision from padel_grupos where id = $1', [g.id])).revision
      expect((await comando(c, 'recepcion', 'inscribir', rev, { grupo_id: g.id, jugador_id: js.shift().id })).ok).toBe(true)
    }
    return g.id as string
  }
  const abierta = (g: string) => uno(c, `select id, revision from padel_excepciones where grupo_id = $1 and estado = 'Abierta'`, [g])
  it('si al ampliar el cupo sigue habiendo gente en espera, la excepción sigue a la vista', async () => {
    const g = await llenar(); const e = await abierta(g)
    expect((await comando(c, 'direccion', 'resolver_excepcion', e.revision, { excepcion_id: e.id, alternativa: { tipo: 'ampliar_cupo' }, motivo: 'Hay lugar para uno más' })).ok).toBe(true)
    expect(await abierta(g)).toBeTruthy()
  })
  it('archivar un grupo cierra su excepción', async () => {
    const g = await llenar(); await uno(c, `update padel_bloques set estado = 'Cancelada' where grupo_id = $1 and estado = 'Confirmada'`, [g])
    const rev = (await uno(c, 'select revision from padel_grupos where id = $1', [g])).revision
    expect((await comando(c, 'recepcion', 'archivar_grupo', rev, { grupo_id: g, motivo: 'Terminó el ciclo' })).ok).toBe(true)
    expect(await abierta(g)).toBeUndefined()
  })
})

describe('Restaurar los datos de ejemplo', () => {
  it('también devuelve precios, cuotas y reglas a los valores del encargo', async () => {
    const valores = () => uno(c, `select (select jsonb_object_agg(clave, valor) from padel_config) c, (select jsonb_object_agg(deporte || duracion || franja, precio) from padel_precios) p, (select jsonb_object_agg(id, cuota) from padel_niveles) n`)
    const antes = await valores()
    await uno(c, 'update padel_config set valor = least(valor + 1, maximo)'); await uno(c, 'update padel_precios set precio = precio + 50'); await uno(c, 'update padel_niveles set cuota = cuota + 50')
    expect(await valores()).not.toEqual(antes)
    await como(c, 'direccion'); await c.query('select padel_restaurar_demo()')
    expect(await valores()).toEqual(antes)
  })
})
