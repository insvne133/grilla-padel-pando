import { useState } from 'react'
import { Link } from 'react-router-dom'
import { plata } from '../dominio/precios.ts'
import { fechaCorta, fechaDe, fechaLarga } from '../dominio/tiempo.ts'
import { corteProgramado, programarCorte, rpc, type Corte } from '../lib/api.ts'
import { traerJugadores } from '../lib/consultas.ts'
import { useDatos } from '../lib/datos.tsx'
import { Boton, Estado, Titulo } from '../ui/piezas.tsx'

type Guia = { sembrada_el: string; viernes: string | null; control: { numero: number; nota: string; inicio: string; precio: number; jugadores: number; por_jugador: number; sena: number }[] | null }
const enlace = 'inline-flex min-h-11 items-center rounded-md bg-cancha px-4 font-titulo text-sm font-semibold text-white hover:bg-cancha-2'

/** Atajos para reproducir los casos del encargo. No agrega reglas: abre los formularios reales con los datos puestos. */
export function Recorrido() {
  const d = useDatos(async () => { const [guia, jugadores] = await Promise.all([rpc<Guia>('padel_guia_demo'), traerJugadores()]); return { ...guia, jugador: jugadores[0]?.id ?? '' } }, [])
  const [corte, setCorte] = useState<Corte>(corteProgramado())
  const cortar = (c: Corte) => { programarCorte(c); setCorte(c) }
  const g = d.datos
  return (
    <>
      <Titulo bajada="Los casos del encargo, con los formularios ya completos. Son las mismas pantallas que usa el club.">Recorrido de prueba</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {g && <ol className="space-y-4">
        <li className="hoja p-5"><h2 className="text-lg font-bold">Profesor superpuesto</h2>
          {g.viernes ? <><p className="my-2">El {fechaLarga(g.viernes)} Profesor B dicta Avanzado en Cancha 2 de 21 a 22:30. Pedí una particular con él a las 22 en Cancha 4: se rechaza por superposición.</p>
            <Link className={enlace} to={`/grilla/nuevo?tipo=particular&cancha=C4&fecha=${g.viernes}&hora=22:00&nivel=avanzado&personal=B&jugador=${g.jugador}`}>Abrir el caso</Link></> : <p>La clase del viernes ya no está. Restaurá los datos en Ajustes.</p>}</li>
        <li className="hoja p-5"><h2 className="text-lg font-bold">Mantenimiento vencido</h2>
          {g.viernes && <><p className="my-2">Ese mismo viernes, Cancha 1 está a 1 hora de su umbral y tiene un alquiler de 90 minutos antes. Pedí la particular a las 19: se rechaza y dice por qué.</p>
            <Link className={enlace} to={`/grilla/nuevo?tipo=particular&cancha=C1&fecha=${g.viernes}&hora=19:00&nivel=intermedio&personal=B&jugador=${g.jugador}`}>Abrir el caso</Link></>}</li>
        <li className="hoja p-5"><h2 className="text-lg font-bold">Tres alquileres de control</h2>
          <div className="mt-2 overflow-x-auto"><table className="tabla"><thead><tr><th scope="col">Alquiler</th><th scope="col" className="n">Precio</th><th scope="col" className="n">Jugadores</th><th scope="col" className="n">Por jugador</th><th scope="col" className="n">A favor del club</th><th scope="col" className="n">Seña</th></tr></thead>
            <tbody>{g.control?.map((c) => <tr key={c.numero}><td className="whitespace-nowrap">N.º {c.numero}, {fechaCorta(fechaDe(c.inicio))}</td><td className="n">{plata(c.precio)}</td><td className="n">{c.jugadores}</td><td className="n">{plata(c.por_jugador)}</td><td className="n">{plata(c.por_jugador * c.jugadores - c.precio)}</td><td className="n">{plata(c.sena)}</td></tr>)}</tbody></table></div></li>
        <li className="hoja p-5"><h2 className="text-lg font-bold">Torneo que desplaza</h2><p className="my-2">«Relámpago mixto» está pendiente. La comparación muestra los dos alquileres que perdería la agenda; aplicarlo es de dirección.</p><Link className={enlace} to="/propuestas">Ver la propuesta</Link></li>
        <li className="hoja p-5"><h2 className="text-lg font-bold">Corte de conexión</h2>
          <p className="my-2">Elegí un corte y guardá cualquier formulario. Vas a ver el aviso con tus datos intactos. Al reintentar, la operación se aplica una sola vez, incluso si la base ya la había confirmado.</p>
          <div className="flex flex-wrap items-center gap-2"><Boton variante={corte === 'antes' ? 'principal' : 'secundario'} aria-pressed={corte === 'antes'} onClick={() => cortar(corte === 'antes' ? null : 'antes')}>Cortar antes de enviar</Boton><Boton variante={corte === 'despues' ? 'principal' : 'secundario'} aria-pressed={corte === 'despues'} onClick={() => cortar(corte === 'despues' ? null : 'despues')}>Cortar después de confirmar</Boton>
            {corte && <span role="status" className="font-bold">Listo: falla el próximo guardado.</span>}</div></li>
        <li className="text-sm text-gris">Datos cargados con fecha base {fechaCorta(g.sembrada_el)}. Dirección puede restaurarlos en Ajustes.</li>
      </ol>}
    </>
  )
}
