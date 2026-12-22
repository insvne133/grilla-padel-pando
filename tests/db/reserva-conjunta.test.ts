// Caso del encargo: «Pádel con profesor y cancha conjuntamente».
// Fixture aislada: un día sin actividad en el que solo queda libre una combinación.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, conectar, foto, randomUUID, sembrar, uno, VIERNES } from './ayuda'

let a: pg.Client, b: pg.Client
const DIA = '2027-01-29' // viernes sin alquileres ni torneo
const pedido = (cancha_id: string, personal_id: string, jugador_id: string, hora = '10:00') => ({
  tipo: 'particular', cancha_id, personal_id, nivel_id: 'intermedio', jugador_id, jugadores: 1, fecha: DIA, hora, duracion: 60,
})

beforeAll(async () => { a = await conectar(); b = await conectar() })
afterAll(async () => { await a.end(); await b.end() })
beforeEach(sembrar)

async function jugadores() {
  const r = await uno<{ j: string[] }>(a, `select array_agg(id::text order by nombre) j from padel_jugadores where nombre in ('Jugador 1','Jugador 2')`)
  return r.j
}

describe('Pádel con profesor y cancha conjuntamente', () => {
  it('dos sesiones piden a la vez la última cancha con el último profesor: una confirma y la otra no deja nada', async () => {
    const [j1, j2] = await jugadores()
    const antes = await uno(a, 'select count(*)::int n from padel_bloques')
    const [r1, r2] = await Promise.all([
      comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1)),
      comando(b, 'direccion', 'crear_bloque', null, pedido('C4', 'B', j2)),
    ])
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1)
    const perdio = r1.ok ? r2 : r1
    expect(perdio.codigo).toBe('SUPERPOSICION_CANCHA')
    const despues = await uno(a, 'select count(*)::int n from padel_bloques')
    expect(despues.n).toBe(antes.n + 1)
    const fila = await uno(a, `select cancha_id, personal_id from padel_bloques where inicio = '${DIA} 10:00' and ocupa and cancha_id = 'C4'`)
    expect(fila).toEqual({ cancha_id: 'C4', personal_id: 'B' })
    const eventos = await uno(a, `select count(*)::int n from padel_eventos where comando_id = any (select id from padel_comandos where estado = 'Rechazado' and datos->>'fecha' = '${DIA}')`)
    expect(eventos.n).toBe(0)
  })

  it('mismo profesor en dos canchas distintas a la vez: la segunda no ocupa la cancha sola', async () => {
    const [j1, j2] = await jugadores()
    const [r1, r2] = await Promise.all([
      comando(a, 'recepcion', 'crear_bloque', null, pedido('C3', 'B', j1)),
      comando(b, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j2)),
    ])
    const perdio = r1.ok ? r2 : r1
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1)
    expect(perdio.codigo).toBe('SUPERPOSICION_PROFESOR')
    const libre = r1.ok ? 'C4' : 'C3'
    const n = await uno(a, `select count(*)::int n from padel_bloques where cancha_id = '${libre}' and inicio = '${DIA} 10:00'`)
    expect(n.n).toBe(0)
  })

  it('veinte pedidos simultáneos del mismo horario dejan un solo bloque', async () => {
    const [j1] = await jugadores()
    const sesiones = await Promise.all(Array.from({ length: 20 }, () => conectar()))
    const rs = await Promise.all(sesiones.map((s) => comando(s, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1, '15:00'))))
    await Promise.all(sesiones.map((s) => s.end()))
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
  })

  it('una clase sin profesor no existe ni escribiendo en la tabla como administrador', async () => {
    await expect(uno(a, `insert into padel_bloques (tipo, cancha_id, inicio, fin, estado, creado_en) values ('particular','C4','${DIA} 10:00','${DIA} 11:00','Confirmada', now())`)).rejects.toThrow(/clase_con_profesor/)
  })

  it('la restricción de la base frena la superposición aunque se saltee el motor', async () => {
    await expect(uno(a, `insert into padel_bloques (tipo, cancha_id, personal_id, inicio, fin, estado, creado_en)
      select tipo, 'C4', personal_id, inicio, fin, estado, creado_en from padel_bloques where nota = 'Clase de recuperación'`)).rejects.toThrow(/personal_sin_superposicion|clase_con_grupo/)
  })
})

describe('Idempotencia', () => {
  it('repetir el comando tras perder la respuesta devuelve el mismo resultado sin duplicar', async () => {
    const [j1] = await jugadores(); const id = randomUUID()
    const r1 = await comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)
    const f = await foto(a)
    const r2 = await comando(b, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)
    expect(r2).toEqual({ ...r1, repetido: true })
    expect(await foto(a)).toEqual(f)
  })
  it('los dos envíos simultáneos del mismo id también dejan un solo efecto', async () => {
    const [j1] = await jugadores(); const id = randomUUID()
    const rs = await Promise.all([a, b].map((s) => comando(s, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)))
    expect(rs.map((r) => r.id)[0]).toBe(rs[1].id)
    expect(rs.filter((r) => r.repetido)).toHaveLength(1)
  })
  it('el mismo id con otros datos se rechaza sin escrituras', async () => {
    const [j1] = await jugadores(); const id = randomUUID()
    await comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)
    const f = await foto(a)
    const r = await comando(a, 'recepcion', 'crear_bloque', null, pedido('C3', 'A', j1, '12:00'), id)
    expect(r.codigo).toBe('COMANDO_REUTILIZADO')
    expect(await foto(a)).toEqual(f)
  })
  it('otra persona no puede recuperar el resultado de un comando ajeno', async () => {
    const [j1] = await jugadores(); const id = randomUUID()
    await comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)
    expect((await comando(a, 'direccion', 'crear_bloque', null, pedido('C4', 'B', j1), id)).codigo).toBe('COMANDO_REUTILIZADO')
  })
})

describe('Revisiones y rollback', () => {
  it('dos sesiones confirman la misma revisión: una aplica y la otra recibe el conflicto', async () => {
    const p = await uno(a, `select id, revision from padel_bloques where tipo = 'alquiler' and estado = 'Pendiente' limit 1`)
    const rs = await Promise.all([a, b].map((s) => comando(s, 'recepcion', 'registrar_sena', p.revision, { bloque_id: p.id })))
    expect(rs.filter((r) => r.ok)).toHaveLength(1)
    expect(rs.find((r) => !r.ok)!.codigo).toBe('REVISION_DESACTUALIZADA')
    const n = await uno(a, `select count(*)::int n from padel_ingresos where bloque_id = $1 and concepto = 'seña'`, [p.id])
    expect(n.n).toBe(1)
  })
  it('un rechazo conserva íntegro el estado confirmado', async () => {
    const f = await foto(a)
    const p = await uno(a, `select id from padel_bloques where tipo = 'alquiler' and estado = 'Pendiente' limit 1`)
    expect((await comando(a, 'recepcion', 'registrar_sena', 99, { bloque_id: p.id })).codigo).toBe('REVISION_DESACTUALIZADA')
    expect(await foto(a)).toEqual(f)
  })
  it('un error después de la primera escritura revierte bloque, evento y comando', async () => {
    const [j1] = await jugadores(); const id = randomUUID(); const f = await foto(a)
    await uno(a, `set padel.fallo = 'despues_de_reservar'`)
    await expect(comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)).rejects.toThrow(/Falla provocada/)
    await uno(a, `reset padel.fallo`)
    expect(await foto(a)).toEqual(f)
    expect((await uno(a, 'select count(*)::int n from padel_comandos where id = $1', [id])).n).toBe(0)
    // y el mismo id se puede reintentar
    expect((await comando(a, 'recepcion', 'crear_bloque', null, pedido('C4', 'B', j1), id)).ok).toBe(true)
  })
  it('si un torneo falla a mitad de camino no queda ningún alquiler desplazado', async () => {
    const pl = await uno(a, `select id from padel_planes where estado = 'Pendiente'`); const f = await foto(a)
    const rev = (await uno(a, 'select revision from padel_agenda')).revision
    await uno(a, `set padel.fallo = 'despues_de_reservar'`)
    await expect(comando(a, 'direccion', 'aplicar_plan', rev, { plan_id: pl.id, motivo: 'Prueba de falla' })).rejects.toThrow(/Falla provocada/)
    await uno(a, `reset padel.fallo`)
    expect(await foto(a)).toEqual(f)
  })
})

describe('Caso de aceptación del briefing', () => {
  it('particular con Profesor B a las 22 en Cancha 4: superposición del profesor', async () => {
    const [j1] = await jugadores(); const f = await foto(a)
    const r = await comando(a, 'recepcion', 'crear_bloque', null, { ...pedido('C4', 'B', j1, '22:00'), nivel_id: 'avanzado', fecha: VIERNES })
    expect(r.codigo).toBe('SUPERPOSICION_PROFESOR')
    expect(r.mensaje).toBe('Profesor B ya tiene Avanzado en Cancha 2 de 21 a 22:30.')
    expect(await foto(a)).toEqual(f)
  })
  it('particular a las 19 en Cancha 1, a 1 h del umbral y con 90 minutos antes: mantenimiento vencido', async () => {
    const [j1] = await jugadores()
    const r = await comando(a, 'recepcion', 'crear_bloque', null, { ...pedido('C1', 'B', j1, '19:00'), fecha: VIERNES })
    expect(r.codigo).toBe('MANTENIMIENTO_VENCIDO')
    expect(r.mensaje).toMatch(/Cancha 1 llega a 60,5 h .*17:30 a 19.* 60 h/)
  })
})
