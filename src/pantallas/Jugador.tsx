import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { textoInvitacion } from '../dominio/compartir.ts'
import { calcularAlquiler, plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaDe, fechaLarga, momentoCorto, textoTramo } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { traerGrupos } from '../lib/consultas.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import type { Cancha } from '../lib/tipos.ts'
import { DiaDisponible } from '../ui/DiaDisponible.tsx'
import { Aviso, Boton, Compartir, Estado, Etiqueta, Pestanas, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'
import { Cupo, horarioGrupo } from './Clases.tsx'

export function Reservar() {
  const cat = useCatalogo()
  const navegar = useNavigate()
  const [fecha, setFecha] = useState(fechaDe(ahoraEnClub()))
  const [turno, setTurno] = useState<{ c: Cancha; hora: string; duracion: number } | null>(null)
  const [jugadores, setJugadores] = useState<'2' | '3' | '4'>('4')
  const { aviso, setAviso, enviando, enviar } = useComando()
  const p = turno && calcularAlquiler(cat, { deporte: turno.c.deporte, fecha, hora: turno.hora, duracion: turno.duracion, jugadores: Number(jugadores) })
  const reservar = async () => { const r = await enviar('crear_alquiler', null, { cancha_id: turno!.c.id, fecha, hora: turno!.hora, duracion: turno!.duracion, jugadores: Number(jugadores) }); if (r?.ok) navegar('/mis-reservas') }
  return (
    <>
      <Titulo>Reservá tu cancha</Titulo>
      <DiaDisponible fecha={fecha} onFecha={setFecha} onElegir={(c, hora, duracion) => { setAviso(null); setTurno({ c, hora, duracion }) }} />
      <Ventana titulo="Confirmá tu reserva" abierta={!!turno} onCerrar={() => setTurno(null)}>
        {turno && p && <div className="space-y-5">
          <p className="text-lg"><b>{turno.c.nombre}</b><br /><span className="inline-block first-letter:uppercase">{fechaLarga(fecha)}</span> a las {turno.hora}, {turno.duracion} minutos</p>
          <div><p className="mb-1 text-sm font-bold text-cancha">¿Cuántos juegan?</p><Pestanas etiqueta="Jugadores" valor={jugadores} onCambio={setJugadores} opciones={[{ id: '2', nombre: '2 jugadores' }, { id: '3', nombre: '3' }, { id: '4', nombre: '4' }]} /></div>
          <dl className="hoja p-4"><div className="flex items-baseline justify-between"><dt>Por jugador</dt><dd className="font-titulo text-3xl font-extrabold text-cancha">{plata(p.porJugador)}</dd></div><div className="flex justify-between"><dt>Cancha, franja {p.franja}</dt><dd>{plata(p.precio)}</dd></div><div className="flex justify-between"><dt>Seña para confirmar</dt><dd className="font-bold">{plata(p.sena)}</dd></div>{p.diferencia > 0 && <p className="mt-2 text-sm text-gris">Se redondea hacia arriba a múltiplos de {plata(cat.redondeo)}.</p>}</dl>
          <p>Queda Pendiente hasta que recepción registre la seña. Si cancelás con más de {cat.cancelacion_horas} horas, te la devolvemos.</p>
          <Aviso aviso={aviso} onActualizar={() => { setAviso(null); setTurno(null); window.dispatchEvent(new Event('padel:cambio')) }} />
          <Boton variante="verde" className="min-h-14 w-full text-base" cargando={enviando} onClick={reservar}>Reservar</Boton>
        </div>}
      </Ventana>
    </>
  )
}

type Mia = { id: string; numero: number; cancha_id: string; tipo: string; inicio: string; fin: string; estado: string; jugadores: number; precio: number; precio_jugador: number | null; sena: number | null; revision: number }

export function MisReservas() {
  const ahora = ahoraEnClub()
  // Consulta directa a la tabla: RLS devuelve solo las propias.
  const d = useDatos(async () => {
    const [bloques, avisos] = await Promise.all([
      leer<Mia[]>(supabase.from('padel_bloques').select('id,numero,cancha_id,tipo,inicio,fin,estado,jugadores,precio,precio_jugador,sena,revision').order('inicio', { ascending: false })),
      leer<{ id: string; texto: string; creado_en: string }[]>(supabase.from('padel_avisos').select('id,texto,creado_en').order('creado_en', { ascending: false }).limit(5)),
    ])
    return { bloques, avisos }
  }, [])
  const vivas = d.datos?.bloques.filter((b) => ['Pendiente', 'Confirmada', 'Desplazada'].includes(b.estado) && b.fin > ahora).reverse() ?? []
  const pasadas = d.datos?.bloques.filter((b) => !vivas.includes(b)) ?? []
  return (
    <>
      <Titulo>Mis reservas</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {!!d.datos?.avisos.length && <section className="mb-5 rounded-md border-l-[6px] border-pelota bg-[#fdf8d8] p-4"><h2 className="font-bold">Avisos del club</h2><ul className="mt-1 space-y-2">{d.datos.avisos.map((a) => <li key={a.id}>{a.texto}<span className="block text-sm text-gris">{momentoCorto(a.creado_en)}</span></li>)}</ul></section>}
      {d.datos && vivas.length === 0 && <Vacio titulo="No tenés reservas próximas"><Link to="/reservar" className="font-bold text-cancha underline underline-offset-4">Elegí un turno libre</Link></Vacio>}
      <ul className="space-y-4">{vivas.map((b) => <Reserva key={b.id} b={b} onActualizar={d.recargar} />)}</ul>
      {pasadas.length > 0 && <section className="mt-8"><h2 className="mb-2 text-lg font-bold">Anteriores</h2><ul>{pasadas.map((b) => <li key={b.id} className="flex items-center justify-between gap-3 border-b border-linea py-3"><span><Lugar b={b} /></span><Etiqueta>{b.estado}</Etiqueta></li>)}</ul></section>}
    </>
  )
}

function Lugar({ b }: { b: Mia }) {
  const cat = useCatalogo()
  return <><span className="block font-bold first-letter:uppercase">{fechaLarga(fechaDe(b.inicio))}</span>{textoTramo(b)} · {cat.canchas.find((c) => c.id === b.cancha_id)?.nombre}{b.tipo === 'particular' ? ' · clase particular' : ''}</>
}

function Reserva({ b, onActualizar }: { b: Mia; onActualizar: () => void }) {
  const cat = useCatalogo()
  const [cancelar, setCancelar] = useState(false)
  const { aviso, setAviso, enviando, enviar } = useComando()
  const horas = (Date.parse(b.inicio + 'Z') - Date.parse(ahoraEnClub() + 'Z')) / 3_600_000
  return (
    <li className="hoja space-y-4 p-4">
      <div className="flex items-start justify-between gap-3"><p className="text-lg"><Lugar b={b} /></p><Etiqueta>{b.estado}</Etiqueta></div>
      <p>{plata(b.precio)}{b.precio_jugador ? ` en total, ${plata(b.precio_jugador)} por jugador entre ${b.jugadores}` : ''}.{b.estado === 'Pendiente' && b.sena ? ` Dejá la seña de ${plata(b.sena)} en recepción para confirmarla.` : ''}{b.estado === 'Desplazada' ? ' El club necesitó ese horario. Recepción te va a ofrecer otro lugar.' : ''}</p>
      {b.tipo === 'alquiler' && b.estado !== 'Desplazada' && <Compartir texto={textoInvitacion({ ...b, cancha: cat.canchas.find((c) => c.id === b.cancha_id)!.nombre })} />}
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      {b.tipo === 'alquiler' && horas > 0 && (!cancelar ? <Boton variante="texto" className="px-0" onClick={() => setCancelar(true)}>Cancelar reserva</Boton> : (
        <div className="space-y-3 rounded-md border border-linea p-3"><p>{b.estado !== 'Confirmada' ? 'La cancha queda libre para otra persona.' : horas > cat.cancelacion_horas ? `Faltan más de ${cat.cancelacion_horas} horas: te devolvemos la seña de ${plata(b.sena!)}.` : `Faltan ${cat.cancelacion_horas} horas o menos: se pierde la seña de ${plata(b.sena!)}.`}</p><div className="flex gap-2"><Boton variante="peligro" cargando={enviando} onClick={() => enviar('cancelar', b.revision, { bloque_id: b.id })}>Sí, cancelar</Boton><Boton variante="texto" onClick={() => setCancelar(false)}>Volver</Boton></div></div>
      ))}
    </li>
  )
}

export function MisClases() {
  const d = useDatos(async () => { const [grupos, mias] = await Promise.all([traerGrupos(), leer<{ id: string; grupo_id: string; estado: string }[]>(supabase.from('padel_inscripciones').select('id,grupo_id,estado').neq('estado', 'Baja'))]); return { grupos, mias } }, [])
  const orden = [...(d.datos?.grupos ?? [])].sort((a, b) => Number(!!d.datos!.mias.find((m) => m.grupo_id === b.id)) - Number(!!d.datos!.mias.find((m) => m.grupo_id === a.id)))
  return (
    <>
      <Titulo bajada="Anotate en un grupo. Si está completo, entrás a la lista de espera y subís cuando alguien se baja.">Clases</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos?.grupos.length === 0 && <Vacio titulo="Todavía no hay grupos abiertos" />}
      <ul className="space-y-3">{orden.map((g) => <Clase key={g.id} g={g} mia={d.datos!.mias.find((m) => m.grupo_id === g.id)} onActualizar={d.recargar} />)}</ul>
    </>
  )
}

function Clase({ g, mia, onActualizar }: { g: import('../lib/tipos.ts').Grupo; mia?: { id: string; estado: string }; onActualizar: () => void }) {
  const { aviso, setAviso, enviando, enviar } = useComando()
  const [salir, setSalir] = useState(false)
  const lleno = g.inscriptos >= g.cupo
  return (
    <li className="hoja space-y-3 p-4">
      <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-bold">{g.nombre}</h2>{mia && <Etiqueta>{mia.estado}</Etiqueta>}</div>
      <p><span className="inline-block first-letter:uppercase">{horarioGrupo(g)}</span>, {g.duracion} min. Con {g.profesor} en {g.cancha.toLowerCase()}. <b>{plata(g.cuota)}</b> por mes.</p>
      <Cupo g={g} />
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      {!mia ? <Boton variante={lleno ? 'secundario' : 'verde'} className="min-h-12 w-full" cargando={enviando} onClick={() => enviar('inscribir', g.revision, { grupo_id: g.id })}>{lleno ? 'Entrar a la lista de espera' : 'Anotarme'}</Boton>
        : !salir ? <Boton variante="texto" className="px-0" onClick={() => setSalir(true)}>{mia.estado === 'Inscripto' ? 'Darme de baja' : 'Salir de la lista de espera'}</Boton>
        : <div className="flex flex-wrap items-center gap-2"><p className="w-full">{mia.estado === 'Inscripto' ? 'Tu lugar pasa a la primera persona en espera.' : 'Perdés tu turno en la lista.'}</p><Boton variante="peligro" cargando={enviando} onClick={() => enviar('baja', g.revision, { inscripcion_id: mia.id })}>Confirmar</Boton><Boton variante="texto" onClick={() => setSalir(false)}>Volver</Boton></div>}
    </li>
  )
}
