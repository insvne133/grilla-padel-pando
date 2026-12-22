import { useEffect, useState } from 'react'
import { ahoraEnClub, fechaDe, fechaLarga, horaDe, textoTramo } from '../dominio/tiempo.ts'
import { leer, supabase } from '../lib/api.ts'
import { useComando, useDatos } from '../lib/datos.tsx'
import type { Bloque } from '../lib/tipos.ts'
import { Aviso, Boton, Estado } from './piezas.tsx'

type Fila = { jugador_id: string; padel_jugadores: { nombre: string } | null }

export function Asistencia({ b, onActualizar }: { b: Bloque; onActualizar: () => void }) {
  const d = useDatos(async () => {
    const [alumnos, marcas] = await Promise.all([
      leer<Fila[]>(supabase.from('padel_inscripciones').select('jugador_id, padel_jugadores(nombre)').eq('grupo_id', b.grupo_id!).eq('estado', 'Inscripto').order('orden')),
      leer<{ jugador_id: string; presente: boolean }[]>(supabase.from('padel_asistencias').select('jugador_id, presente').eq('bloque_id', b.id)),
    ])
    return { alumnos: alumnos.map((a) => ({ id: a.jugador_id, nombre: a.padel_jugadores?.nombre ?? 'Alumno' })), marcas }
  }, [b.id, b.revision])
  const [presentes, setPresentes] = useState<Record<string, boolean>>({})
  const { aviso, setAviso, enviando, enviar } = useComando()
  useEffect(() => { if (d.datos) setPresentes((a) => Object.fromEntries(d.datos!.alumnos.map((x) => [x.id, a[x.id] ?? d.datos!.marcas.find((m) => m.jugador_id === x.id)?.presente ?? false]))) }, [d.datos])
  const abierta = b.inicio <= ahoraEnClub() && ['Confirmada', 'Dictada'].includes(b.estado)
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void enviar('asistencia', b.revision, { bloque_id: b.id, presentes }) }}>
      <p className="font-bold first-letter:uppercase">{fechaLarga(fechaDe(b.inicio))} {textoTramo(b)}</p>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos?.alumnos.length === 0 && <p className="text-gris">El grupo todavía no tiene alumnos.</p>}
      <ul className="space-y-2">
        {d.datos?.alumnos.map((a) => (
          <li key={a.id}><label className={`flex min-h-12 items-center gap-3 rounded-md border-2 px-3 ${presentes[a.id] ? 'border-cesped-osc bg-[#e9f6ef]' : 'border-linea'} ${abierta ? 'cursor-pointer' : 'opacity-75'}`}>
            <input type="checkbox" className="size-5 accent-cesped-osc" disabled={!abierta} checked={presentes[a.id] ?? false} onChange={(e) => setPresentes({ ...presentes, [a.id]: e.target.checked })} />
            <span className="font-bold">{a.nombre}</span><span className="ml-auto text-sm text-gris">{presentes[a.id] ? 'Presente' : abierta ? 'Ausente' : ''}</span>
          </label></li>
        ))}
      </ul>
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      {abierta ? <Boton type="submit" variante="verde" className="min-h-12 w-full" cargando={enviando} disabled={!d.datos?.alumnos.length}>Guardar asistencia</Boton> : b.estado === 'Confirmada' && <p className="text-sm text-gris">Vas a poder marcarla desde las {horaDe(b.inicio)} de ese día.</p>}
    </form>
  )
}
