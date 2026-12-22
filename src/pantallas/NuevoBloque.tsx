import { ArrowLeft, Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaDe } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { traerGrupos, traerJugadores, traerTareas } from '../lib/consultas.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import { NOMBRE_TIPO, type Problema, type TipoBloque } from '../lib/tipos.ts'
import { Aviso, Boton, Campo, Estado, Titulo } from '../ui/piezas.tsx'

type Previa = {
  completo: boolean; problemas: Problema[]; profesores: { id: string; nombre: string; libre: boolean; motivo: string | null }[]
  precio?: { franja?: string; precio: number; por_jugador?: number; diferencia?: number; sena?: number }
}
const TIPOS: TipoBloque[] = ['alquiler', 'clase', 'particular', 'mantenimiento']

type Formulario = { tipo: TipoBloque; cancha_id: string; fecha: string; hora: string; duracion: number; jugadores: number; jugador_id: string; nivel_id: string; grupo_id: string; tarea_id: string; personal_id: string; nota: string }
const BORRADOR = 'pando-padel:borrador'
const leerBorrador = (): Formulario | null => { try { return JSON.parse(sessionStorage.getItem(BORRADOR) ?? 'null') } catch { return null } }

export function NuevoBloque() {
  const cat = useCatalogo()
  const navegar = useNavigate()
  const [q] = useSearchParams()
  // El borrador queda en esta pestaña hasta guardar. Solo se recupera al entrar sin un horario elegido en la grilla.
  const [borrador] = useState(() => { const b = q.get('hora') ? null : leerBorrador(); return b && (!q.get('tipo') || q.get('tipo') === b.tipo) ? b : null })
  const [f, setF] = useState<Formulario>(() => borrador ?? {
    tipo: (q.get('tipo') as TipoBloque) || 'alquiler', cancha_id: q.get('cancha') || 'C1', fecha: q.get('fecha') || fechaDe(ahoraEnClub()), hora: q.get('hora') || '',
    duracion: Number(q.get('duracion')) || 90, jugadores: 4, jugador_id: q.get('jugador') || '', nivel_id: q.get('nivel') || '', grupo_id: '', tarea_id: '', personal_id: q.get('personal') || '', nota: '',
  })
  const poner = (x: Partial<typeof f>) => { setAviso(null); setF((a) => { const n = { ...a, ...x }; sessionStorage.setItem(BORRADOR, JSON.stringify(n)); return n }) }
  const listas = useDatos(async () => { const [jugadores, grupos, tareas] = await Promise.all([traerJugadores(), traerGrupos(), traerTareas()]); return { jugadores, grupos, tareas } }, [])
  const { aviso, setAviso, enviando, enviar } = useComando()
  const alta = useComando()
  const [nombreNuevo, setNombreNuevo] = useState<string | null>(null)
  const cancha = cat.canchas.find((c) => c.id === f.cancha_id)
  const duraciones = f.tipo === 'alquiler' && cancha?.deporte === 'padel' ? [60, 90] : [60]
  const nivelGrupo = cat.niveles.find((n) => n.id === listas.datos?.grupos.find((g) => g.id === f.grupo_id)?.nivel_id)
  const duracion = f.tipo === 'clase' ? nivelGrupo?.duracion ?? 60 : duraciones.includes(f.duracion) ? f.duracion : 60
  const alumnos = f.tipo === 'particular' ? Math.min(f.jugadores, 2) : Math.max(f.jugadores, 2)
  const datos = { ...f, duracion, jugadores: alumnos }
  const clave = JSON.stringify(datos)
  const previa = useDatos(() => (f.hora ? rpc<Previa>('padel_previsualizar', { p_datos: datos }) : Promise.resolve(null)), [clave])
  useEffect(() => { // si el elegido no puede, se conserva y se explica por qué; si no hay nadie elegido, se propone al primero libre
    if (f.tipo !== 'alquiler' && !f.personal_id && previa.datos?.completo) { const p = previa.datos.profesores.find((x) => x.libre); if (p) setF((a) => ({ ...a, personal_id: p.id })) }
  }, [previa.datos, f.tipo, f.personal_id])

  const guardar = async () => {
    const r = f.tipo === 'alquiler' ? await enviar('crear_alquiler', null, datos) : await enviar('crear_bloque', null, datos)
    if (r?.ok) { sessionStorage.removeItem(BORRADOR); navegar(`/grilla?fecha=${f.fecha}&vista=dia&sector=todos`) }
  }
  const proponer = async () => {
    const r = await enviar('crear_plan', null, { nombre: `${NOMBRE_TIPO[f.tipo]} en ${cancha?.nombre}`, origen: 'prioridad', motivo: 'Actividad de mayor prioridad sobre bloques ya cargados', cambios: [{ operacion: 'crear', datos }] })
    if (r?.ok) { sessionStorage.removeItem(BORRADOR); navegar(`/propuestas?ver=${r.id}`) }
  }
  const crearJugador = async () => {
    const r = await alta.enviar('guardar_jugador', null, { nombre: nombreNuevo })
    if (r?.ok) { poner({ jugador_id: r.id! }); setNombreNuevo(null) }
  }
  const p = previa.datos
  const problemas = p?.problemas ?? []
  const soloDesplazables = problemas.length > 0 && problemas.every((x) => x.desplazable)
  const listo = !!p?.completo && problemas.length === 0
  return (
    <>
      <Link to={`/grilla?fecha=${f.fecha}`} className="mb-3 inline-flex min-h-11 items-center gap-1.5 font-bold text-cancha"><ArrowLeft aria-hidden className="size-4" />Volver a la grilla</Link>
      <Titulo>Nuevo bloque</Titulo>
      {borrador && <p className="mb-4 flex flex-wrap items-center gap-x-3 text-gris">Recuperamos lo que habías empezado a cargar.<Boton variante="texto" className="px-0" onClick={() => { sessionStorage.removeItem(BORRADOR); navegar('/grilla') }}>Descartar el borrador</Boton></p>}
      <Estado {...listas} reintentar={listas.recargar} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <form className="hoja space-y-5 p-5" onSubmit={(e) => { e.preventDefault(); void guardar() }} id="nuevo">
          <fieldset>
            <legend className="mb-1.5 text-sm font-bold text-cancha">Actividad</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIPOS.map((t) => (
                <label key={t} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-md border-2 px-3 text-sm font-bold has-focus-visible:outline-3 has-focus-visible:outline-pelota ${f.tipo === t ? 'border-cancha bg-nave' : 'border-linea bg-white'}`}>
                  <input type="radio" name="tipo" className="sr-only" checked={f.tipo === t} onChange={() => poner({ tipo: t, personal_id: '' })} />
                  <span className={`iman iman-${t} h-5 w-3 shrink-0`} />{t === 'clase' ? 'Clase o escuela' : NOMBRE_TIPO[t]}
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-gris">Los torneos se cargan desde <Link to="/torneos" className="font-bold text-cancha underline">Torneos</Link>, porque pueden desplazar otras actividades.</p>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="Cancha">{(x) => <select {...x} className="campo" value={f.cancha_id} onChange={(e) => poner({ cancha_id: e.target.value })}>{cat.canchas.map((c) => <option key={c.id} value={c.id}>{c.nombre} · Sector {c.sector_id}{c.estado !== 'Habilitada' ? ` · ${c.estado}` : ''}</option>)}</select>}</Campo>
            <Campo etiqueta="Fecha">{(x) => <input {...x} type="date" className="campo" value={f.fecha} onChange={(e) => poner({ fecha: e.target.value })} />}</Campo>
            <Campo etiqueta="Hora de inicio" ayuda="Múltiplos de 30 minutos">{(x) => (
              <select {...x} className="campo" value={f.hora} onChange={(e) => poner({ hora: e.target.value })}>
                <option value="">Elegí la hora</option>
                {Array.from({ length: (cat.cierre - cat.apertura) * 2 }, (_, i) => cat.apertura * 60 + i * 30).map((m) => { const h = `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`; return <option key={h}>{h}</option> })}
              </select>
            )}</Campo>
            <Campo etiqueta="Duración" ayuda={f.tipo === 'clase' ? 'La define el nivel del grupo' : undefined}>{(x) => <select {...x} className="campo" value={duracion} disabled={duraciones.length === 1} onChange={(e) => poner({ duracion: Number(e.target.value) })}>{(f.tipo === 'clase' ? [duracion] : duraciones).map((d) => <option key={d} value={d}>{d} minutos</option>)}</select>}</Campo>
          </div>
          {f.tipo === 'clase' && <Campo etiqueta="Grupo" ayuda="Agrega una clase suelta. Las semanales se crean con el grupo, en Clases y escuela.">{(x) => <select {...x} className="campo" value={f.grupo_id} onChange={(e) => poner({ grupo_id: e.target.value, personal_id: '' })}><option value="">Elegí el grupo</option>{listas.datos?.grupos.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}</select>}</Campo>}
          {f.tipo === 'mantenimiento' && <Campo etiqueta="Tarea">{(x) => <select {...x} className="campo" value={f.tarea_id} onChange={(e) => poner({ tarea_id: e.target.value })}><option value="">Elegí la tarea</option>{listas.datos?.tareas.filter((t) => !t.deporte || t.deporte === cancha?.deporte).map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select>}</Campo>}
          {(f.tipo === 'alquiler' || f.tipo === 'particular') && (
            <div className="grid gap-4 sm:grid-cols-2">
              {f.tipo === 'particular' && <Campo etiqueta="Nivel">{(x) => <select {...x} className="campo" value={f.nivel_id} onChange={(e) => poner({ nivel_id: e.target.value, personal_id: '' })}><option value="">Elegí el nivel</option>{cat.niveles.filter((n) => n.deporte === cancha?.deporte).map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}</select>}</Campo>}
              <Campo etiqueta={f.tipo === 'particular' ? 'Alumnos' : 'Jugadores'}>{(x) => <select {...x} className="campo" value={alumnos} onChange={(e) => poner({ jugadores: Number(e.target.value) })}>{(f.tipo === 'particular' ? [1, 2] : [2, 3, 4]).map((n) => <option key={n}>{n}</option>)}</select>}</Campo>
              <div>
                <Campo etiqueta="A nombre de">{(x) => <select {...x} className="campo" value={f.jugador_id} onChange={(e) => poner({ jugador_id: e.target.value })}><option value="">Elegí el jugador</option>{listas.datos?.jugadores.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}</select>}</Campo>
                {nombreNuevo === null ? <Boton variante="texto" className="px-0" onClick={() => setNombreNuevo('')}>Cargar jugador nuevo</Boton> : (
                  <div className="mt-2 flex items-end gap-2"><div className="flex-1"><Campo etiqueta="Alias del jugador">{(x) => <input {...x} className="campo" value={nombreNuevo} onChange={(e) => setNombreNuevo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void crearJugador() } }} />}</Campo></div><Boton variante="secundario" cargando={alta.enviando} onClick={crearJugador}>Cargar</Boton></div>
                )}
                {alta.aviso && alta.aviso.tono !== 'bien' && <div className="mt-2"><Aviso aviso={alta.aviso} /></div>}
              </div>
            </div>
          )}
          {f.tipo !== 'alquiler' && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-bold text-cancha">{f.tipo === 'mantenimiento' ? 'Quién lo hace' : 'Profesor'}</legend>
              {!p?.profesores.length ? <p className="text-gris">Completá la actividad, la hora y {f.tipo === 'particular' ? 'el nivel' : f.tipo === 'clase' ? 'el grupo' : 'la tarea'} para ver quién puede.</p> : (
                <ul className="space-y-2">
                  {[...p.profesores].sort((a, b) => Number(b.libre) - Number(a.libre)).map((x) => (
                    <li key={x.id}><label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-md border-2 px-3 py-2.5 has-focus-visible:outline-3 has-focus-visible:outline-pelota ${f.personal_id === x.id ? 'border-cancha bg-nave' : 'border-linea'}`}>
                      <input type="radio" name="profesor" className="mt-1 size-4 accent-cancha" checked={f.personal_id === x.id} onChange={() => poner({ personal_id: x.id })} />
                      <span><span className="font-bold">{x.nombre}</span>{x.libre ? <span className="ml-2 font-bold text-cesped-osc">Libre y habilitado</span> : <span className="block text-sm text-gris">{x.motivo}</span>}</span>
                    </label></li>
                  ))}
                </ul>
              )}
            </fieldset>
          )}
        </form>
        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start" aria-label="Revisión del bloque">
          {p?.precio && (
            <dl className="hoja p-5">
              <div className="flex items-baseline justify-between"><dt>Precio{p.precio.franja ? `, franja ${p.precio.franja}` : ''}</dt><dd className="font-titulo text-3xl font-extrabold text-cancha">{plata(p.precio.precio)}</dd></div>
              {p.precio.por_jugador !== undefined && <>
                <div className="mt-2 flex justify-between"><dt>Por jugador, entre {alumnos}</dt><dd className="font-bold">{plata(p.precio.por_jugador)}</dd></div>
                {p.precio.diferencia! > 0 && <div className="flex justify-between text-sm text-gris"><dt>Redondeo a favor del club</dt><dd>{plata(p.precio.diferencia!)}</dd></div>}
                <div className="flex justify-between"><dt>Seña</dt><dd className="font-bold">{plata(p.precio.sena!)}</dd></div>
              </>}
            </dl>
          )}
          <div aria-live="polite" className="space-y-3">
            {previa.error && <Aviso aviso={{ tono: 'red', texto: previa.error }} onActualizar={previa.recargar} />}
            {f.hora && problemas.length > 0 && !aviso && (
              <div className="rounded-md border-l-[6px] border-pelota bg-[#fdf8d8] px-4 py-3">
                <p className="font-bold">{p?.completo ? 'Así no se puede confirmar' : 'Falta completar'}</p>
                <ul className="mt-1 list-disc space-y-1.5 pl-5">{problemas.map((x, i) => <li key={i}>{x.mensaje}</li>)}</ul>
              </div>
            )}
            {listo && !aviso && <p className="flex items-center gap-2 rounded-md border-l-[6px] border-cesped bg-[#e9f6ef] px-4 py-3 font-bold"><Check aria-hidden className="size-5" />{f.tipo === 'alquiler' ? 'La cancha está libre.' : 'Cancha y profesor están libres todo el turno.'}</p>}
            <Aviso aviso={aviso} onActualizar={() => { setAviso(null); void previa.recargar() }} />
          </div>
          {soloDesplazables && <Boton className="w-full" cargando={enviando} onClick={proponer}>Armar propuesta para desplazarlo</Boton>}
          <Boton type="submit" form="nuevo" variante="verde" className="min-h-12 w-full" disabled={!f.hora} cargando={enviando}>{f.tipo === 'alquiler' ? 'Reservar cancha' : 'Confirmar bloque'}</Boton>
        </aside>
      </div>
    </>
  )
}
