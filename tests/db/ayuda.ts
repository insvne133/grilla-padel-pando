import { randomUUID } from 'node:crypto'
import pg from 'pg'

// Reloj fijo: martes 29 de diciembre de 2026, 15:20, hora de Montevideo.
export const RELOJ = '2026-12-29 15:20'
export const HOY = '2026-12-29'
export const VIERNES = '2027-01-01'

const base = process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres'
export const URL_PRUEBAS = base.replace(/\/[^/?]+(\?|$)/, `/${process.env.BASE_PRUEBAS ?? 'padel_pruebas'}$1`)

export type Rol = 'direccion' | 'coordinacion' | 'recepcion' | 'profesor.a' | 'profesor.b' | 'jugador1' | 'jugador2'
export type Respuesta = { ok: boolean; codigo?: string; mensaje: string; id?: string; repetido?: boolean; [k: string]: unknown }

export async function conectar(reloj = RELOJ) {
  const c = new pg.Client({ connectionString: URL_PRUEBAS })
  await c.connect()
  await c.query(`set padel.reloj = '${reloj}'`)
  return c
}

/** Datos de ejemplo recién cargados, siempre con el mismo reloj. */
export async function sembrar() {
  const c = await conectar()
  await c.query('select padel.sembrar($1)', [HOY])
  await c.end()
}

const ids = new Map<Rol, string>()
/** Ejecuta como lo haría la API: rol authenticated y el usuario en el token. */
export async function como(c: pg.Client, rol: Rol | null) {
  if (!rol) {
    await c.query(`reset role; set request.jwt.claims = ''`)
    return
  }
  if (!ids.has(rol)) {
    await c.query('reset role')
    const r = await c.query('select id from auth.users where email = $1', [`${rol}@demo.pandopadel.uy`])
    ids.set(rol, r.rows[0].id)
  }
  await c.query(`set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: ids.get(rol), role: 'authenticated' })}'`)
}

export async function comando(c: pg.Client, rol: Rol, tipo: string, revision: number | null, datos: object, id: string = randomUUID()): Promise<Respuesta> {
  await como(c, rol)
  const r = await c.query('select public.padel_comando($1, $2, $3, $4) as r', [id, tipo, revision, JSON.stringify(datos)])
  await como(c, null)
  return r.rows[0].r
}

/** Consulta como administrador, para inspeccionar el estado real. */
export async function uno<T = any>(c: pg.Client, sql: string, valores: unknown[] = []): Promise<T> {
  await como(c, null)
  return (await c.query(sql, valores)).rows[0] as T
}

/** Huella de todo el estado confirmado. Si un rechazo escribiera algo, cambia. */
export async function foto(c: pg.Client) {
  const tablas = ['bloques', 'eventos', 'inscripciones', 'grupos', 'canchas', 'uso', 'ingresos', 'horas', 'avisos', 'excepciones', 'planes', 'torneos', 'liquidaciones', 'ajustes', 'agenda']
  const partes = tablas.map((t) => `(select coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from public.padel_${t} x) as ${t}`)
  return uno(c, `select ${partes.join(', ')}`)
}

export { randomUUID }
