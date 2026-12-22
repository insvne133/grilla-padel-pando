import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { plata } from '../dominio/precios.ts'
import { ahoraEnClub, DIAS, DIAS_CORTOS, fechaCorta, fechaDe, horaCorta, aMinutos, sumarDias, textoTramo } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { traerAgenda, traerGrupos, traerJugadores, traerPersonal } from '../lib/consultas.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import type { Grupo } from '../lib/tipos.ts'
import { Asistencia } from '../ui/Asistencia.tsx'
import { Aviso, Boton, Campo, Estado, Etiqueta, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'

export const horarioGrupo = (g: Pick<Grupo, 'dias' | 'hora'>) => `${g.dias.map((d) => DIAS[d - 1]).join(' y ')} a las ${horaCorta(aMinutos(g.hora))}`

/** Lugares del cupo como puntos: se ve de un vistazo cuántos quedan. */
export const Cupo = ({ g }: { g: Grupo }) => (
  <div>
    <div className="flex flex-wrap gap-1" aria-hidden>{Array.from({ length: g.cupo }, (_, i) => <span key={i} className={`size-3.5 rounded-full border-2 border-cancha ${i < g.inscriptos ? 'bg-cancha' : 'bg-white'}`} />)}</div>
    <p className="mt-1 text-sm font-bold">{g.inscriptos < g.cupo ? `${g.cupo - g.inscriptos === 1 ? 'Queda 1 lugar' : `Quedan ${g.cupo - g.inscriptos} lugares`} de ${g.cupo}` : 'Cupo completo'}{g.en_espera > 0 ? ` · ${g.en_espera} en espera` : ''}</p>
  </div>
)

export function Clases() {
  const [q, setQ] = useSearchParams()
  const grupos = useDatos(traerGrupos, [])
  const [abierto, setAbierto] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const pedida = q.get('asistencia')
  const clase = useDatos(async () => (pedida ? (await traerAgenda(q.get('fecha')!, q.get('fecha')!)).find((b) => b.id === pedida) ?? null : null), [pedida])
  const g = grupos.datos?.find((x) => x.id === abierto) ?? null
  return (
    <>
      <Titulo bajada="Los grupos y la escuela de menores, con su cupo y su lista de espera." acciones={<Boton variante="verde" onClick={() => setNuevo(true)}><Plus aria-hidden className="size-4" />Nuevo grupo</Boton>}>Clases y escuela</Titulo>
      <Estado {...grupos} reintentar={grupos.recargar} />
      {grupos.datos?.length === 0 && <Vacio titulo="Todavía no hay grupos">Creá el primero con «Nuevo grupo».</Vacio>}
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {grupos.datos?.map((x) => (
          <li key={x.id}><button type="button" onClick={() => setAbierto(x.id)} className="hoja h-full w-full p-4 text-left hover:border-cancha">
            <span className={`iman iman-${x.tipo} mb-2 inline-block px-2 py-0.5 text-xs font-bold`}>{x.tipo === 'escuela' ? 'Escuela de menores' : 'Clase grupal'}</span>
            <span className="block font-titulo text-lg font-bold text-cancha">{x.nombre}</span>
            <span className="block first-letter:uppercase">{horarioGrupo(x)}, {x.duracion} min</span>
            <span className="mb-3 block text-gris">{x.cancha} · {x.profesor} · {plata(x.cuota)} por mes</span>
            <Cupo g={x} />
          </button></li>
        ))}
      </ul>
      <Ventana titulo={g?.nombre ?? ''} abierta={!!g} onCerrar={() => setAbierto(null)}>{g && <FichaGrupo g={g} onActualizar={grupos.recargar} onCerrar={() => setAbierto(null)} />}</Ventana>
      <Ventana titulo="Nuevo grupo" abierta={nuevo} onCerrar={() => setNuevo(false)}><NuevoGrupo onListo={() => setNuevo(false)} /></Ventana>
      <Ventana titulo={clase.datos ? `Asistencia · ${clase.datos.nombre}` : 'Asistencia'} abierta={!!pedida} onCerrar={() => setQ({})}><Estado {...clase} reintentar={clase.recargar} />{clase.datos && <Asistencia b={clase.datos} onActualizar={clase.recargar} />}</Ventana>
    </>
  )
}

function FichaGrupo({ g, onActualizar, onCerrar }: { g: Grupo; onActualizar: () => void; onCerrar: () => void }) {
  const hoy = fechaDe(ahoraEnClub())
  const [, setQ] = useSearchParams()
  const [jugador, setJugador] = useState('')
  const [archivar, setArchivar] = useState<string | null>(null)
  const { aviso, setAviso, enviando, enviar } = useComando()
  const d = useDatos(async () => {
    const [ins, jugadores, agenda] = await Promise.all([
      leer<{ id: string; estado: string; padel_jugadores: { nombre: string } | null }[]>(supabase.from('padel_inscripciones').select('id, estado, padel_jugadores(nombre)').eq('grupo_id', g.id).neq('estado', 'Baja').order('orden')),
      traerJugadores(), traerAgenda(sumarDias(hoy, -14), sumarDias(hoy, 14)),
    ])
    return { ins, jugadores, clases: agenda.filter((b) => b.grupo_id === g.id) }
  }, [g.id])
  const dentro = d.datos?.ins.filter((i) => i.estado === 'Inscripto') ?? []
  const espera = d.datos?.ins.filter((i) => i.estado === 'En espera') ?? []
  const fila = (i: (typeof dentro)[number], n?: number) => (
    <li key={i.id} className="flex min-h-11 items-center justify-between gap-3 border-b border-linea"><span className="font-bold">{n ? `${n}. ` : ''}{i.padel_jugadores?.nombre}</span>
      <Boton variante="texto" disabled={enviando} className="px-1" aria-label={`Dar de baja a ${i.padel_jugadores?.nombre}`} onClick={() => enviar('baja', g.revision, { inscripcion_id: i.id })}>Dar de baja</Boton></li>
  )
  return (
    <div className="space-y-6">
      <p><span className="block first-letter:uppercase">{horarioGrupo(g)}, {g.duracion} minutos</span>{g.cancha} con {g.profesor}. {plata(g.cuota)} por mes.</p>
      <Cupo g={g} />
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      <Estado {...d} reintentar={d.recargar} />
      {d.datos && <>
        <section><h3 className="font-bold">Alumnos</h3>{dentro.length ? <ul>{dentro.map((i) => fila(i))}</ul> : <p className="text-gris">Todavía no hay inscriptos.</p>}</section>
        {espera.length > 0 && <section><h3 className="font-bold">Lista de espera</h3><ol>{espera.map((i, n) => fila(i, n + 1))}</ol></section>}
        <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('inscribir', g.revision, { grupo_id: g.id, jugador_id: jugador }))?.ok) setJugador('') }}>
          <Campo etiqueta="Inscribir a" ayuda={g.inscriptos >= g.cupo ? 'El cupo está completo: entra a la lista de espera.' : undefined}>{(p) => <select {...p} className="campo" value={jugador} onChange={(e) => setJugador(e.target.value)}><option value="">Elegí a quién</option>{d.datos!.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}</select>}</Campo>
          <Boton type="submit" cargando={enviando} disabled={!jugador}>{g.inscriptos >= g.cupo ? 'Sumar a la espera' : 'Inscribir'}</Boton>
        </form>
        <section><h3 className="mb-1 font-bold">Clases de estas semanas</h3>
          {d.datos.clases.length === 0 && <p className="text-gris">No hay clases en las próximas dos semanas.</p>}
          <ul>{d.datos.clases.map((b) => <li key={b.id} className="flex min-h-11 items-center justify-between gap-2 border-b border-linea"><span>{fechaCorta(fechaDe(b.inicio))} {textoTramo(b)}</span><span className="flex items-center gap-2"><Etiqueta>{b.estado}</Etiqueta>{b.inicio <= ahoraEnClub() && ['Confirmada', 'Dictada'].includes(b.estado) && <Boton variante="texto" className="px-1" onClick={() => { onCerrar(); setQ({ asistencia: b.id, fecha: fechaDe(b.inicio) }) }}>Asistencia</Boton>}</span></li>)}</ul>
        </section>
        {archivar === null ? <Boton variante="texto" className="px-0" onClick={() => setArchivar('')}>Archivar grupo</Boton> : (
          <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('archivar_grupo', g.revision, { grupo_id: g.id, motivo: archivar }))?.ok) onCerrar() }}>
            <Campo etiqueta="Motivo del archivo" ayuda="Sale de las listas y conserva su historial.">{(p) => <input {...p} className="campo" value={archivar} onChange={(e) => setArchivar(e.target.value)} />}</Campo>
            <Boton type="submit" variante="peligro" cargando={enviando}>Archivar grupo</Boton>
          </form>
        )}
      </>}
    </div>
  )
}

function NuevoGrupo({ onListo }: { onListo: () => void }) {
  const cat = useCatalogo()
  const personal = useDatos(traerPersonal, [])
  const [f, setF] = useState({ nombre: '', nivel_id: 'iniciacion', cancha_id: 'C1', personal_id: '', dias: [] as number[], hora: '18:00', desde: sumarDias(fechaDe(ahoraEnClub()), 1), semanas: 4 })
  const { aviso, enviando, enviar } = useComando()
  const nivel = cat.niveles.find((n) => n.id === f.nivel_id)!
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('crear_grupo', null, f))?.ok) onListo() }}>
      <Campo etiqueta="Nombre">{(p) => <input {...p} className="campo" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />}</Campo>
      <Campo etiqueta="Nivel" ayuda={`${nivel.duracion} minutos, ${nivel.cupo} lugares, ${plata(nivel.cuota)} por mes`}>{(p) => <select {...p} className="campo" value={f.nivel_id} onChange={(e) => { const n = cat.niveles.find((x) => x.id === e.target.value)!; setF({ ...f, nivel_id: n.id, cancha_id: cat.canchas.find((c) => c.id === f.cancha_id)?.deporte === n.deporte ? f.cancha_id : cat.canchas.find((c) => c.deporte === n.deporte)!.id }) }}>{cat.niveles.map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}</select>}</Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cancha">{(p) => <select {...p} className="campo" value={f.cancha_id} onChange={(e) => setF({ ...f, cancha_id: e.target.value })}>{cat.canchas.filter((c) => c.deporte === nivel.deporte).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>
        <Campo etiqueta="Profesor">{(p) => <select {...p} className="campo" value={f.personal_id} onChange={(e) => setF({ ...f, personal_id: e.target.value })}><option value="">Elegí</option>{personal.datos?.filter((x) => x.puesto === 'profesor' && !x.archivado).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
      </div>
      <fieldset><legend className="mb-1 text-sm font-bold text-cancha">Días</legend><div className="grid grid-cols-7 gap-1">{DIAS_CORTOS.map((d, i) => { const on = f.dias.includes(i + 1); return <button key={d} type="button" aria-pressed={on} aria-label={DIAS[i]} onClick={() => setF({ ...f, dias: on ? f.dias.filter((x) => x !== i + 1) : [...f.dias, i + 1].sort() })} className={`min-h-11 rounded-md border text-sm font-bold ${on ? 'border-cancha bg-cancha text-white' : 'border-[#9aa7b4]'}`}>{d}</button> })}</div></fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Hora">{(p) => <input {...p} type="time" step={1800} className="campo" value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} />}</Campo>
        <Campo etiqueta="Semanas a agendar">{(p) => <input {...p} type="number" min={1} max={12} className="campo" value={f.semanas} onChange={(e) => setF({ ...f, semanas: Number(e.target.value) })} />}</Campo>
      </div>
      <Campo etiqueta="Desde">{(p) => <input {...p} type="date" className="campo" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} />}</Campo>
      <p className="text-sm text-gris">Se agendan todas las clases o ninguna: si una choca, te decimos cuál.</p>
      <Aviso aviso={aviso} />
      <Boton type="submit" variante="verde" className="w-full" cargando={enviando}>Crear grupo y agendar</Boton>
    </form>
  )
}
