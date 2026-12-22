import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { porMomento } from '../dominio/ocupacion.ts'
import { calcularAlquiler, plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaDe, fechaLarga, horaDe, sumarDias, textoTramo } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { useCatalogo, useDatos } from '../lib/datos.tsx'
import type { Cancha } from '../lib/tipos.ts'
import { Estado, Pestanas, Vacio } from './piezas.tsx'

type Ocupado = { cancha_id: string; inicio: string; fin: string; actividad: string }

/** Disponibilidad del día en una sola columna. Muestra qué ocupa cada cancha, nunca quién. */
export function DiaDisponible({ fecha, onFecha, onElegir, soloLectura }: {
  fecha: string; onFecha: (f: string) => void; onElegir?: (c: Cancha, hora: string, duracion: number) => void
  soloLectura?: boolean
}) {
  const cat = useCatalogo()
  const hoy = fechaDe(ahoraEnClub())
  const [deporte, setDeporte] = useState<'padel' | 'pickleball'>('padel')
  const [duracion, setDuracion] = useState<'60' | '90'>('90')
  const min = deporte === 'pickleball' ? 60 : Number(duracion)
  const d = useDatos(async () => {
    const [libres, ocupados] = await Promise.all([
      rpc<{ cancha_id: string; inicio: string }[]>('padel_huecos', { p_fecha: fecha, p_duracion: min }),
      rpc<Ocupado[]>('padel_disponibilidad', { p_fecha: fecha }),
    ])
    return { libres, ocupados, fecha, min }
  }, [fecha, min])
  const vigente = d.datos?.fecha === fecha && d.datos.min === min ? d.datos : null
  const boton = 'grid size-12 shrink-0 place-items-center rounded-md border border-cancha bg-white text-cancha disabled:opacity-40'
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Día anterior" disabled={fecha <= hoy} onClick={() => onFecha(sumarDias(fecha, -1))} className={boton}><ChevronLeft aria-hidden /></button>
        <label className="relative flex min-h-12 flex-1 items-center justify-center rounded-md border border-cancha bg-white px-2 text-center font-titulo font-bold text-cancha focus-within:outline-3 focus-within:outline-pelota">
          <span className="first-letter:uppercase">{fecha === hoy ? `Hoy, ${fechaLarga(fecha)}` : fechaLarga(fecha)}</span>
          <input type="date" aria-label="Elegir fecha" min={hoy} max={sumarDias(hoy, 60)} value={fecha} onChange={(e) => e.target.value && onFecha(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
        <button type="button" aria-label="Día siguiente" disabled={fecha >= sumarDias(hoy, 60)} onClick={() => onFecha(sumarDias(fecha, 1))} className={boton}><ChevronRight aria-hidden /></button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Pestanas etiqueta="Deporte" valor={deporte} onCambio={setDeporte} opciones={[{ id: 'padel', nombre: 'Pádel' }, { id: 'pickleball', nombre: 'Pickleball' }]} />
        {deporte === 'padel' && <Pestanas etiqueta="Duración" valor={duracion} onCambio={setDuracion} opciones={[{ id: '60', nombre: '60 min' }, { id: '90', nombre: '90 min' }]} />}
      </div>
      <Estado {...d} datos={vigente} reintentar={d.recargar} />
      {vigente && cat.canchas.filter((c) => c.deporte === deporte).map((c) => {
        const horas = vigente.libres.filter((l) => l.cancha_id === c.id).map((l) => horaDe(l.inicio))
        const ocupados = vigente.ocupados.filter((o) => o.cancha_id === c.id)
        return (
          <section key={c.id} className="hoja p-4" aria-labelledby={`c-${c.id}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`c-${c.id}`} className="text-lg font-bold">{c.nombre}</h2>
              <span className="text-sm text-gris">Sector {c.sector_id}</span>
            </div>
            {horas.length === 0 ? (
              <p className="mt-2 text-gris">{c.estado === 'Habilitada' ? `No quedan turnos de ${min} minutos.` : c.estado === 'Cerrada' ? 'La cancha está cerrada.' : 'La cancha está en mantenimiento.'}</p>
            ) : porMomento(horas).map((m) => (
              <div key={m.nombre} className="mt-3">
                <h3 className="mb-1.5 text-sm font-bold text-gris">{m.nombre}</h3>
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {m.horas.map((h) => {
                    const p = calcularAlquiler(cat, { deporte: c.deporte, fecha, hora: h, duracion: min, jugadores: 4 })
                    const cuerpo = <><span className="font-titulo text-lg font-extrabold">{h}</span><span className="text-sm">{p ? plata(p.precio) : ''}</span></>
                    const base = 'flex min-h-14 w-full flex-col items-center justify-center rounded-md border-2 border-cesped-osc bg-[#e9f6ef] leading-tight text-[#0f4a2b]'
                    return <li key={h}>{soloLectura ? <div className={base}>{cuerpo}</div> : <button type="button" onClick={() => onElegir?.(c, h, min)} aria-label={`Reservar ${c.nombre} a las ${h}, ${p ? plata(p.precio) : ''}`} className={`${base} hover:bg-cesped-osc hover:text-white`}>{cuerpo}</button>}</li>
                  })}
                </ul>
              </div>
            ))}
            {ocupados.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="min-h-9 py-1.5 font-bold text-cancha">Qué está ocupado ({ocupados.length})</summary>
                <ul className="mt-1 space-y-1">{ocupados.map((o) => <li key={o.inicio} className="flex justify-between gap-3 border-b border-linea py-1"><span>{o.actividad}</span><span className="tabular-nums">{textoTramo(o)}</span></li>)}</ul>
              </details>
            )}
          </section>
        )
      })}
      {vigente && !vigente.libres.some((l) => cat.canchas.find((c) => c.id === l.cancha_id)?.deporte === deporte) && <Vacio titulo="Ese día no quedan turnos">Probá con otra fecha u otra duración.</Vacio>}
    </div>
  )
}
