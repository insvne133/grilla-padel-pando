import { momentoCorto } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { useDatos } from '../lib/datos.tsx'
import { Estado, Etiqueta, Titulo, Vacio } from '../ui/piezas.tsx'

type Comando = { id: string; tipo: string; actor: string; instante: string; estado: string; revision_esperada: number | null; agenda_revision: number | null; mensaje: string | null; codigo: string | null; eventos: { entidad: string; tipo: string; efecto: string; motivo: string | null }[] }

const NOMBRE: Record<string, string> = { config: 'ajuste', excepcion: 'excepción', inscripcion: 'inscripción', liquidacion: 'liquidación', plan: 'propuesta', ajuste: 'ajuste de liquidación' }

export function Bitacora() {
  const d = useDatos(() => rpc<Comando[]>('padel_bitacora', { p_limite: 200 }), [])
  return (
    <>
      <Titulo bajada="Cada operación pedida, aplicada o rechazada, con los cambios que produjo. Un rechazo no deja ningún cambio.">Bitácora</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos?.length === 0 && <Vacio titulo="Todavía no hay operaciones" />}
      <ol className="space-y-2">
        {d.datos?.map((c) => (
          <li key={c.id} className="hoja px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold first-letter:uppercase">{c.tipo.replaceAll('_', ' ').replace('sena', 'seña')}</p><Etiqueta>{c.estado}</Etiqueta></div>
            {c.mensaje && c.eventos.length === 0 && <p>{c.mensaje}</p>}
            {c.eventos.length > 0 && <ul className="mt-1 list-disc pl-5">{c.eventos.map((e, i) => <li key={i}><span className="font-bold">{NOMBRE[e.entidad] ?? e.entidad}</span>, {e.tipo}: {e.efecto}{e.motivo ? ` (${e.motivo})` : ''}</li>)}</ul>}
            <p className="mt-1 text-sm text-gris">{momentoCorto(c.instante)} · {c.actor}{c.agenda_revision ? ` · dejó la agenda en la revisión ${c.agenda_revision}` : ''} · comando {c.id.slice(-8)}</p>
          </li>
        ))}
      </ol>
    </>
  )
}
