// Contra el proyecto real de Supabase: Auth, API REST, RLS y la función de registro, con dos cuentas de jugador.
// Usa solo la clave pública, igual que el navegador. Al terminar restaura los datos de ejemplo.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const URL = process.env.VITE_SUPABASE_URL!, CLAVE = process.env.VITE_SUPABASE_ANON_KEY!
const nuevo = () => createClient(URL, CLAVE, { auth: { persistSession: false } })
const entrar = async (quien: string) => {
  const c = nuevo()
  const { error } = await c.auth.signInWithPassword({ email: `${quien}@demo.pandopadel.uy`, password: 'PandoDemo2026' })
  if (error) throw error
  return c
}
const comando = async (c: SupabaseClient, tipo: string, revision: number | null, datos: object, id = randomUUID()) => {
  const { data, error } = await c.rpc('padel_comando', { p_id: id, p_tipo: tipo, p_revision: revision, p_datos: datos })
  if (error) throw error
  return data as { ok: boolean; id?: string; codigo?: string; mensaje: string; repetido?: boolean }
}
const enDias = (n: number) => new Date(Date.now() - 3 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10)

let j1: SupabaseClient, j2: SupabaseClient, rec: SupabaseClient, dir: SupabaseClient, prof: SupabaseClient
beforeAll(async () => {
  [j1, j2, rec, dir, prof] = await Promise.all(['jugador1', 'jugador2', 'recepcion', 'direccion', 'profesor.b'].map(entrar))
  const { error } = await dir.rpc('padel_restaurar_demo')
  if (error) throw error
}, 60_000)
afterAll(async () => { await dir?.rpc('padel_restaurar_demo') }, 60_000)

describe('Dos jugadores', () => {
  it('cada uno lee solo lo suyo, también si pide el id del otro', async () => {
    const [a, b] = await Promise.all([j1, j2].map(async (c) => (await c.from('padel_bloques').select('id, jugador_id')).data!))
    expect(a.length).toBeGreaterThan(0); expect(b.length).toBeGreaterThan(0)
    expect(new Set(a.map((x) => x.jugador_id)).size).toBe(1); expect(new Set(b.map((x) => x.jugador_id)).size).toBe(1)
    expect(a[0].jugador_id).not.toBe(b[0].jugador_id)
    expect((await j2.from('padel_bloques').select('*').eq('id', a[0].id)).data).toEqual([])
    expect((await j1.from('padel_jugadores').select('*')).data).toHaveLength(1)
  })
  it('no escriben en las tablas ni con la API directa', async () => {
    const propio = (await j1.from('padel_bloques').select('id').limit(1)).data![0].id
    expect((await j1.from('padel_bloques').update({ precio: 1 }).eq('id', propio)).error?.code).toBe('42501')
    expect((await j1.from('padel_bloques').delete().eq('id', propio)).error?.code).toBe('42501')
    expect((await j1.from('padel_perfiles').update({ rol: 'direccion' }).neq('rol', 'x')).error?.code).toBe('42501')
  })
  it('uno no cancela la reserva del otro', async () => {
    const b = (await j1.from('padel_bloques').select('id, revision').eq('estado', 'Confirmada').eq('tipo', 'alquiler').gt('inicio', enDias(1)).limit(1)).data![0]
    const r = await comando(j2, 'cancelar', b.revision, { bloque_id: b.id }).catch((e) => ({ ok: false, mensaje: e.message }))
    expect(r.ok).toBe(false)
    expect((await j1.from('padel_bloques').select('estado').eq('id', b.id)).data![0].estado).toBe('Confirmada')
  })
  it('piden el mismo turno a la vez y queda una sola reserva', async () => {
    const pedido = { cancha_id: 'C4', fecha: enDias(6), hora: '08:00', duracion: 60, jugadores: 4 }
    const r = await Promise.all([comando(j1, 'crear_alquiler', null, pedido), comando(j2, 'crear_alquiler', null, pedido)])
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    const ocupa = (await nuevo().rpc('padel_disponibilidad', { p_fecha: pedido.fecha })).data.filter((x: any) => x.cancha_id === 'C4' && x.inicio.includes('T08:00'))
    expect(ocupa).toHaveLength(1)
  })
  it('repetir el mismo comando no reserva dos veces', async () => {
    const id = randomUUID(), pedido = { cancha_id: 'C4', fecha: enDias(6), hora: '10:00', duracion: 60, jugadores: 2 }
    const a = await comando(j1, 'crear_alquiler', null, pedido, id), b = await comando(j1, 'crear_alquiler', null, pedido, id)
    expect(a.ok).toBe(true); expect(b.id).toBe(a.id)
    expect((await j1.from('padel_bloques').select('id').eq('inicio', `${pedido.fecha}T10:00:00`)).data).toHaveLength(1)
  })
})

describe('Roles', () => {
  it('recepción no lee tarifas ni liquidación', async () => {
    expect((await rec.from('padel_tarifas').select('*')).data).toEqual([])
    expect((await rec.rpc('padel_liquidacion', { p_periodo: enDias(-31).slice(0, 7) })).error?.code).toBe('42501')
    expect((await dir.from('padel_tarifas').select('*')).data!.length).toBeGreaterThan(0)
  })
  it('un profesor lee solo sus bloques', async () => {
    expect([...new Set((await prof.from('padel_bloques').select('personal_id')).data!.map((x) => x.personal_id))]).toEqual(['B'])
  })
  it('un visitante ve disponibilidad sin nombres y ninguna tabla', async () => {
    const v = nuevo()
    expect((await v.from('padel_bloques').select('*')).error?.code).toBe('42501')
    const d = (await v.rpc('padel_disponibilidad', { p_fecha: enDias(1) })).data
    expect(Object.keys(d[0] ?? { cancha_id: 0, inicio: 0, fin: 0, actividad: 0 })).toEqual(['cancha_id', 'inicio', 'fin', 'actividad'])
  })
})

describe('Registro', () => {
  const alta = (body: object) => fetch(`${URL}/functions/v1/registro-jugador`, { method: 'POST', headers: { apikey: CLAVE, Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  it('rechaza datos inválidos indicando el campo', async () => {
    const r = await alta({ email: 'sin-arroba', clave: 'PandoDemo2026', nombre: 'Prueba' })
    expect(r.status).toBe(400); expect((await r.json()).campo).toBe('email')
  })
  // Deja una cuenta creada: se corre a pedido con PROBAR_ALTA=1.
  it.runIf(process.env.PROBAR_ALTA)('crea siempre un jugador, aunque el pedido diga otro rol', async () => {
    const email = `alta-${randomUUID().slice(0, 8)}@demo.pandopadel.uy`
    const r = await alta({ email, clave: 'PandoDemo2026', nombre: 'Alta de prueba', rol: 'direccion' })
    expect(await r.json()).toEqual({ ok: true })
    const c = nuevo(); await c.auth.signInWithPassword({ email, password: 'PandoDemo2026' })
    expect((await c.rpc('padel_mi_perfil')).data.rol).toBe('jugador')
    expect((await c.from('padel_tarifas').select('*')).data).toEqual([])
  })
})
