import { AlertTriangle, Check, CircleDot, Copy, Share2, WifiOff, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { enlaceWhatsApp } from '../dominio/compartir.ts'
import type { Aviso as TipoAviso } from '../lib/datos.tsx'

type Variante = 'principal' | 'secundario' | 'peligro' | 'verde' | 'texto'
const ESTILOS: Record<Variante, string> = {
  principal: 'bg-cancha text-white hover:bg-cancha-2',
  verde: 'bg-cesped-osc text-white hover:bg-[#16633d]',
  secundario: 'border border-cancha bg-white text-cancha hover:bg-nave',
  peligro: 'border border-ladrillo-osc bg-white text-ladrillo-osc hover:bg-[#fbeeec]',
  texto: 'text-cancha underline underline-offset-4 hover:no-underline',
}
export function Boton({ variante = 'principal', className = '', cargando, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; cargando?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || cargando}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md py-2 font-titulo text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${/\bpx-/.test(className) ? '' : 'px-4'} ${ESTILOS[variante]} ${className}`}>
      {cargando ? 'Guardando…' : children}
    </button>
  )
}

export function Campo({ etiqueta, ayuda, error, children }: { etiqueta: string; ayuda?: string; error?: string; children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId()
  const nota = error ?? ayuda
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-cancha">{etiqueta}</label>
      {children({ id, 'aria-describedby': nota ? `${id}-n` : undefined, 'aria-invalid': error ? true : undefined })}
      {nota && <p id={`${id}-n`} className={`mt-1 text-sm ${error ? 'font-bold text-ladrillo-osc' : 'text-gris'}`}>{nota}</p>}
    </div>
  )
}

/** El amarillo pelota marca conflictos. El corte de conexión va en ladrillo. */
export function Aviso({ aviso, onActualizar, children }: { aviso: TipoAviso; onActualizar?: () => void; children?: ReactNode }) {
  if (!aviso) return null
  const estilo = { bien: 'border-cesped bg-[#e9f6ef]', conflicto: 'border-pelota bg-[#fdf8d8]', red: 'border-ladrillo bg-[#fbeeec]' }[aviso.tono]
  const Icono = { bien: Check, conflicto: AlertTriangle, red: WifiOff }[aviso.tono]
  return (
    <div role={aviso.tono === 'bien' ? 'status' : 'alert'} className={`flex gap-3 rounded-md border-l-[6px] px-4 py-3 ${estilo}`}>
      <Icono aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{aviso.texto}</p>
        {children}
        {onActualizar && aviso.tono !== 'bien' && <button type="button" onClick={onActualizar} className="mt-1 min-h-9 font-bold text-cancha underline underline-offset-4">Actualizar los datos</button>}
      </div>
    </div>
  )
}

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="hoja border-dashed px-6 py-10 text-center">
      <CircleDot aria-hidden className="mx-auto mb-3 size-7 text-gris" />
      <p className="font-titulo font-semibold text-cancha">{titulo}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-gris">{children}</div>}
    </div>
  )
}

export function Estado({ cargando, error, datos, reintentar }: { cargando: boolean; error: string | null; datos: unknown; reintentar: () => void }) {
  if (error) return <Aviso aviso={{ tono: 'red', texto: `${error} ${datos ? 'Lo que ves puede estar desactualizado.' : ''}` }} onActualizar={reintentar} />
  if (cargando && !datos) return <p role="status" className="py-10 text-center text-gris">Cargando…</p>
  return null
}

const TONOS: Record<string, string> = {
  Pendiente: 'bg-white text-cancha ring-1 ring-cancha', Confirmada: 'bg-cancha text-white', Jugada: 'bg-[#d6eee1] text-[#14532f]', Dictada: 'bg-[#d6eee1] text-[#14532f]', Realizada: 'bg-[#d6eee1] text-[#14532f]',
  Ausente: 'bg-[#f6dcd8] text-[#7c2319]', Cancelada: 'bg-[#e3e7eb] text-[#3c4752]', Desplazada: 'bg-pelota text-tinta',
  Habilitada: 'bg-[#d6eee1] text-[#14532f]', 'En mantenimiento': 'bg-pelota text-tinta', Cerrada: 'bg-[#e3e7eb] text-[#3c4752]',
  Abierta: 'bg-pelota text-tinta', Resuelta: 'bg-[#d6eee1] text-[#14532f]', Descartada: 'bg-[#e3e7eb] text-[#3c4752]',
  Aplicada: 'bg-[#d6eee1] text-[#14532f]', Aplicado: 'bg-[#d6eee1] text-[#14532f]', Rechazada: 'bg-[#f6dcd8] text-[#7c2319]', Rechazado: 'bg-[#f6dcd8] text-[#7c2319]', Reemplazada: 'bg-[#e3e7eb] text-[#3c4752]',
  Propuesto: 'bg-white text-cancha ring-1 ring-cancha', Programado: 'bg-cancha text-white', Inscripto: 'bg-[#d6eee1] text-[#14532f]', 'En espera': 'bg-pelota text-tinta', Baja: 'bg-[#e3e7eb] text-[#3c4752]',
}
export const Etiqueta = ({ children }: { children: string }) => <span className={`inline-block rounded px-2 py-0.5 text-xs font-bold whitespace-nowrap ${TONOS[children] ?? 'bg-[#e3e7eb]'}`}>{children}</span>

export function Titulo({ children, bajada, acciones }: { children: ReactNode; bajada?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold sm:text-3xl">{children}</h1>
        {bajada && <p className="mt-1 max-w-2xl text-gris">{bajada}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </header>
  )
}

/** Ventana lateral en escritorio, hoja completa en el celular. <dialog> resuelve foco, Escape y fondo inerte. */
export function Ventana({ titulo, abierta, onCerrar, children }: { titulo: string; abierta: boolean; onCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  const desdeFondo = useRef(false) // seleccionar texto y soltar el mouse afuera no es tocar el fondo
  useEffect(() => {
    const d = ref.current!
    if (abierta && !d.open) d.showModal()
    if (!abierta && d.open) d.close()
  }, [abierta])
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onCerrar} onPointerDown={(e) => { desdeFondo.current = e.target === ref.current }} onClick={(e) => { if (e.target === ref.current && desdeFondo.current) onCerrar() }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-white p-0 sm:ml-auto sm:w-[30rem]">
      {abierta && (
        <div className="flex min-h-full flex-col">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-cancha py-2 pr-2 pl-5 text-white">
            <h2 id={id} className="font-bold text-white">{titulo}</h2>
            <button type="button" onClick={onCerrar} aria-label="Cerrar" className="grid size-11 place-items-center rounded-md hover:bg-cancha-2"><X aria-hidden /></button>
          </div>
          <div className="flex-1 p-5">{children}</div>
        </div>
      )}
    </dialog>
  )
}

/** Compartir prepara el texto; quien lo manda es la persona. Copiar funciona aunque no haya WhatsApp. */
export function Compartir({ texto, etiqueta = 'Compartir por WhatsApp', onCompartir }: { texto: string; etiqueta?: string; onCompartir?: () => void }) {
  const [copiado, setCopiado] = useState<'si' | 'no' | null>(null)
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setCopiado('si') } catch { setCopiado('no') }
    setTimeout(() => setCopiado(null), 4000)
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <a href={enlaceWhatsApp(texto)} target="_blank" rel="noreferrer" onClick={onCompartir}
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-cesped-osc px-4 py-2 font-titulo text-sm font-semibold text-white hover:bg-[#16633d]"><Share2 aria-hidden className="size-4" />{etiqueta}</a>
        <Boton variante="secundario" onClick={copiar}><Copy aria-hidden className="size-4" />{copiado === 'si' ? 'Copiado' : 'Copiar texto'}</Boton>
      </div>
      {copiado === 'no' && <textarea readOnly aria-label="Texto para copiar" className="campo mt-2" rows={3} value={texto} onFocus={(e) => e.target.select()} />}
    </div>
  )
}

export function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: `${tipo};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Pestanas<T extends string>({ valor, opciones, onCambio, etiqueta }: { valor: T; opciones: { id: T; nombre: string }[]; onCambio: (v: T) => void; etiqueta: string }) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex max-w-full overflow-x-auto rounded-md border border-cancha bg-white">
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={valor === o.id} onClick={() => onCambio(o.id)}
          className={`min-h-11 shrink-0 px-3.5 text-sm font-bold ${valor === o.id ? 'bg-cancha text-white' : 'text-cancha hover:bg-nave'}`}>{o.nombre}</button>
      ))}
    </div>
  )
}

export const Dato = ({ etiqueta, children }: { etiqueta: string; children: ReactNode }) => (
  <div><dt className="text-sm text-gris">{etiqueta}</dt><dd className="font-bold">{children}</dd></div>
)
