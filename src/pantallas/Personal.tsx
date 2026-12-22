import { Plus } from 'lucide-react'
import { useState } from 'react'
import { plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaCorta, fechaDe } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import type { Persona } from '../lib/tipos.ts'
import { Aviso, Boton, Campo, Estado, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'

type Ficha = Persona & { padel_tarifas: { tarifa_hora: number } | null; padel_personal_niveles: { nivel_id: string }[]; padel_personal_sectores: { sector_id: string }[]; padel_ausencias: { id: string; desde: string; hasta: string; motivo: string; anulada: boolean }[] }

export function Personal() {
  const cat = useCatalogo()
  const [archivados, setArchivados] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(null)
  const d = useDatos(() => leer<Ficha[]>(supabase.from('padel_personal').select('*, padel_tarifas(tarifa_hora), padel_personal_niveles(nivel_id), padel_personal_sectores(sector_id), padel_ausencias(*)').order('nombre')), [])
  const hoy = fechaDe(ahoraEnClub())
  const lista = d.datos?.filter((p) => archivados || !p.archivado) ?? []
  const p = d.datos?.find((x) => x.id === abierta)
  return (
    <>
      <Titulo bajada="Niveles, sectores, tarifas y descansos. El motor los usa cada vez que se asigna un bloque." acciones={<Boton variante="verde" onClick={() => setAbierta('nueva')}><Plus aria-hidden className="size-4" />Nueva ficha</Boton>}>Profesores y personal</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos && lista.length === 0 && <Vacio titulo="No hay personas cargadas">Creá la primera ficha para poder asignar clases.</Vacio>}
      <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {lista.map((x) => {
          const aus = x.padel_ausencias.filter((a) => !a.anulada && a.hasta >= hoy)
          return (
            <li key={x.id}><button type="button" onClick={() => setAbierta(x.id)} className="hoja h-full w-full p-4 text-left hover:border-cancha">
              <span className="flex items-baseline justify-between gap-2"><span className="font-titulo text-lg font-bold text-cancha">{x.nombre}{x.archivado ? ' (archivado)' : ''}</span><span className="font-bold">{x.padel_tarifas ? `${plata(x.padel_tarifas.tarifa_hora)}/h` : ''}</span></span>
              <span className="block">{x.puesto === 'cancha' ? 'Mantenimiento de canchas' : x.padel_personal_niveles.map((n) => cat.niveles.find((k) => k.id === n.nivel_id)?.nombre).join(', ') || 'Sin niveles habilitados'}</span>
              <span className="block text-gris">Sectores {x.padel_personal_sectores.map((s) => s.sector_id).sort().join(', ') || '—'} · hasta {x.horas_max_dia} h por día · descanso de {x.descanso_min} min</span>
              {aus.map((a) => <span key={a.id} className="mt-2 block border-l-4 border-pelota pl-2 text-sm font-bold">No disponible {a.desde === a.hasta ? `el ${fechaCorta(a.desde)}` : `del ${fechaCorta(a.desde)} al ${fechaCorta(a.hasta)}`}: {a.motivo}</span>)}
            </button></li>
          )
        })}
      </ul>
      <label className="mt-4 flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-cancha" checked={archivados} onChange={(e) => setArchivados(e.target.checked)} />Mostrar fichas archivadas</label>
      <Ventana titulo={p?.nombre ?? 'Nueva ficha'} abierta={abierta !== null} onCerrar={() => setAbierta(null)}><Editar key={p ? `${p.id}${p.revision}` : 'nueva'} p={p} onListo={() => setAbierta(null)} onActualizar={d.recargar} /></Ventana>
    </>
  )
}

function Editar({ p, onListo, onActualizar }: { p?: Ficha; onListo: () => void; onActualizar: () => void }) {
  const cat = useCatalogo()
  const hoy = fechaDe(ahoraEnClub())
  const [f, setF] = useState({ nombre: p?.nombre ?? '', puesto: p?.puesto ?? 'profesor', tarifa_hora: p?.padel_tarifas?.tarifa_hora ?? 500, horas_max_dia: p?.horas_max_dia ?? 7, descanso_min: p?.descanso_min ?? 30, niveles: p?.padel_personal_niveles.map((n) => n.nivel_id) ?? [], sectores: p?.padel_personal_sectores.map((s) => s.sector_id) ?? [] as string[], archivado: p?.archivado ?? false })
  const [aus, setAus] = useState({ desde: hoy, hasta: hoy, motivo: '' })
  const { aviso, setAviso, enviando, enviar } = useComando()
  const alternar = (k: 'niveles' | 'sectores', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  return (
    <div className="space-y-8">
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('guardar_personal', p?.revision ?? null, { ...f, personal_id: p?.id }))?.ok && !p) onListo() }}>
        <Campo etiqueta="Alias">{(x) => <input {...x} className="campo" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />}</Campo>
        {!p && <Campo etiqueta="Puesto">{(x) => <select {...x} className="campo" value={f.puesto} onChange={(e) => setF({ ...f, puesto: e.target.value as 'profesor' })}><option value="profesor">Profesor</option><option value="cancha">Personal de cancha</option></select>}</Campo>}
        <div className="grid grid-cols-3 gap-3">
          <Campo etiqueta="Tarifa por hora">{(x) => <input {...x} type="number" min={1} className="campo" value={f.tarifa_hora} onChange={(e) => setF({ ...f, tarifa_hora: Number(e.target.value) })} />}</Campo>
          <Campo etiqueta="Horas por día">{(x) => <input {...x} type="number" min={1} max={16} step="0.5" className="campo" value={f.horas_max_dia} onChange={(e) => setF({ ...f, horas_max_dia: Number(e.target.value) })} />}</Campo>
          <Campo etiqueta="Descanso (min)">{(x) => <input {...x} type="number" min={0} max={240} step={5} className="campo" value={f.descanso_min} onChange={(e) => setF({ ...f, descanso_min: Number(e.target.value) })} />}</Campo>
        </div>
        {f.puesto === 'profesor' && <fieldset><legend className="text-sm font-bold text-cancha">Niveles habilitados</legend>{cat.niveles.map((n) => <label key={n.id} className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-cancha" checked={f.niveles.includes(n.id)} onChange={() => alternar('niveles', n.id)} />{n.nombre}</label>)}</fieldset>}
        <fieldset><legend className="text-sm font-bold text-cancha">Sectores donde trabaja</legend><div className="flex gap-5">{['A', 'B', 'C'].map((s) => <label key={s} className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-cancha" checked={f.sectores.includes(s)} onChange={() => alternar('sectores', s)} />Sector {s}</label>)}</div></fieldset>
        {p && <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-cancha" checked={f.archivado} onChange={(e) => setF({ ...f, archivado: e.target.checked })} />Archivar: sale de las listas y conserva su historial</label>}
        <p className="text-sm text-gris">La tarifa nueva rige para las próximas clases. Lo ya dictado conserva la suya.</p>
        <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
        <Boton type="submit" cargando={enviando}>Guardar ficha</Boton>
      </form>
      {p && (
        <section className="space-y-3 border-t border-linea pt-5">
          <h3 className="font-bold">Días no disponibles</h3>
          {p.padel_ausencias.filter((a) => !a.anulada).length === 0 && <p className="text-gris">Sin ausencias cargadas.</p>}
          <ul>{p.padel_ausencias.filter((a) => !a.anulada).map((a) => <li key={a.id} className="flex min-h-11 items-center justify-between gap-2 border-b border-linea"><span>{fechaCorta(a.desde)}{a.hasta !== a.desde ? ` al ${fechaCorta(a.hasta)}` : ''}: {a.motivo}</span><Boton variante="texto" className="px-1" disabled={enviando} onClick={() => enviar('anular_ausencia', null, { ausencia_id: a.id })}>Anular</Boton></li>)}</ul>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void enviar('guardar_ausencia', p.revision, { personal_id: p.id, ...aus }) }}>
            <div className="grid grid-cols-2 gap-3"><Campo etiqueta="Desde">{(x) => <input {...x} type="date" className="campo" value={aus.desde} onChange={(e) => setAus({ ...aus, desde: e.target.value, hasta: e.target.value > aus.hasta ? e.target.value : aus.hasta })} />}</Campo><Campo etiqueta="Hasta">{(x) => <input {...x} type="date" className="campo" value={aus.hasta} onChange={(e) => setAus({ ...aus, hasta: e.target.value })} />}</Campo></div>
            <Campo etiqueta="Motivo">{(x) => <input {...x} className="campo" value={aus.motivo} onChange={(e) => setAus({ ...aus, motivo: e.target.value })} />}</Campo>
            <Boton type="submit" variante="secundario" cargando={enviando}>Cargar ausencia</Boton>
          </form>
        </section>
      )}
    </div>
  )
}
