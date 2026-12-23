import { useEffect, useMemo, useRef, useState, type PointerEvent as EventoPuntero } from 'react'
import { chocaCon, mediaHora, posicion } from '../dominio/ocupacion.ts'
import { ahoraEnClub, aMinutos, deMinutos, horaCorta, horaDe, textoTramo, tramoEnMinutos } from '../dominio/tiempo.ts'
import { useCatalogo } from '../lib/datos.tsx'
import { NOMBRE_TIPO, type Bloque, type TipoBloque } from '../lib/tipos.ts'

export type Columna = { clave: string; grupo: string; titulo: string; detalle?: string; bloques: Bloque[]; hoy?: boolean; onLibre?: (hora: string, duracion?: number) => void; fecha?: string; cancha_id?: string }
type Arrastre = { bloque: Bloque | null; col: number; desde: number; hasta: number }

const ALTO = 20
export const claseIman = (b: Pick<Bloque, 'tipo' | 'estado'>) =>
  `iman ${b.estado === 'Pendiente' ? 'iman-pendiente' : `iman-${b.tipo}`} ${['Jugada', 'Dictada', 'Realizada'].includes(b.estado) ? 'iman-cerrado' : ''}`

/** El pizarrón de recepción: una columna por cancha o por persona, un imán por bloque. */
export function Pizarron({ columnas, onBloque, angosta, etiqueta, movible, onMover, apagado }: {
  columnas: Columna[]; onBloque: (b: Bloque) => void; angosta?: boolean; etiqueta: string
  movible?: (b: Bloque, destino?: Columna) => boolean; onMover?: (b: Bloque, col: Columna, hora: string) => void; apagado?: (b: Bloque) => boolean
}) {
  const cat = useCatalogo()
  // Si el horario del club cambió, lo que ya estaba agendado afuera se sigue viendo.
  const [apertura, cierre] = useMemo(() => {
    const t = columnas.flatMap((c) => c.bloques.map(tramoEnMinutos))
    return [Math.min(cat.apertura, ...t.map((x) => Math.floor(x.desde / 60))), Math.max(cat.cierre, ...t.map((x) => Math.ceil(x.hasta / 60)))]
  }, [columnas, cat.apertura, cat.cierre])
  const horas = Array.from({ length: cierre - apertura }, (_, i) => apertura + i)
  const altura = horas.length * 2 * ALTO
  const grupos = useMemo(() => {
    const g: { nombre: string; n: number; hoy?: boolean }[] = []
    for (const c of columnas) if (g.at(-1)?.nombre === c.grupo) g.at(-1)!.n++
      else g.push({ nombre: c.grupo, n: 1, hoy: c.hoy })
    return g
  }, [columnas])
  const plantilla = { gridTemplateColumns: `2.75rem repeat(${columnas.length}, minmax(${angosta ? '5.1rem' : '6.25rem'}, 1fr))` }

  // La semana abre parada en el día de hoy; los anteriores quedan a la izquierda.
  const caja = useRef<HTMLDivElement>(null)
  const hoyEn = columnas.findIndex((c) => c.hoy)
  useEffect(() => {
    const e = caja.current
    if (e) e.scrollLeft = hoyEn > 0 && columnas[0].grupo !== columnas[hoyEn].grupo ? ((e.scrollWidth - 44) / columnas.length) * hoyEn : 0
  }, [hoyEn, columnas.length])

  // Con mouse se arrastra: un bloque para moverlo, un espacio libre para elegir la duración. El dedo desplaza la grilla y toca.
  const [arrastre, setArrastre] = useState<Arrastre | null>(null)
  const recienSolto = useRef(false)
  const soltar = useRef<(() => void) | null>(null)
  useEffect(() => () => soltar.current?.(), [])
  const empezar = (e: EventoPuntero, col: number, bloque: Bloque | null) => {
    if (e.pointerType === 'touch' || e.button !== 0) return
    if (bloque ? !onMover || !movible?.(bloque) : !columnas[col].onLibre) return
    const inicio = { x: e.clientX, y: e.clientY }
    const cajaCol = (e.currentTarget as HTMLElement).closest('[data-col]')!
    const minutoEn = (y: number, c: Element) => ((y - c.getBoundingClientRect().top) / ALTO) * 30 + apertura * 60
    const t = bloque ? tramoEnMinutos(bloque) : null
    const agarre = t ? minutoEn(e.clientY, cajaCol) - t.desde : 0
    const ancla = Math.floor(minutoEn(e.clientY, cajaCol) / 30) * 30
    let ultimo: Arrastre | null = null
    const mover = (m: PointerEvent) => {
      if (!ultimo && Math.hypot(m.clientX - inicio.x, m.clientY - inicio.y) < 6) return
      const k = caja.current!, r = k.getBoundingClientRect()
      k.scrollBy(m.clientX > r.right - 30 ? 14 : m.clientX < r.left + 60 ? -14 : 0, m.clientY > r.bottom - 24 ? 10 : m.clientY < r.top + 60 ? -10 : 0)
      if (t) {
        const c = document.elementsFromPoint(m.clientX, m.clientY).find((x) => x instanceof HTMLElement && x.dataset.col) as HTMLElement | undefined
        if (!c) return
        const desde = mediaHora(minutoEn(m.clientY, c) - agarre, t.hasta - t.desde, apertura, cierre)
        ultimo = { bloque, col: Number(c.dataset.col), desde, hasta: desde + t.hasta - t.desde }
      } else {
        const hasta = Math.min(cierre * 60, ancla + (minutoEn(m.clientY, cajaCol) - ancla > 75 ? 90 : 60))
        ultimo = { bloque: null, col, desde: Math.min(ancla, hasta - 60), hasta }
      }
      setArrastre(ultimo)
    }
    const terminar = () => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', alSoltar); window.removeEventListener('pointercancel', terminar); window.removeEventListener('keydown', tecla)
      soltar.current = null
      if (ultimo) { recienSolto.current = true; setTimeout(() => { recienSolto.current = false }, 0) }
      ultimo = null
      setArrastre(null)
    }
    const alSoltar = () => {
      const u = ultimo
      terminar()
      if (!u) return
      const c = columnas[u.col]
      if (!u.bloque) c.onLibre?.(deMinutos(u.desde), u.hasta - u.desde)
      else if (movible!(u.bloque, c) && (u.desde !== t!.desde || u.col !== col)) onMover!(u.bloque, c, deMinutos(u.desde))
    }
    const tecla = (k: KeyboardEvent) => { if (k.key === 'Escape') terminar() }
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', alSoltar); window.addEventListener('pointercancel', terminar); window.addEventListener('keydown', tecla)
    soltar.current = terminar
  }
  const ahora = aMinutos(horaDe(ahoraEnClub()))

  return (
    <div ref={caja} role="region" aria-label={etiqueta} tabIndex={0} className={`hoja relative max-h-[calc(100dvh-10rem)] min-h-80 overflow-auto overscroll-contain select-none ${arrastre?.bloque ? 'cursor-grabbing' : ''}`}>
      <div className="sticky top-0 z-20 grid w-max min-w-full bg-cancha text-white" style={plantilla}>
        <div className="sticky left-0 z-10 row-span-2 bg-cancha" />
        {grupos.map((g, i) => (
          <div key={i} style={{ gridColumn: `span ${g.n}` }} className={`border-l-2 border-white/70 py-1.5 text-center font-titulo text-sm font-bold first-letter:uppercase ${g.hoy ? 'bg-cesped-osc' : ''}`}>
            <span className="sticky left-14 px-2">{g.nombre}{g.hoy ? ' · hoy' : ''}</span>
          </div>
        ))}
        {columnas.map((c, i) => (
          <div key={c.clave} className={`truncate border-t border-white/20 px-1 py-1 text-center text-xs ${i && columnas[i - 1].grupo === c.grupo ? 'border-l border-l-white/20' : 'border-l-2 border-l-white/70'}`} title={c.detalle}>
            {c.titulo}
          </div>
        ))}
      </div>
      <div className="grid w-max min-w-full" style={plantilla}>
        <div className="sticky left-0 z-10 bg-white" style={{ height: altura }}>
          {horas.map((h, i) => <span key={h} className="absolute right-1.5 text-xs text-gris tabular-nums" style={{ top: i * 2 * ALTO + 1 }}>{h}</span>)}
        </div>
        {columnas.map((c, i) => (
          <div key={c.clave} data-col={i} onPointerDown={(e) => { if (e.target === e.currentTarget) empezar(e, i, null) }} onClick={(e) => {
            if (!c.onLibre || e.target !== e.currentTarget || recienSolto.current) return
            const m = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / ALTO) * 30 + apertura * 60
            c.onLibre(deMinutos(m))
          }}
            className={`relative ${c.onLibre ? 'cursor-copy hover:bg-[#eaf6f0]' : ''} ${i && columnas[i - 1].grupo === c.grupo ? 'border-l border-linea' : 'border-l-2 border-[#8c9aa8]'}`}
            style={{ height: altura, backgroundImage: `repeating-linear-gradient(to bottom, #dfe5ea 0 1px, transparent 1px ${ALTO * 2}px)` }}>
            {c.bloques.map((b) => {
              const p = posicion(b, apertura, ALTO)
              const quien = b.tipo === 'alquiler' ? b.jugador : b.personal
              return (
                <button key={b.id} type="button" onPointerDown={(e) => empezar(e, i, b)} onClick={() => { if (!recienSolto.current) onBloque(b) }}
                  title={[b.nombre, `${c.titulo}, ${textoTramo(b)}`, quien, b.estado, movible?.(b) ? 'Arrastralo para moverlo' : null].filter(Boolean).join('\n')}
                  aria-label={`${b.nombre}, ${c.grupo} ${textoTramo(b)}, ${c.titulo}, ${b.estado}${quien ? `, ${quien}` : ''}`}
                  className={`${claseIman(b)} absolute inset-x-0.5 flex flex-col justify-start overflow-hidden px-1 py-1 text-xs leading-tight hover:brightness-110 focus-visible:z-10 ${arrastre?.bloque?.id === b.id ? 'opacity-40' : apagado?.(b) ? 'opacity-15' : ''} ${movible?.(b) ? 'cursor-grab' : ''}`}
                  style={{ top: p.top + 1, height: p.alto - 3 }}>
                  <span className={`font-extrabold ${p.alto >= 60 ? 'line-clamp-2' : 'block truncate'}`}>{b.nombre}</span>
                  <span className="block truncate tracking-tight tabular-nums">{textoTramo(b).replace('de ', '').replace(' a ', '–')}</span>
                  {p.alto >= 50 && quien && <span className="block truncate">{quien}</span>}
                </button>
              )
            })}
            {c.hoy && ahora > apertura * 60 && ahora < cierre * 60 && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-ladrillo" style={{ top: ((ahora - apertura * 60) / 30) * ALTO }} />}
            {arrastre?.col === i && <Sombra a={arrastre} col={c} permitido={!arrastre.bloque || !!movible?.(arrastre.bloque, c)} top={((arrastre.desde - apertura * 60) / 30) * ALTO} />}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Lo que se está arrastrando, con el horario donde caería. Verde si parece libre, amarillo si choca. */
function Sombra({ a, col, permitido, top }: { a: Arrastre; col: Columna; permitido: boolean; top: number }) {
  const choque = permitido ? chocaCon(col.bloques, a.desde, a.hasta, a.bloque?.id) : undefined
  return (
    <div className={`pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-[5px] border-2 border-dashed px-1 py-0.5 text-xs leading-tight font-bold ${permitido && !choque ? 'border-cesped-osc bg-[#d6eee1]/95 text-[#14532f]' : 'border-tinta bg-pelota/95 text-tinta'}`}
      style={{ top: top + 1, height: ((a.hasta - a.desde) / 30) * ALTO - 3 }}>
      {horaCorta(a.desde)}–{horaCorta(a.hasta)}
      <span className="block truncate font-normal">{!permitido ? 'Acá no va' : choque ? `Choca: ${choque.nombre}` : a.bloque ? a.bloque.nombre : 'Nuevo'}</span>
    </div>
  )
}

export type FiltroActividad = TipoBloque | 'pendiente' | null
/** Las referencias de color también filtran: tocar una deja en primer plano solo esa actividad. */
export function Referencias({ elegido, onElegir }: { elegido: FiltroActividad; onElegir: (f: FiltroActividad) => void }) {
  return (
    <div role="group" className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 py-1 text-sm sm:flex-wrap" aria-label="Resaltar por actividad">
      {([...Object.keys(NOMBRE_TIPO), 'pendiente'] as Exclude<FiltroActividad, null>[]).map((t) => (
        <button key={t} type="button" aria-pressed={elegido === t} onClick={() => onElegir(elegido === t ? null : t)} className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 ${elegido === t ? 'border-cancha bg-white font-bold ring-1 ring-cancha' : 'border-linea bg-white hover:border-cancha'}`}>
          <span className={`iman iman-${t} inline-block h-3.5 w-5`} />{t === 'pendiente' ? 'Pendiente de seña' : NOMBRE_TIPO[t]}
        </button>
      ))}
    </div>
  )
}
