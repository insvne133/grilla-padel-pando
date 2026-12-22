import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ahoraEnClub, fechaCorta, fechaDe, fechaLarga, horaCorta, aMinutos, sumarDias } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import { Aviso, Boton, Campo, Estado, Etiqueta, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'

type Ventana_ = { fecha: string; desde: string; hasta: string }
type Torneo = { id: string; nombre: string; estado: string; canchas: string[]; ventanas: Ventana_[]; cupo_parejas: number; categorias: string[]; revision: number; padel_parejas: { id: string; categoria: string; nombre: string; estado: string }[]; padel_planes: { id: string; estado: string }[] }
const CATEGORIAS = ['Mixta', 'Femenina', 'Masculina', 'Menores']

export function Torneos() {
  const cat = useCatalogo()
  const [abierto, setAbierto] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const d = useDatos(async () => (await leer<Torneo[]>(supabase.from('padel_torneos').select('*, padel_parejas(*), padel_planes(id, estado)'))).sort((a, b) => b.ventanas[0].fecha.localeCompare(a.ventanas[0].fecha)), [])
  const t = d.datos?.find((x) => x.id === abierto) ?? null
  const estado = (x: Torneo) => (x.estado === 'Programado' && x.ventanas.every((v) => v.fecha < fechaDe(ahoraEnClub())) ? 'Finalizado' : x.estado)
  const activas = (x: Torneo, c: string) => x.padel_parejas.filter((p) => p.categoria === c && p.estado === 'Inscripta')
  return (
    <>
      <Titulo bajada="Cargar un torneo arma una propuesta. Los alquileres y clases se desplazan recién cuando dirección la aplica." acciones={<Boton variante="verde" onClick={() => setNuevo(true)}><Plus aria-hidden className="size-4" />Cargar torneo</Boton>}>Torneos</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos?.length === 0 && <Vacio titulo="No hay torneos cargados">Cargá el próximo con «Cargar torneo».</Vacio>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {d.datos?.map((x) => (
          <li key={x.id} className="hoja p-4">
            <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-bold">{x.nombre}</h2><Etiqueta>{estado(x)}</Etiqueta></div>
            <ul className="mt-1">{x.ventanas.map((v) => <li key={v.fecha} className="first-letter:uppercase">{fechaLarga(v.fecha)} de {horaCorta(aMinutos(v.desde))} a {horaCorta(aMinutos(v.hasta) || 1440)}</li>)}</ul>
            <p className="text-gris">{x.canchas.map((c) => cat.canchas.find((k) => k.id === c)?.nombre).join(', ')}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 sm:grid-cols-4">{x.categorias.map((c) => <div key={c}><dt className="text-sm text-gris">{c}</dt><dd className="font-bold tabular-nums">{activas(x, c).length} de {x.cupo_parejas}</dd></div>)}</dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={() => setAbierto(x.id)}>Parejas</Boton>
              {x.padel_planes.find((p) => p.estado === 'Pendiente') && <Link to={`/propuestas?ver=${x.padel_planes.find((p) => p.estado === 'Pendiente')!.id}`} className="inline-flex min-h-11 items-center font-bold text-cancha underline underline-offset-4">Ver qué desplaza</Link>}
            </div>
          </li>
        ))}
      </ul>
      <Ventana titulo={t ? `Parejas · ${t.nombre}` : ''} abierta={!!t} onCerrar={() => setAbierto(null)}>{t && <Parejas t={t} onActualizar={d.recargar} />}</Ventana>
      <Ventana titulo="Cargar torneo" abierta={nuevo} onCerrar={() => setNuevo(false)}><NuevoTorneo /></Ventana>
    </>
  )
}

function Parejas({ t, onActualizar }: { t: Torneo; onActualizar: () => void }) {
  const { aviso, setAviso, enviando, enviar } = useComando()
  const [categoria, setCategoria] = useState(t.categorias[0])
  const [nombre, setNombre] = useState('')
  const lista = t.padel_parejas.filter((p) => p.categoria === categoria && p.estado === 'Inscripta')
  const cerrado = t.estado === 'Rechazado' || t.ventanas.every((v) => v.fecha < fechaDe(ahoraEnClub()))
  return (
    <div className="space-y-4">
      <Campo etiqueta="Categoría">{(p) => <select {...p} className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}>{t.categorias.map((c) => <option key={c}>{c}</option>)}</select>}</Campo>
      <p className="font-bold">{lista.length} de {t.cupo_parejas} parejas</p>
      {!cerrado && <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('inscribir_pareja', t.revision, { torneo_id: t.id, categoria, nombre }))?.ok) setNombre('') }}>
        <Campo etiqueta="Alias de la pareja" ayuda="Por ejemplo: Jugador 4 y Jugador 9">{(p) => <input {...p} className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} />}</Campo>
        <Boton type="submit" cargando={enviando}>Inscribir pareja</Boton>
      </form>}
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      {lista.length === 0 && <p className="text-gris">Todavía no hay parejas en esta categoría.</p>}
      <ol>{lista.map((p) => <li key={p.id} className="flex min-h-11 items-center justify-between border-b border-linea"><span>{p.nombre}</span>{!cerrado && <Boton variante="texto" className="px-1" disabled={enviando} aria-label={`Dar de baja a ${p.nombre}`} onClick={() => enviar('baja_pareja', t.revision, { pareja_id: p.id })}>Dar de baja</Boton>}</li>)}</ol>
    </div>
  )
}

function NuevoTorneo() {
  const cat = useCatalogo()
  const navegar = useNavigate()
  const { aviso, enviando, enviar } = useComando()
  const sabado = (() => { let f = sumarDias(fechaDe(ahoraEnClub()), 14); while (new Date(`${f}T00:00Z`).getUTCDay() !== 6) f = sumarDias(f, 1); return f })()
  const [f, setF] = useState({ nombre: '', categorias: ['Mixta'], canchas: ['C1', 'C2', 'C3', 'C4'], cupo_parejas: 12, motivo: '', ventanas: [{ fecha: sabado, desde: '14:00', hasta: '23:00' }, { fecha: sumarDias(sabado, 1), desde: '09:00', hasta: '20:00' }] })
  const alternar = (k: 'categorias' | 'canchas', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  const poner = (i: number, x: Partial<Ventana_>) => setF({ ...f, ventanas: f.ventanas.map((v, j) => (j === i ? { ...v, ...x } : v)) })
  const casilla = (k: 'categorias' | 'canchas', v: string, n: string) => <label key={v} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cancha" checked={f[k].includes(v)} onChange={() => alternar(k, v)} />{n}</label>
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const r = await enviar('crear_torneo', null, f); if (r?.ok) navegar(`/propuestas?ver=${r.id}`) }}>
      <Campo etiqueta="Nombre">{(p) => <input {...p} className="campo" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />}</Campo>
      <fieldset><legend className="text-sm font-bold text-cancha">Categorías</legend><div className="grid grid-cols-2">{CATEGORIAS.map((c) => casilla('categorias', c, c))}</div></fieldset>
      <fieldset><legend className="text-sm font-bold text-cancha">Canchas que ocupa</legend><div className="grid grid-cols-2">{cat.canchas.map((c) => casilla('canchas', c.id, c.nombre))}</div></fieldset>
      <fieldset className="space-y-3"><legend className="mb-1 text-sm font-bold text-cancha">Días</legend>
        {f.ventanas.map((v, i) => (
          <div key={i} className="space-y-2 rounded-md border border-linea p-3">
            <div className="flex items-end gap-2"><div className="flex-1"><Campo etiqueta={`Día ${i + 1}`}>{(p) => <input {...p} type="date" className="campo" value={v.fecha} onChange={(e) => poner(i, { fecha: e.target.value })} />}</Campo></div>
              {f.ventanas.length > 1 && <button type="button" aria-label={`Quitar ${v.fecha ? fechaCorta(v.fecha) : `día ${i + 1}`}`} className="grid size-11 place-items-center rounded-md border border-linea" onClick={() => setF({ ...f, ventanas: f.ventanas.filter((_, j) => j !== i) })}><Trash2 aria-hidden className="size-4" /></button>}</div>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Desde">{(p) => <input {...p} type="time" step={1800} className="campo" value={v.desde} onChange={(e) => poner(i, { desde: e.target.value })} />}</Campo>
              <Campo etiqueta="Hasta">{(p) => <input {...p} type="time" step={1800} className="campo" value={v.hasta} onChange={(e) => poner(i, { hasta: e.target.value })} />}</Campo>
            </div>
          </div>
        ))}
        {f.ventanas.length < 7 && <Boton variante="texto" className="px-0" onClick={() => setF({ ...f, ventanas: [...f.ventanas, { fecha: sumarDias(f.ventanas.at(-1)!.fecha || sabado, 1), desde: '09:00', hasta: '20:00' }] })}>Agregar otro día</Boton>}
      </fieldset>
      <Campo etiqueta="Cupo de parejas por categoría">{(p) => <input {...p} type="number" min={1} className="campo" value={f.cupo_parejas} onChange={(e) => setF({ ...f, cupo_parejas: Number(e.target.value) })} />}</Campo>
      <Campo etiqueta="Motivo o nota" ayuda="Opcional">{(p) => <input {...p} className="campo" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />}</Campo>
      <Aviso aviso={aviso} />
      <Boton type="submit" className="w-full" cargando={enviando}>Ver qué desplaza</Boton>
    </form>
  )
}
