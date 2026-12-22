// Alta pública de jugadores. Crea la cuenta ya confirmada (no se envía ningún correo) y le asigna el rol desde la base.
// La clave service_role vive en el entorno de Supabase: nunca llega al navegador ni al repositorio.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const responder = (estado: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { mensaje: 'Método no permitido.' })
  let d: { email?: unknown; clave?: unknown; nombre?: unknown }
  try { d = await req.json() } catch { return responder(400, { mensaje: 'Datos mal formados.' }) }
  const email = String(d.email ?? '').trim().toLowerCase()
  const clave = String(d.clave ?? '')
  const nombre = String(d.nombre ?? '').trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder(400, { campo: 'email', mensaje: 'Escribí un correo válido.' })
  if (clave.length < 8 || clave.length > 72) return responder(400, { campo: 'clave', mensaje: 'La contraseña va de 8 a 72 caracteres.' })
  if (nombre.length < 2 || nombre.length > 60) return responder(400, { campo: 'nombre', mensaje: 'El alias va de 2 a 60 caracteres.' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: altas } = await admin.rpc('padel_altas_recientes')
  if ((altas ?? 0) >= 30) return responder(429, { mensaje: 'Hubo muchas altas en la última hora. Probá más tarde.' })

  const { data, error } = await admin.auth.admin.createUser({ email, password: clave, email_confirm: true })
  if (error || !data.user) {
    const repetido = error?.code === 'email_exists'
    return responder(repetido ? 409 : 400, { campo: repetido ? 'email' : undefined, mensaje: repetido ? 'Ya hay una cuenta con ese correo. Ingresá con tu contraseña.' : 'No pudimos crear la cuenta. Probá de nuevo.' })
  }
  // El rol no viaja en el pedido: la función de la base solo sabe dar de alta jugadores.
  const alta = await admin.rpc('padel_alta_jugador', { p_user: data.user.id, p_nombre: nombre })
  if (alta.error) {
    await admin.auth.admin.deleteUser(data.user.id) // sin perfil no queda cuenta a medias
    return responder(500, { mensaje: 'No pudimos crear la cuenta. Probá de nuevo.' })
  }
  return responder(200, { ok: true })
})
