import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ahoraEnClub, fechaCorta, fechaDe, momentoCorto, textoTramo, aMinutos, horaCorta } from '../dominio/tiempo.ts'
import { numero } from '../dominio/precios.ts'
import { leer, rpc, supabase } from '../lib/api.ts'
import { traerPersonal } from '../lib/consultas.ts'
import { useCatalogo, useComando, useDatos, useSesion } from '../lib/datos.tsx'
import { NOMBRE_TIPO, type TipoBloque } from '../lib/tipos.ts'
import { Historial } from '../ui/Historial.tsx'
import { Aviso, Boton, Campo, Estado, Etiqueta, Titulo, Vacio } from '../ui/piezas.tsx'

type Cambio = { id: number; operacion: 'crear' | 'mover'; bloque_id: string | null; datos: Record<string, any>; padel_bloques: { numero: number; tipo: TipoBloque; inicio: string; fin: string; cancha_id: string; personal_id: string | null } | null }
type Plan = { id: string; codigo: number; version: number; nombre: string; origen: string; estado: string; fecha_base: string; agenda_base: number; motivo: string; creado_en: string; decision: string | null; decidido_en: string | null; resultado: { aplicados: number; desplazados: number } | null; revision: number; padel_plan_cambios: Cambio[] }
type Medida = { satisfecha: number; pendientes: number; demanda: number; horas: number }
type Simulacion = { base: Medida; propuesta?: Medida; agenda_revision: number; conflictos: { cambio_id: number; mensaje: string }[]; desplazados: { id: string; nombre: string; cancha_id: string; inicio: string; fin: string; jugador: string | null }[] }

const codigo = (p: Plan) => `P-${p.codigo} v${p.version}`

export function Planes() {
  const [q, setQ] = useSearchParams()
  const [filtro, setFiltro] = useState<'Pendiente' | 'todas'>('Pendiente')
  const d = useDatos(() => leer<Plan[]>(supabase.from('padel_planes').select('*, padel_plan_cambios(*, padel_bloques(numero, tipo, inicio, fin, cancha_id, personal_id))').order('codigo', { ascending: false }).order('version', { ascending: false })), [])
  const lista = (d.datos ?? []).filter((p) => filtro === 'todas' || p.estado === filtro || p.id === q.get('ver'))
  const abierto = d.datos?.find((p) => p.id === q.get('ver')) ?? lista[0]
  return (
    <>
      <Titulo bajada="Compará la agenda vigente con cada propuesta antes de decidir. Simular no modifica nada.">Propuestas</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos && <Comparacion planes={d.datos.filter((p) => p.estado === 'Pendiente')} />}
      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section aria-label="Lista de propuestas">
          <label className="mb-3 flex min-h-11 items-center gap-2 font-bold"><input type="checkbox" className="size-5 accent-cancha" checked={filtro === 'todas'} onChange={(e) => setFiltro(e.target.checked ? 'todas' : 'Pendiente')} />Incluir las ya decididas</label>
          {d.datos && lista.length === 0 && <Vacio titulo="No hay propuestas pendientes">Se crean al cargar un torneo o al proponer un cambio desde un bloque.</Vacio>}
          <ul className="space-y-2">{lista.map((p) => (
            <li key={p.id}><button type="button" aria-current={abierto?.id === p.id} onClick={() => setQ({ ver: p.id })} className={`hoja w-full p-3 text-left hover:border-cancha ${abierto?.id === p.id ? 'border-2 border-cancha' : ''}`}>
              <span className="flex items-center justify-between gap-2"><span className="text-sm text-gris">{codigo(p)}</span><Etiqueta>{p.estado}</Etiqueta></span><span className="block font-bold text-cancha">{p.nombre}</span>
            </button></li>
          ))}</ul>
        </section>
        {abierto && <Detalle key={abierto.id} p={abierto} onActualizar={d.recargar} onVer={(id) => setQ({ ver: id })} />}
      </div>
    </>
  )
}

/** Una columna por propuesta pendiente, todas contra la misma agenda vigente. */
function Comparacion({ planes }: { planes: Plan[] }) {
  const ids = planes.slice(0, 4).map((p) => p.id)
  const s = useDatos(async () => { const r: Simulacion[] = []; for (const id of ids) r.push(await rpc<Simulacion>('padel_simular_plan', { p_plan: id })); return { ids, r } }, [ids.join()])
  if (!planes.length) return null
  if (!s.datos) return <Estado {...s} reintentar={s.recargar} />
  const col = planes.slice(0, 4).map((p) => ({ p, s: s.datos!.r[s.datos!.ids.indexOf(p.id)] })).filter((x) => x.s)
  const filas: [string, (x: (typeof col)[number], base: boolean) => string][] = [
    ['Actividades con lugar', (x, b) => numero((b ? x.s.base : x.s.propuesta!).satisfecha) + ` de ${x.s.base.demanda}`],
    ['Pendientes de lugar', (x, b) => numero((b ? x.s.base : x.s.propuesta!).pendientes)],
    ['Horas de cancha ocupadas', (x, b) => numero((b ? x.s.base : x.s.propuesta!).horas)],
    ['Actividades que desplaza', (x, b) => (b ? '—' : numero(x.s.desplazados.length))],
    ['Cambios que no se pueden aplicar', (x, b) => (b ? '—' : numero(x.s.conflictos.length))],
  ]
  return (
    <section className="hoja overflow-x-auto" aria-label="Comparación de planes" tabIndex={0}>
      <table className="tabla">
        <caption className="px-3 pt-3 text-left font-titulo font-bold text-cancha">Agenda vigente contra propuestas pendientes</caption>
        <thead><tr><th scope="col" rowSpan={2} className="align-bottom">Medida, en los días que toca cada propuesta</th>{col.map(({ p }) => <th key={p.id} scope="col" colSpan={2} className="!border-b-0 border-l border-linea">{p.nombre} ({codigo(p)})<span className="block font-normal text-gris">Fecha base {fechaCorta(p.fecha_base)}</span></th>)}</tr>
          <tr>{col.flatMap(({ p }) => [<th key={p.id + 'b'} scope="col" className="n border-l border-l-linea">Vigente</th>, <th key={p.id + 'p'} scope="col" className="n">Propuesta</th>])}</tr></thead>
        <tbody>{filas.map(([n, f]) => <tr key={n}><th scope="row" className="!border-b !border-linea !font-texto !text-sm !font-normal !text-tinta">{n}</th>{col.flatMap((x) => [<td key={x.p.id + 'b'} className="n border-l border-linea">{f(x, true)}</td>, <td key={x.p.id + 'p'} className="n font-bold">{f(x, false)}</td>])}</tr>)}</tbody>
      </table>
    </section>
  )
}

function Detalle({ p, onActualizar, onVer }: { p: Plan; onActualizar: () => void; onVer: (id: string) => void }) {
  const cat = useCatalogo()
  const { perfil } = useSesion()
  const { aviso, setAviso, enviando, enviar } = useComando()
  const [motivo, setMotivo] = useState('')
  const [editando, setEditando] = useState(false)
  const personal = useDatos(traerPersonal, [])
  const s = useDatos(() => rpc<Simulacion>('padel_simular_plan', { p_plan: p.id }), [p.id, p.revision])
  const cancha = (id: string) => cat.canchas.find((c) => c.id === id)?.nombre ?? id
  const nombre = (id?: string | null) => personal.datos?.find((x) => x.id === id)?.nombre
  const pendiente = p.estado === 'Pendiente'
  const conflicto = (id: number) => s.datos?.conflictos.find((c) => c.cambio_id === id)
  const destino = (c: Cambio) => { const m = aMinutos(c.datos.hora); const dur = c.operacion === 'crear' ? c.datos.duracion : c.padel_bloques ? (Date.parse(c.padel_bloques.fin + 'Z') - Date.parse(c.padel_bloques.inicio + 'Z')) / 60000 : 0; return `${fechaCorta(c.datos.fecha)} de ${horaCorta(m)} a ${horaCorta(m + dur)}, ${cancha(c.datos.cancha_id)}` }
  return (
    <section className="space-y-5" aria-label={`Propuesta ${codigo(p)}`}>
      <div className="hoja p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">{p.nombre}</h2><Etiqueta>{p.estado}</Etiqueta></div>
        <p className="mt-1">{p.motivo}</p>
        <p className="mt-1 text-sm text-gris">{codigo(p)}, creada el {momentoCorto(p.creado_en)} sobre la revisión {p.agenda_base} de la agenda{s.datos && pendiente ? `. La agenda va por la revisión ${s.datos.agenda_revision}` : ''}.</p>
        {p.decision && <p className="mt-2"><b>{p.estado}</b> el {momentoCorto(p.decidido_en!)}: {p.decision}</p>}
        {p.resultado && <p>{p.resultado.aplicados === 1 ? '1 cambio aplicado' : `${p.resultado.aplicados} cambios aplicados`} y {p.resultado.desplazados === 1 ? '1 actividad desplazada' : `${p.resultado.desplazados} actividades desplazadas`}.</p>}
      </div>
      <Estado {...s} reintentar={s.recargar} />
      {editando ? <Editor p={p} onListo={(id) => { setEditando(false); if (id) onVer(id) }} /> : (
        <div className="hoja overflow-x-auto"><table className="tabla"><caption className="px-3 pt-3 text-left font-titulo font-bold text-cancha">Cambios pedidos</caption>
          <thead><tr><th scope="col">Actividad</th><th scope="col">Hoy</th><th scope="col">Propuesta</th></tr></thead>
          <tbody>{p.padel_plan_cambios.map((c) => <tr key={c.id}>
            <td className="font-bold">{c.operacion === 'crear' ? NOMBRE_TIPO[c.datos.tipo as TipoBloque] : `${NOMBRE_TIPO[c.padel_bloques!.tipo]} N.º ${c.padel_bloques!.numero}`}</td>
            <td>{c.operacion === 'crear' ? 'No está en la agenda' : `${fechaCorta(fechaDe(c.padel_bloques!.inicio))} ${textoTramo(c.padel_bloques!)}, ${cancha(c.padel_bloques!.cancha_id)}`}</td>
            <td>{destino(c)}{nombre(c.datos.personal_id) ? `, ${nombre(c.datos.personal_id)}` : ''}
              {pendiente && conflicto(c.id) && <p className="mt-1 border-l-4 border-pelota bg-[#fdf8d8] px-2 py-1 font-bold">{conflicto(c.id)!.mensaje}</p>}</td></tr>)}</tbody></table></div>
      )}
      {pendiente && s.datos && (
        <div className="hoja p-5"><h3 className="font-bold">{s.datos.desplazados.length ? 'Quiénes quedarían desplazados' : 'No desplaza a nadie'}</h3>
          <ul className="mt-1">{s.datos.desplazados.map((b) => <li key={b.id} className="border-b border-linea py-2">{b.nombre}{b.jugador ? ` de ${b.jugador}` : ''}: {fechaCorta(fechaDe(b.inicio))} {textoTramo(b)}, {cancha(b.cancha_id)}</li>)}</ul>
          {s.datos.desplazados.length > 0 && <p className="mt-2 text-sm text-gris">Al aplicar, cada uno queda en Desplazada, con un aviso para enviar y horarios alternativos en Excepciones.</p>}</div>
      )}
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar(); void s.recargar() }} />
      {pendiente && !editando && (perfil!.rol === 'direccion' ? (
        <div className="hoja space-y-3 p-5">
          <Campo etiqueta="Motivo de la decisión" ayuda="Queda en el historial con tu nombre.">{(x) => <input {...x} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
          {s.datos && s.datos.conflictos.length > 0 && <p className="font-bold">No se puede aplicar mientras tenga conflictos: se guarda completa o no se guarda.</p>}
          <div className="flex flex-wrap gap-2">
            <Boton variante="verde" cargando={enviando} disabled={!s.datos} onClick={() => enviar('aplicar_plan', s.datos!.agenda_revision, { plan_id: p.id, motivo })}>Aplicar propuesta</Boton>
            <Boton variante="peligro" cargando={enviando} onClick={() => enviar('rechazar_plan', p.revision, { plan_id: p.id, motivo })}>Rechazar</Boton>
            <Boton variante="secundario" onClick={() => setEditando(true)}>Hacer otra versión</Boton>
          </div>
        </div>
      ) : <div className="flex flex-wrap items-center gap-3"><Boton variante="secundario" onClick={() => setEditando(true)}>Hacer otra versión</Boton><p className="text-gris">La aplica o rechaza dirección.</p></div>)}
      <Historial entidad="plan" id={p.id} />
    </section>
  )
}

function Editor({ p, onListo }: { p: Plan; onListo: (id?: string) => void }) {
  const cat = useCatalogo()
  const personal = useDatos(traerPersonal, [])
  const { aviso, enviando, enviar } = useComando()
  const [filas, setFilas] = useState(p.padel_plan_cambios.map((c) => ({ id: c.id, operacion: c.operacion, bloque_id: c.bloque_id, nombre: c.operacion === 'crear' ? NOMBRE_TIPO[c.datos.tipo as TipoBloque] : `N.º ${c.padel_bloques?.numero}`, tipo: (c.datos.tipo ?? c.padel_bloques?.tipo) as TipoBloque, datos: { ...c.datos } as Record<string, any> })))
  const [motivo, setMotivo] = useState(p.motivo)
  useEffect(() => { document.getElementById('editor')?.scrollIntoView({ block: 'nearest' }) }, [])
  const deporte = (c: Cambio) => cat.canchas.find((k) => k.id === (c.padel_bloques?.cancha_id ?? c.datos.cancha_id))?.deporte
  const poner = (i: number, x: Record<string, unknown>) => setFilas(filas.map((f, j) => (j === i ? { ...f, datos: { ...f.datos, ...x } } : f)))
  return (
    <form id="editor" className="hoja space-y-4 p-5" onSubmit={async (e) => { e.preventDefault(); const r = await enviar('crear_plan', null, { reemplaza: p.id, reemplaza_revision: p.revision, nombre: p.nombre, motivo, cambios: filas.map(({ operacion, bloque_id, datos }) => ({ operacion, bloque_id, datos })) }); if (r?.ok) onListo(r.id) }}>
      <h3 className="font-bold">Versión {p.version + 1}</h3>
      {filas.map((f, i) => (
        <fieldset key={i} className="rounded-md border border-linea p-3"><legend className="px-1 text-sm font-bold">{f.nombre}</legend>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Campo etiqueta="Fecha">{(x) => <input {...x} type="date" min={fechaDe(ahoraEnClub())} className="campo" value={f.datos.fecha} onChange={(e) => poner(i, { fecha: e.target.value })} />}</Campo>
            <Campo etiqueta="Hora">{(x) => <input {...x} type="time" step={1800} className="campo" value={f.datos.hora} onChange={(e) => poner(i, { hora: e.target.value })} />}</Campo>
            <Campo etiqueta="Cancha">{(x) => <select {...x} className="campo" value={f.datos.cancha_id} onChange={(e) => poner(i, { cancha_id: e.target.value })}>{cat.canchas.filter((c) => c.deporte === deporte(p.padel_plan_cambios.find((y) => y.id === f.id)!)).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>
            {f.tipo !== 'alquiler' && <Campo etiqueta="A cargo">{(x) => <select {...x} className="campo" value={f.datos.personal_id ?? ''} onChange={(e) => poner(i, { personal_id: e.target.value })}><option value="">{f.operacion === 'mover' ? 'Sin cambio' : 'Sin asignar'}</option>{personal.datos?.filter((y) => !y.archivado).map((y) => <option key={y.id} value={y.id}>{y.nombre}</option>)}</select>}</Campo>}
          </div>
          {filas.length > 1 && <Boton variante="texto" className="mt-1 px-0" onClick={() => setFilas(filas.filter((_, j) => j !== i))}>Quitar este cambio</Boton>}
        </fieldset>
      ))}
      <Campo etiqueta="Motivo">{(x) => <input {...x} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
      <Aviso aviso={aviso} />
      <div className="flex gap-2"><Boton type="submit" cargando={enviando}>Guardar versión {p.version + 1}</Boton><Boton variante="texto" onClick={() => onListo()}>Descartar</Boton></div>
    </form>
  )
}
