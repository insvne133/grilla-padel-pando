import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type pg from 'pg'
import { comando, como, conectar, foto, sembrar, type Rol } from './ayuda'

// Operaciones al azar, con semilla fija, y después de cada una se controlan reglas que nunca se pueden romper.
// Los controles se calculan acá, sin usar las funciones del motor.

let c: pg.Client
beforeAll(async () => { c = await conectar() })
afterAll(async () => { await c.end() })

const azar = (semilla: number) => () => { semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const filas = async (sql: string, v: unknown[] = []) => { await como(c, null); return (await c.query(sql, v)).rows as any[] }

/** Cada consulta busca una violación. Tiene que volver vacía. */
const NUNCA: Record<string, string> = {
  'dos bloques a la vez en una cancha o con una persona': `select a.id from padel_bloques a join padel_bloques b on a.id < b.id and a.ocupa and b.ocupa and a.inicio < b.fin and b.inicio < a.fin and (a.cancha_id = b.cancha_id or a.personal_id = b.personal_id)`,
  'más horas por día que el máximo': `select 1 from padel_bloques b join padel_personal p on p.id = b.personal_id where b.ocupa group by p.id, p.horas_max_dia, b.inicio::date having sum(extract(epoch from b.fin - b.inicio)) / 3600 > p.horas_max_dia`,
  'cobros de un alquiler que no cierran con su estado': `select b.id, b.estado, b.precio, s.n from padel_bloques b left join lateral (select coalesce(sum(importe), 0) n from padel_ingresos where bloque_id = b.id) s on true where b.tipo = 'alquiler'
    and not case b.estado when 'Pendiente' then s.n = 0 when 'Confirmada' then s.n = b.sena when 'Jugada' then s.n = b.precio_jugador * b.jugadores when 'Ausente' then s.n = b.sena else s.n in (0, b.sena) end`,
  // Desde el día de los datos de ejemplo: lo anterior está dentro del saldo inicial de cada cancha.
  'uso contado distinto de lo jugado': `select b.id from padel_bloques b left join padel_uso u on u.bloque_id = b.id and u.tipo = 'uso' where b.tipo <> 'mantenimiento' and b.inicio >= '2026-12-29' and
    (b.estado in ('Jugada','Dictada','Ausente')) is distinct from (u.id is not null) or u.horas <> extract(epoch from b.fin - b.inicio) / 3600`,
  'horas de profesor sin su clase dictada, o al revés': `select b.id from padel_bloques b left join padel_horas h on h.bloque_id = b.id where b.personal_id is not null and b.tipo not in ('alquiler','mantenimiento') and (b.estado in ('Jugada','Dictada')) is distinct from (h.bloque_id is not null)`,
  'cupo excedido o espera con lugar libre': `select g.id from padel_grupos g join lateral (select count(*) filter (where estado = 'Inscripto') i, count(*) filter (where estado = 'En espera') e from padel_inscripciones where grupo_id = g.id) n on true where n.i > g.cupo or (n.e > 0 and n.i < g.cupo)`,
  'gente en espera sin excepción': `select g.id from padel_grupos g where not archivado and exists (select 1 from padel_inscripciones where grupo_id = g.id and estado = 'En espera') and not exists (select 1 from padel_excepciones where grupo_id = g.id and causa = 'demanda' and estado in ('Abierta','Descartada'))`,
  'desplazado sin excepción': `select b.id from padel_bloques b where estado = 'Desplazada' and not exists (select 1 from padel_excepciones where bloque_id = b.id and estado in ('Abierta','Descartada'))`,
  'excepción abierta sobre un bloque terminado': `select b.id, b.estado, e.causa from padel_excepciones e join padel_bloques b on b.id = e.bloque_id where e.estado = 'Abierta' and b.estado in ('Cancelada','Jugada','Dictada','Realizada','Ausente')`,
  'cancha habilitada por encima del umbral': `select k.id from padel_canchas k where k.estado = 'Habilitada' and (select sum(horas) from padel_uso where cancha_id = k.id) >= k.umbral_horas
    and not exists (select 1 from padel_bloques where cancha_id = k.id and estado in ('Pendiente','Confirmada') and inicio <= padel.ahora() and fin > padel.ahora())`,
  'cancha en mantenimiento sin haber llegado al umbral': `select k.id from padel_canchas k where k.estado = 'En mantenimiento' and (select sum(horas) from padel_uso where cancha_id = k.id) < k.umbral_horas`,
}

/** Horas seguidas: las pausas menores al descanso no cortan la cuenta. Solo se juzgan los días que tocó el azar. */
async function sinDescanso() {
  const b = await filas(`select b.personal_id p, p.descanso_min d, b.inicio::date::text f, extract(epoch from b.inicio::time) / 60 a, extract(epoch from b.fin - b.inicio) / 60 m from padel_bloques b join padel_personal p on p.id = b.personal_id where b.ocupa order by 1, b.inicio`)
  const mal: string[] = []; let k = '', fin = 0, suma = 0, n = 0
  for (const x of b) {
    const seguido = k === x.p + x.f && Number(x.a) - fin < x.d
    suma = seguido ? suma + Number(x.m) : Number(x.m); n = seguido ? n + 1 : 1
    if (n > 1 && suma > 180) mal.push(`${x.p} ${x.f}`)
    k = x.p + x.f; fin = Number(x.a) + Number(x.m)
  }
  return mal
}

describe('Operaciones al azar', () => {
  it.each([11, 42, 2027])('300 operaciones con la semilla %i no rompen ninguna regla', async (semilla) => {
    const r = azar(semilla); const de = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]
    await sembrar()
    let minutos = 0; const reloj = async () => c.query(`set padel.reloj = '${new Date(Date.UTC(2026, 11, 29, 15, 20) + minutos * 60000).toISOString().slice(0, 19).replace('T', ' ')}'`)
    await como(c, null); await reloj()
    const jugadores = (await filas('select id from padel_jugadores')).map((x) => x.id); const tareas = (await filas('select id from padel_tareas')).map((x) => x.id)
    const escuela = () => filas(`select b.id, b.inicio, b.cancha_id from padel_bloques b where tipo = 'escuela' and extract(isodow from inicio) = 6 order by 1`)
    const sabados = await escuela(); let aplicados = 0; const codigos = new Set<string>()

    for (let i = 0; i < 300; i++) {
      if (r() < 0.25) { minutos += 30 * Math.ceil(r() * 8); await como(c, null); await reloj() }
      const hoy = new Date(Date.UTC(2026, 11, 29, 15, 20) + minutos * 60000)
      const lugar = () => ({ cancha_id: de(['C1', 'C2', 'C3', 'C4', 'P1', 'P2']), fecha: new Date(hoy.getTime() + Math.floor(r() * 5) * 86400000).toISOString().slice(0, 10), hora: `${String(8 + Math.floor(r() * 16)).padStart(2, '0')}:${de(['00', '30'])}` })
      const bloque = async (donde: string) => de(await filas(`select * from padel_bloques where ${donde} order by inicio, cancha_id limit 25`))
      const rol: Rol = de(['direccion', 'direccion', 'recepcion', 'jugador1']); const motivo = 'Prueba al azar'
      const pedido = async (): Promise<[string, number | null, object] | null> => {
        const jugador_id = de(jugadores)
        switch (de(['alquiler', 'alquiler', 'clase', 'mant', 'sena', 'sena', 'cerrar', 'cerrar', 'cerrar', 'ausente', 'cancelar', 'personal', 'alta', 'alta', 'baja', 'mover', 'torneo', 'plan', 'plan', 'resolver', 'resolver', 'resolver', 'ausencia', 'anular', 'ficha', 'registrar'])) {
          case 'alquiler': return ['crear_alquiler', null, { ...lugar(), jugador_id, jugadores: 2 + Math.floor(r() * 3), duracion: de([60, 90]) }]
          case 'clase': return ['crear_bloque', null, { ...lugar(), tipo: 'particular', jugador_id, jugadores: 1, nivel_id: de(['iniciacion', 'intermedio', 'avanzado', 'pickleball']), personal_id: de(['A', 'B', 'C']) }]
          case 'mant': return ['crear_bloque', null, { ...lugar(), tipo: 'mantenimiento', tarea_id: de(tareas), personal_id: (await filas(`select id from padel_personal where puesto = 'cancha' limit 1`))[0].id }]
          case 'sena': { const b = await bloque(`estado = 'Pendiente' and inicio > padel.ahora()`); return b && ['registrar_sena', b.revision, { bloque_id: b.id }] }
          case 'cerrar': { const b = await bloque(`estado = 'Confirmada' and fin <= padel.ahora()`); return b && [b.tipo === 'alquiler' ? 'marcar_jugada' : 'cerrar_bloque', b.revision, { bloque_id: b.id }] }
          case 'ausente': { const b = await bloque(`estado = 'Confirmada' and tipo = 'alquiler' and inicio <= padel.ahora() + interval '1 hour'`); return b && ['marcar_ausente', b.revision, { bloque_id: b.id }] }
          case 'cancelar': { const b = await bloque(`estado in ('Pendiente','Confirmada','Desplazada') and inicio > padel.ahora() - interval '1 day'`); return b && ['cancelar', b.revision, { bloque_id: b.id, motivo }] }
          case 'personal': { const b = await bloque(`estado = 'Confirmada' and tipo <> 'alquiler' and inicio > padel.ahora()`); return b && ['asignar_personal', b.revision, { bloque_id: b.id, personal_id: de(['A', 'B', 'C']) }] }
          case 'alta': { const g = de(await filas('select id, revision from padel_grupos where not archivado order by nombre')); return ['inscribir', g.revision, { grupo_id: g.id, jugador_id }] }
          case 'baja': { const x = de(await filas(`select i.id, g.revision from padel_inscripciones i join padel_grupos g on g.id = i.grupo_id where i.estado <> 'Baja' order by i.orden`)); return ['baja', x.revision, { inscripcion_id: x.id }] }
          case 'mover': { const b = await bloque(`estado in ('Pendiente','Confirmada','Desplazada') and inicio > padel.ahora()`); return b && ['crear_plan', null, { nombre: 'Mover', motivo, cambios: [{ operacion: 'mover', bloque_id: b.id, datos: lugar() }] }] }
          case 'torneo': { const l = lugar(); return ['crear_torneo', null, { nombre: 'Copa', categorias: ['Mixta'], canchas: [l.cancha_id], ventanas: [{ fecha: l.fecha, desde: l.hora, hasta: '24:00' }] }] }
          case 'plan': { const p = de(await filas(`select id, revision, (select revision from padel_agenda) agenda from padel_planes where estado = 'Pendiente' order by codigo desc limit 3`)); return p && (r() < 0.8 ? ['aplicar_plan', p.agenda, { plan_id: p.id, motivo }] : ['rechazar_plan', p.revision, { plan_id: p.id, motivo }]) }
          case 'resolver': {
            const e = de(await filas(`select id, revision from padel_excepciones where estado = 'Abierta' order by creado_en, descripcion limit 10`)); if (!e) return null
            await como(c, 'direccion'); const a = de((await c.query('select padel_alternativas($1) a', [e.id])).rows[0].a as object[])
            return a ? ['resolver_excepcion', e.revision, { excepcion_id: e.id, alternativa: a, motivo }] : null
          }
          case 'ausencia': { const p = de(await filas(`select id, revision from padel_personal where puesto = 'profesor' order by id`)); const { fecha } = lugar(); return ['guardar_ausencia', p.revision, { personal_id: p.id, desde: fecha, hasta: fecha, motivo }] }
          case 'anular': { const a = de(await filas('select id from padel_ausencias where not anulada')); return a && ['anular_ausencia', null, { ausencia_id: a.id }] }
          case 'ficha': { const k = de(await filas('select id, revision from padel_canchas order by id')); return ['guardar_cancha', k.revision, { cancha_id: k.id, umbral_horas: de([55, 60, 80, 100]), estado: de(['Habilitada', 'Habilitada', 'Cerrada', 'En mantenimiento']) }] }
          default: { const k = de(await filas('select id, deporte, revision from padel_canchas order by id')); return ['registrar_mantenimiento', k.revision, { cancha_id: k.id, tarea_id: k.deporte === 'padel' ? 'cepillado' : 'superficie', personal_id: (await filas(`select id from padel_personal where puesto = 'cancha' limit 1`))[0].id }] }
        }
      }
      const p = await pedido(); if (!p) continue
      const antes = await foto(c)
      let x; try { x = await comando(c, rol, ...p) } catch (e: any) { if (e.code !== '42501') throw new Error(`${p[0]} ${JSON.stringify(p[2])}: ${e.message}`); await como(c, null); continue }
      const donde = `paso ${i}, ${rol} ${p[0]} ${JSON.stringify(p[2])} → ${x.mensaje}`
      if (x.ok) aplicados++; else { codigos.add(x.codigo!); expect(await foto(c), donde).toEqual(antes) }
      expect(x.mensaje, donde).not.toContain('formato inválido')
      for (const [que, sql] of Object.entries(NUNCA)) { const m = await filas(sql); if (m.length) throw new Error(`${que}: ${JSON.stringify(m.slice(0, 2))}\n${donde}`) }
      const s = await sinDescanso(); if (s.length) throw new Error(`sin descanso ${s}\n${donde}`)
    }
    expect((await escuela()).filter((e) => sabados.some((s) => s.id === e.id))).toEqual(sabados)
    expect(aplicados).toBeGreaterThan(80); expect(codigos.size).toBeGreaterThan(8)
  }, 120_000)
})
