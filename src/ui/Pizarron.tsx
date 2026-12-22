import { useEffect, useMemo, useRef } from 'react'
import { posicion } from '../dominio/ocupacion.ts'
import { deMinutos, textoTramo, tramoEnMinutos } from '../dominio/tiempo.ts'
import { useCatalogo } from '../lib/datos.tsx'
import { NOMBRE_TIPO, type Bloque, type TipoBloque } from '../lib/tipos.ts'

export type Columna = { clave: string; grupo: string; titulo: string; detalle?: string; bloques: Bloque[]; hoy?: boolean; onLibre?: (hora: string) => void }

const ALTO = 20
export const claseIman = (b: Pick<Bloque, 'tipo' | 'estado'>) =>
  `iman ${b.estado === 'Pendiente' ? 'iman-pendiente' : `iman-${b.tipo}`} ${['Jugada', 'Dictada', 'Realizada'].includes(b.estado) ? 'iman-cerrado' : ''}`

/** El pizarrón de recepción: una columna por cancha o por persona, un imán por bloque. */
export function Pizarron({ columnas, onBloque, angosta, etiqueta }: { columnas: Columna[]; onBloque: (b: Bloque) => void; angosta?: boolean; etiqueta: string }) {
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

  return (
    <div ref={caja} role="region" aria-label={etiqueta} tabIndex={0} className="hoja relative max-h-[calc(100dvh-10rem)] min-h-80 overflow-auto overscroll-contain">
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
          <div key={c.clave} onClick={(e) => {
            if (!c.onLibre || e.target !== e.currentTarget) return
            const m = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / ALTO) * 30 + apertura * 60
            c.onLibre(deMinutos(m))
          }}
            className={`relative ${c.onLibre ? 'cursor-copy hover:bg-[#eaf6f0]' : ''} ${i && columnas[i - 1].grupo === c.grupo ? 'border-l border-linea' : 'border-l-2 border-[#8c9aa8]'}`}
            style={{ height: altura, backgroundImage: `repeating-linear-gradient(to bottom, #dfe5ea 0 1px, transparent 1px ${ALTO * 2}px)` }}>
            {c.bloques.map((b) => {
              const p = posicion(b, apertura, ALTO)
              const quien = b.tipo === 'alquiler' ? b.jugador : b.personal
              return (
                <button key={b.id} type="button" onClick={() => onBloque(b)}
                  aria-label={`${b.nombre}, ${c.grupo} ${textoTramo(b)}, ${c.titulo}, ${b.estado}${quien ? `, ${quien}` : ''}`}
                  className={`${claseIman(b)} absolute inset-x-0.5 flex flex-col justify-start overflow-hidden px-1 py-1 text-xs leading-tight hover:brightness-110 focus-visible:z-10`}
                  style={{ top: p.top + 1, height: p.alto - 3 }}>
                  <span className={`font-extrabold ${p.alto >= 60 ? 'line-clamp-2' : 'block truncate'}`}>{b.nombre}</span>
                  <span className="block truncate tracking-tight tabular-nums">{textoTramo(b).replace('de ', '').replace(' a ', '–')}</span>
                  {p.alto >= 50 && quien && <span className="block truncate">{quien}</span>}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Referencias({ tipos }: { tipos?: TipoBloque[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm" aria-label="Referencias de color">
      {(tipos ?? (Object.keys(NOMBRE_TIPO) as TipoBloque[])).map((t) => <li key={t} className="flex items-center gap-1.5"><span className={`iman iman-${t} inline-block h-3.5 w-5`} />{NOMBRE_TIPO[t]}</li>)}
      <li className="flex items-center gap-1.5"><span className="iman iman-pendiente inline-block h-3.5 w-5" />Pendiente de seña</li>
    </ul>
  )
}
