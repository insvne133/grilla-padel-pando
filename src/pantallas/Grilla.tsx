import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { coincide, esIntocable } from '../dominio/ocupacion.ts'
import { ahoraEnClub, fechaCorta, fechaDe, lunesDe, semanaDe, sumarDias, textoTramo } from '../dominio/tiempo.ts'
import { traerAgenda, traerPersonal } from '../lib/consultas.ts'
import { useCatalogo, useDatos } from '../lib/datos.tsx'
import { NOMBRE_TIPO, type Bloque } from '../lib/tipos.ts'
import { DetalleBloque } from '../ui/DetalleBloque.tsx'
import { MoverBloque, type Destino } from '../ui/MoverBloque.tsx'
import { Boton, Estado, Pestanas, Titulo, Vacio } from '../ui/piezas.tsx'
import { Pizarron, Referencias, type Columna, type FiltroActividad } from '../ui/Pizarron.tsx'

type Vista = 'semana' | 'dia' | 'personas'

export function Grilla() {
  const cat = useCatalogo()
  const navegar = useNavigate()
  const hoy = fechaDe(ahoraEnClub())
  const [params, setParams] = useSearchParams()
  const vista = (params.get('vista') as Vista) || (window.innerWidth < 768 ? 'dia' : 'semana')
  const fecha = params.get('fecha') || hoy
  const sector = params.get('sector') || 'todos'
  const poner = (x: Record<string, string>) => setParams({ vista, fecha, sector, ...x }, { replace: true })
  const [elegido, setElegido] = useState<string | null>(null)
  const [mudanza, setMudanza] = useState<{ id: string; destino: Destino } | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [actividad, setActividad] = useState<FiltroActividad>(null)
  const dias = vista === 'dia' ? [fecha] : semanaDe(fecha)
  const agenda = useDatos(() => traerAgenda(lunesDe(fecha), sumarDias(lunesDe(fecha), 6)), [lunesDe(fecha)])
  const personal = useDatos(traerPersonal, [])
  // La grilla queda abierta todo el día en recepción: se pone al día sola, salvo con una ficha abierta, para no cambiar lo que se está decidiendo.
  const { recargar } = agenda
  useEffect(() => {
    if (elegido || mudanza) return
    const f = () => { if (!document.hidden) void recargar() }
    const t = setInterval(f, 60_000)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) }
  }, [elegido, mudanza, recargar])
  const canchas = cat.canchas.filter((c) => sector === 'todos' || c.sector_id === sector)
  const visibles = (agenda.datos ?? []).filter((b) => canchas.some((c) => c.id === b.cancha_id))
  const enGrilla = visibles.filter((b) => b.ocupa)
  const desplazados = visibles.filter((b) => b.estado === 'Desplazada' && dias.includes(fechaDe(b.inicio)))
  const libre = (f: string, cancha: string) => (hora: string, duracion?: number) => navegar(`/grilla/nuevo?fecha=${f}&hora=${hora}&cancha=${cancha}${duracion ? `&duracion=${duracion}` : ''}`)

  const columnas: Columna[] = vista === 'personas'
    ? dias.flatMap((d) => (personal.datos ?? []).filter((p) => !p.archivado).map((p) => ({
        clave: `${d}${p.id}`, grupo: fechaCorta(d), hoy: d === hoy, titulo: p.nombre.replace('Profesor', 'Prof.').replace('Personal de cancha', 'Cancha'), detalle: p.nombre,
        bloques: enGrilla.filter((b) => b.personal_id === p.id && fechaDe(b.inicio) === d) })))
    : dias.flatMap((d) => canchas.map((c) => ({
        clave: `${d}${c.id}`, fecha: d, cancha_id: c.id, grupo: fechaCorta(d), hoy: d === hoy, titulo: c.nombre.replace('Pickleball', 'Pickle'), detalle: `${c.nombre}, Sector ${c.sector_id}`,
        bloques: enGrilla.filter((b) => b.cancha_id === c.id && fechaDe(b.inicio) === d), onLibre: d >= hoy ? libre(d, c.id) : undefined })))

  const deporte = (id?: string) => cat.canchas.find((c) => c.id === id)?.deporte
  // Se arrastra lo que «Proponer cambio» también deja mover: sin empezar, vigente, a otra cancha del mismo deporte y no en días pasados.
  const movible = (b: Bloque, a?: Columna) => vista !== 'personas' && ['Pendiente', 'Confirmada'].includes(b.estado) && b.inicio > ahoraEnClub() && !esIntocable(b)
    && (!a || (!!a.onLibre && deporte(a.cancha_id) === deporte(b.cancha_id)))
  const filtrando = !!busqueda.trim() || !!actividad
  const resalta = (b: Bloque) => (!actividad || (actividad === 'pendiente' ? b.estado === 'Pendiente' : b.tipo === actividad))
    && coincide(`${b.numero} ${b.nombre} ${NOMBRE_TIPO[b.tipo]} ${b.jugador ?? ''} ${b.personal ?? ''} ${b.estado}`, busqueda.trim())
  const encontrados = filtrando ? enGrilla.filter((b) => dias.includes(fechaDe(b.inicio)) && resalta(b)) : []

  const paso = vista === 'dia' ? 1 : 7
  const flecha = 'grid size-11 place-items-center rounded-md border border-cancha bg-white text-cancha hover:bg-nave'
  const actual: Bloque | null = agenda.datos?.find((b) => b.id === elegido) ?? null
  return (
    <>
      <Titulo acciones={<Boton variante="verde" onClick={() => navegar(`/grilla/nuevo?fecha=${fecha < hoy ? hoy : fecha}`)}><Plus aria-hidden className="size-4" />Nuevo bloque</Boton>}>
        {vista === 'dia' ? <span className="inline-block first-letter:uppercase">{fechaCorta(fecha)}</span> : `Semana del ${fechaCorta(lunesDe(fecha)).slice(4)} al ${fechaCorta(sumarDias(lunesDe(fecha), 6)).slice(4)}`}
      </Titulo>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          <button type="button" aria-label={vista === 'dia' ? 'Día anterior' : 'Semana anterior'} className={flecha} onClick={() => poner({ fecha: sumarDias(fecha, -paso) })}><ChevronLeft aria-hidden /></button>
          <Boton variante="secundario" onClick={() => poner({ fecha: hoy })}>Hoy</Boton>
          <button type="button" aria-label={vista === 'dia' ? 'Día siguiente' : 'Semana siguiente'} className={flecha} onClick={() => poner({ fecha: sumarDias(fecha, paso) })}><ChevronRight aria-hidden /></button>
        </div>
        <Pestanas etiqueta="Vista" valor={vista} onCambio={(v) => poner({ vista: v })} opciones={[{ id: 'semana', nombre: 'Semana' }, { id: 'dia', nombre: 'Día' }, { id: 'personas', nombre: 'Por persona' }]} />
        <Pestanas etiqueta="Sector" valor={sector} onCambio={(s) => poner({ sector: s })} opciones={[{ id: 'todos', nombre: 'Todos' }, { id: 'A', nombre: 'Sector A' }, { id: 'B', nombre: 'Sector B' }, { id: 'C', nombre: 'Sector C' }]} />
        <label className="relative w-full sm:w-72"><span className="sr-only">Buscar en la grilla</span><Search aria-hidden className="absolute top-3 left-3 size-5 text-gris" /><input type="search" className="campo pl-10" placeholder="Buscar persona o actividad" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Referencias elegido={actividad} onElegir={setActividad} />
        <p role="status" className="text-sm font-bold">{filtrando && agenda.datos ? (encontrados.length === 0 ? 'Nada coincide en este período' : encontrados.length === 1 ? '1 bloque coincide' : `${encontrados.length} bloques coinciden`) : ''}</p>
        {encontrados.length > 0 && encontrados.length <= 3 && encontrados.map((b) => <button key={b.id} type="button" className="min-h-9 text-sm underline underline-offset-4" onClick={() => setElegido(b.id)}>{b.nombre}, {fechaCorta(fechaDe(b.inicio))} {textoTramo(b)}</button>)}
      </div>
      <Estado {...agenda} reintentar={agenda.recargar} />
      {desplazados.length > 0 && (
        <div className="mb-3 rounded-md border-l-[6px] border-pelota bg-[#fdf8d8] px-4 py-2.5">
          <p className="font-bold">Desplazados sin lugar</p>
          <ul className="flex flex-wrap gap-x-4">{desplazados.map((b) => <li key={b.id}><button type="button" className="min-h-9 text-left underline underline-offset-4" onClick={() => setElegido(b.id)}>{b.nombre} de {b.jugador ?? b.personal}, {fechaCorta(fechaDe(b.inicio))} {textoTramo(b)}</button></li>)}</ul>
        </div>
      )}
      {agenda.datos && enGrilla.length === 0 && <div className="mb-3"><Vacio titulo="No hay nada agendado en este período">Tocá un espacio libre de la grilla o «Nuevo bloque» para empezar.</Vacio></div>}
      {agenda.datos && <Pizarron columnas={columnas} onBloque={(b) => setElegido(b.id)} angosta={vista !== 'dia' && columnas.length > 14} etiqueta="Grilla de canchas. Desplazate con las flechas."
        movible={movible} apagado={filtrando ? (b) => !resalta(b) : undefined} onMover={(b, c, hora) => setMudanza({ id: b.id, destino: { fecha: c.fecha!, hora, cancha_id: c.cancha_id! } })} />}
      <p className="mt-2 hidden text-sm text-gris pointer-fine:block">Arrastrá un bloque para moverlo o un espacio libre para elegir la duración. También podés tocar un bloque y usar «Proponer cambio».</p>
      <MoverBloque bloque={agenda.datos?.find((b) => b.id === mudanza?.id) ?? null} destino={mudanza?.destino ?? null} onCerrar={() => setMudanza(null)} />
      <DetalleBloque bloque={actual} onCerrar={() => setElegido(null)} onActualizar={agenda.recargar} />
    </>
  )
}
