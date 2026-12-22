import { momentoCorto } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { useDatos } from '../lib/datos.tsx'

/** Últimos avisos de quien ingresó. RLS devuelve solo los propios. */
export function AvisosClub() {
  const d = useDatos(() => leer<{ id: string; texto: string; creado_en: string }[]>(supabase.from('padel_avisos').select('id,texto,creado_en').order('creado_en', { ascending: false }).limit(5)), [])
  if (!d.datos?.length) return null
  return (
    <section className="mb-5 rounded-md border-l-[6px] border-pelota bg-[#fdf8d8] p-4">
      <h2 className="font-bold">Avisos del club</h2>
      <ul className="mt-1 space-y-2">{d.datos.map((a) => <li key={a.id}>{a.texto}<span className="block text-sm text-gris">{momentoCorto(a.creado_en)}</span></li>)}</ul>
    </section>
  )
}
