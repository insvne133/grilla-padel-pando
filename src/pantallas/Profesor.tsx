import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { crearICS } from '../dominio/compartir.ts'
import { numero } from '../dominio/precios.ts'
import { ahoraEnClub, fechaCorta, fechaDe, fechaLarga, horasDe, lunesDe, semanaDe, sumarDias, textoTramo } from '../dominio/tiempo.ts'
import { traerAgenda } from '../lib/consultas.ts'
import { useCatalogo, useDatos, useSesion } from '../lib/datos.tsx'
import { Asistencia } from '../ui/Asistencia.tsx'
import { AvisosClub } from '../ui/AvisosClub.tsx'
import { Boton, descargar, Estado, Etiqueta, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'
import { claseIman } from '../ui/Pizarron.tsx'

export function MiSemana() {
  const cat = useCatalogo()
  const { perfil } = useSesion()
  const hoy = fechaDe(ahoraEnClub())
  const [lunes, setLunes] = useState(lunesDe(hoy))
  const [abierta, setAbierta] = useState<string | null>(null)
  const d = useDatos(() => traerAgenda(lunes, sumarDias(lunes, 6)), [lunes])
  const bloques = d.datos?.filter((b) => b.ocupa) ?? []
  const cancha = (id: string) => cat.canchas.find((c) => c.id === id)?.nombre ?? id
  const b = d.datos?.find((x) => x.id === abierta)
  const flecha = 'grid size-12 shrink-0 place-items-center rounded-md border border-cancha bg-white text-cancha'
  return (
    <>
      <Titulo bajada={d.datos ? `${numero(bloques.reduce((s, x) => s + horasDe(x), 0))} h en ${bloques.length === 1 ? '1 bloque' : `${bloques.length} bloques`}` : undefined}>Semana de {perfil!.nombre}</Titulo>
      <AvisosClub />
      <div className="mb-3 flex items-center gap-2">
        <button type="button" aria-label="Semana anterior" className={flecha} onClick={() => setLunes(sumarDias(lunes, -7))}><ChevronLeft aria-hidden /></button>
        <p className="flex-1 text-center font-titulo font-bold text-cancha">{fechaCorta(lunes)} al {fechaCorta(sumarDias(lunes, 6))}</p>
        <button type="button" aria-label="Semana siguiente" className={flecha} onClick={() => setLunes(sumarDias(lunes, 7))}><ChevronRight aria-hidden /></button>
      </div>
      <Boton variante="secundario" className="mb-5 min-h-12 w-full" disabled={!bloques.length} onClick={() => descargar(`mi-semana-${lunes}.ics`, crearICS(bloques.map((x) => ({ ...x, cancha: cancha(x.cancha_id) }))), 'text/calendar')}><CalendarPlus aria-hidden className="size-5" />Descargar la semana en mi calendario (.ics)</Boton>
      <Estado {...d} reintentar={d.recargar} />
      {d.datos && bloques.length === 0 && <Vacio titulo="No tenés bloques esta semana">Cuando recepción te asigne una clase, aparece acá.</Vacio>}
      {semanaDe(lunes).map((f) => {
        const del = bloques.filter((x) => fechaDe(x.inicio) === f)
        return del.length > 0 && (
          <section key={f} className="mb-5"><h2 className="mb-2 font-bold first-letter:uppercase">{fechaLarga(f)}{f === hoy ? ' · hoy' : ''}</h2>
            <ul className="space-y-2">{del.map((x) => <li key={x.id}><button type="button" onClick={() => setAbierta(x.id)} className="hoja flex w-full overflow-hidden text-left hover:border-cancha">
              <span className={`${claseIman(x)} m-2 w-2 shrink-0`} aria-hidden />
              <span className="flex-1 py-3"><span className="block font-titulo text-lg font-bold text-cancha">{textoTramo(x).replace('de ', '')}</span><span className="block font-bold">{x.nombre}</span><span className="block text-gris">{cancha(x.cancha_id)}</span></span>
              <span className="p-3"><Etiqueta>{x.estado}</Etiqueta></span></button></li>)}</ul></section>
        )
      })}
      <Ventana titulo={b?.nombre ?? ''} abierta={!!b} onCerrar={() => setAbierta(null)}>
        {b && (b.grupo_id ? <><p className="mb-1 text-gris">{cancha(b.cancha_id)}</p><Asistencia b={b} onActualizar={d.recargar} /></> : <p>{b.nombre} el {fechaLarga(fechaDe(b.inicio))} {textoTramo(b)} en {cancha(b.cancha_id)}.{b.jugador ? ` Con ${b.jugador}.` : ''}</p>)}
      </Ventana>
    </>
  )
}
