import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ahoraEnClub, fechaDe } from '../dominio/tiempo.ts'
import { supabase } from '../lib/api.ts'
import { useSesion, type Aviso as TipoAviso } from '../lib/datos.tsx'
import { DiaDisponible } from '../ui/DiaDisponible.tsx'
import { Marca, PlanoCancha } from '../ui/Marca.tsx'
import { Aviso, Campo, Titulo } from '../ui/piezas.tsx'

export function Ingreso() {
  const alta = useLocation().pathname === '/registro'
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [nombre, setNombre] = useState('')
  const [aviso, setAviso] = useState<TipoAviso>(null)
  const [campo, setCampo] = useState<{ campo?: string; mensaje: string } | null>(null)
  const [enviando, setEnviando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    setAviso(null); setCampo(null)
    if (!email.trim() || !clave) return setAviso({ tono: 'conflicto', texto: 'Completá el correo y la contraseña.' })
    setEnviando(true)
    try {
      if (alta) {
        const { error } = await supabase.functions.invoke('registro-jugador', { body: { email, clave, nombre } })
        if (error) {
          const r = await (error.context as Response | undefined)?.json?.().catch(() => null)
          if (r?.mensaje) { setCampo(r); if (!r.campo) setAviso({ tono: 'conflicto', texto: r.mensaje }) } else setAviso({ tono: 'red', texto: 'No pudimos crear la cuenta: revisá tu conexión y volvé a intentar.' })
          return
        }
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave })
      if (error) setAviso(error.status === 400 ? { tono: 'conflicto', texto: 'El correo o la contraseña no coinciden. Revisalos y probá de nuevo.' } : { tono: 'red', texto: 'No pudimos ingresar: revisá tu conexión y volvé a intentar.' })
    } finally { setEnviando(false) }
  }
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(26rem,1fr)]">
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden bg-cancha p-6 text-white lg:p-12">
        <PlanoCancha className="absolute -right-[30%] -bottom-[8%] hidden w-[95%] -rotate-[24deg] text-white/20 lg:block" />
        <div className="relative"><Marca /></div>
        <div className="relative max-w-lg">
          <h1 className="text-3xl leading-tight font-extrabold text-white lg:text-5xl">Cada cancha con su turno, cada clase con su profe</h1>
          <p className="mt-3 text-lg text-white/90">Cuatro canchas de pádel y dos de pickleball, todos los días de 8 a 24.</p>
          <Link to="/canchas-libres" className="mt-6 inline-flex min-h-12 items-center rounded-md bg-cesped-osc px-5 font-titulo font-bold text-white hover:bg-[#16633d]">Ver canchas libres</Link>
        </div>
        <p className="relative hidden text-sm text-white/80 lg:block">Demo con datos de ejemplo. Las personas son alias.</p>
      </section>
      <section className="grid place-items-center p-6">
        <form onSubmit={enviar} noValidate className="w-full max-w-sm space-y-4">
          <h2 className="text-2xl font-extrabold">{alta ? 'Creá tu cuenta de jugador' : 'Ingresá'}</h2>
          {alta && <Campo etiqueta="Nombre o alias" ayuda="Es una demo: no uses tu nombre completo." error={campo?.campo === 'nombre' ? campo.mensaje : undefined}>{(p) => <input {...p} className="campo" autoComplete="nickname" value={nombre} onChange={(e) => setNombre(e.target.value)} />}</Campo>}
          <Campo etiqueta="Correo" error={campo?.campo === 'email' ? campo.mensaje : undefined}>{(p) => <input {...p} type="email" className="campo" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Campo>
          <Campo etiqueta="Contraseña" ayuda={alta ? 'Al menos 8 caracteres.' : undefined} error={campo?.campo === 'clave' ? campo.mensaje : undefined}>{(p) => <input {...p} type="password" className="campo" autoComplete={alta ? 'new-password' : 'current-password'} value={clave} onChange={(e) => setClave(e.target.value)} />}</Campo>
          <Aviso aviso={aviso} />
          <button type="submit" disabled={enviando} className="min-h-12 w-full rounded-md bg-cancha font-titulo font-bold text-white hover:bg-cancha-2 disabled:opacity-60">{enviando ? 'Un momento…' : alta ? 'Crear cuenta e ingresar' : 'Ingresar'}</button>
          <p className="text-gris">{alta ? '¿Ya tenés cuenta? ' : '¿Es tu primera vez? '}<Link className="font-bold text-cancha underline underline-offset-4" to={alta ? '/' : '/registro'}>{alta ? 'Ingresá' : 'Registrate como jugador'}</Link></p>
        </form>
      </section>
    </main>
  )
}

export function Disponibilidad() {
  const { perfil } = useSesion()
  const [fecha, setFecha] = useState(fechaDe(ahoraEnClub()))
  return (
    <>
      <header className="bg-cancha"><div className="mx-auto flex min-h-14 max-w-3xl items-center justify-between px-4"><Marca /><Link to="/" className="flex min-h-11 items-center font-bold text-white underline underline-offset-4">{perfil ? 'Volver' : 'Ingresar'}</Link></div></header>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <Titulo bajada="Para reservar, ingresá o registrate como jugador.">Canchas libres</Titulo>
        <DiaDisponible fecha={fecha} onFecha={setFecha} soloLectura />
      </main>
    </>
  )
}
