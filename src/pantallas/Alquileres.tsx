import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaCorta, fechaDe, sumarDias, textoTramo } from '../dominio/tiempo.ts'
import { traerAgenda } from '../lib/consultas.ts'
import { useCatalogo, useDatos } from '../lib/datos.tsx'
import { DetalleBloque } from '../ui/DetalleBloque.tsx'
import { Boton, Campo, Estado, Etiqueta, Titulo, Vacio } from '../ui/piezas.tsx'

const ESTADOS = ['Pendiente', 'Confirmada', 'Jugada', 'Ausente', 'Cancelada', 'Desplazada']

export function Alquileres() {
  const cat = useCatalogo()
  const navegar = useNavigate()
  const hoy = fechaDe(ahoraEnClub())
  const [desde, setDesde] = useState(sumarDias(hoy, -7))
  const [hasta, setHasta] = useState(sumarDias(hoy, 30))
  const [estado, setEstado] = useState('')
  const [buscar, setBuscar] = useState('')
  const [elegido, setElegido] = useState<string | null>(null)
  const d = useDatos(() => (desde <= hasta ? traerAgenda(desde, hasta) : Promise.resolve([])), [desde, hasta])
  const lista = (d.datos ?? []).filter((b) => b.tipo === 'alquiler' && (!estado || b.estado === estado) && (!buscar || `${b.jugador} ${b.numero}`.toLowerCase().includes(buscar.toLowerCase())))
  return (
    <>
      <Titulo bajada="Nacen Pendientes, se confirman con la seña y se cierran como Jugada o Ausente." acciones={<Boton variante="verde" onClick={() => navegar('/grilla/nuevo?tipo=alquiler')}><Plus aria-hidden className="size-4" />Nuevo alquiler</Boton>}>Alquileres</Titulo>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Campo etiqueta="Desde">{(p) => <input {...p} type="date" className="campo" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />}</Campo>
        <Campo etiqueta="Hasta">{(p) => <input {...p} type="date" className="campo" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} />}</Campo>
        <Campo etiqueta="Estado">{(p) => <select {...p} className="campo" value={estado} onChange={(e) => setEstado(e.target.value)}><option value="">Todos</option>{ESTADOS.map((x) => <option key={x}>{x}</option>)}</select>}</Campo>
        <Campo etiqueta="Jugador o número">{(p) => <input {...p} type="search" className="campo" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}</Campo>
      </div>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos && <p className="mb-2 text-gris" role="status">{lista.length === 1 ? '1 alquiler' : `${lista.length} alquileres`}</p>}
      {d.datos && lista.length === 0 && <Vacio titulo="Ningún alquiler coincide">Cambiá las fechas o quitá los filtros.</Vacio>}
      <ul className="space-y-2">
        {lista.map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => setElegido(b.id)} className="hoja grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left hover:border-cancha md:grid-cols-[4rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_7rem]">
              <span className="hidden text-sm text-gris md:block">N.º {b.numero}</span>
              <span className="font-bold first-letter:uppercase">{fechaCorta(fechaDe(b.inicio))} {textoTramo(b)}</span>
              <span className="md:order-none max-md:col-start-1">{cat.canchas.find((c) => c.id === b.cancha_id)?.nombre} · {b.jugador}</span>
              <span className="max-md:col-start-1 text-sm">{plata(b.precio!)} · {b.jugadores} × {plata(b.precio_jugador!)}</span>
              <span className="max-md:col-start-2 max-md:row-start-1 text-right"><Etiqueta>{b.estado}</Etiqueta></span>
            </button>
          </li>
        ))}
      </ul>
      <DetalleBloque bloque={d.datos?.find((b) => b.id === elegido) ?? null} onCerrar={() => setElegido(null)} onActualizar={d.recargar} />
    </>
  )
}
