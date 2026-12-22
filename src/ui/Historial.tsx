import { momentoCorto } from '../dominio/tiempo.ts'
import { traerHistorial } from '../lib/consultas.ts'
import { useDatos } from '../lib/datos.tsx'
import { Estado } from './piezas.tsx'

export function Historial({ entidad, id }: { entidad: string; id: string }) {
  const h = useDatos(() => traerHistorial(entidad, id), [entidad, id])
  return (
    <section>
      <h3 className="mb-2 font-bold">Historial</h3>
      <Estado {...h} reintentar={h.recargar} />
      {h.datos?.length === 0 && <p className="text-sm text-gris">Vino con los datos de ejemplo. Los cambios que hagas aparecen acá.</p>}
      <ol className="space-y-3 text-sm">
        {h.datos?.map((e) => (
          <li key={e.id} className="border-l-2 border-linea pl-3">
            <p className="font-bold first-letter:uppercase">{e.tipo}</p>
            <p>{e.efecto}</p>
            {e.motivo && <p>Motivo: {e.motivo}</p>}
            <p className="text-gris">{momentoCorto(e.instante)} · {e.actor}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
