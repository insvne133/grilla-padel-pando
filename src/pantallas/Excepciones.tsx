import { useState } from 'react'
import { momentoCorto } from '../dominio/tiempo.ts'
import { leer, rpc, supabase } from '../lib/api.ts'
import { useComando, useDatos, useSesion } from '../lib/datos.tsx'
import { Historial } from '../ui/Historial.tsx'
import { Aviso, Boton, Campo, Compartir, Estado, Etiqueta, Pestanas, Titulo, Vacio } from '../ui/piezas.tsx'

type Excepcion = { id: string; causa: string; descripcion: string; bloque_id: string | null; estado: string; creado_en: string; resuelto_en: string | null; motivo: string | null; cambios: Record<string, unknown> | null; revision: number; padel_bloques: { numero: number; estado: string; padel_jugadores: { nombre: string } | null; padel_personal: { nombre: string } | null } | null; padel_canchas: { nombre: string } | null; padel_grupos: { nombre: string; padel_inscripciones: { estado: string; padel_jugadores: { nombre: string } | null }[] } | null }
type Alternativa = { tipo: string; texto: string; [k: string]: unknown }
type AvisoCliente = { id: string; texto: string; creado_en: string; avisado_en: string | null; padel_jugadores: { nombre: string } | null; padel_personal: { nombre: string } | null }
const CAUSA: Record<string, string> = { bloqueo: 'Bloqueo', ausencia: 'Ausencia', mantenimiento: 'Mantenimiento', demanda: 'Cambio de demanda' }

export function Excepciones() {
  const [vista, setVista] = useState<'Abierta' | 'cerradas' | 'avisos'>('Abierta')
  const d = useDatos(() => leer<Excepcion[]>(supabase.from('padel_excepciones').select('*, padel_bloques(numero, estado, padel_jugadores!padel_bloques_jugador_id_fkey(nombre), padel_personal(nombre)), padel_canchas(nombre), padel_grupos(nombre, padel_inscripciones(estado, padel_jugadores(nombre)))').order('creado_en', { ascending: false })), [])
  const a = useDatos(() => leer<AvisoCliente[]>(supabase.from('padel_avisos').select('*, padel_jugadores(nombre), padel_personal(nombre)').order('creado_en', { ascending: false }).limit(100)), [])
  const lista = (d.datos ?? []).filter((e) => (vista === 'Abierta' ? e.estado === 'Abierta' : e.estado !== 'Abierta'))
  const abiertas = d.datos ? ` (${d.datos.filter((e) => e.estado === 'Abierta').length})` : ''
  const sinAvisar = a.datos ? ` (${a.datos.filter((x) => !x.avisado_en).length})` : ''
  return (
    <>
      <Titulo bajada="Lo que quedó en conflicto, con su causa y los horarios que cumplen todas las reglas.">Excepciones</Titulo>
      <div className="mb-4"><Pestanas etiqueta="Bandeja" valor={vista} onCambio={setVista} opciones={[{ id: 'Abierta', nombre: `Abiertas${abiertas}` }, { id: 'avisos', nombre: `Avisos${sinAvisar}` }, { id: 'cerradas', nombre: 'Resueltas' }]} /></div>
      {vista === 'avisos' ? <>
        <Estado {...a} reintentar={a.recargar} />
        {a.datos?.length === 0 && <Vacio titulo="No hay avisos">Aparecen cuando un bloque se desplaza, se mueve o se cancela.</Vacio>}
        <ul className="grid gap-3 xl:grid-cols-2">{a.datos?.map((x) => <FilaAviso key={x.id} x={x} />)}</ul>
      </> : <>
        <Estado {...d} reintentar={d.recargar} />
        {d.datos && lista.length === 0 && <Vacio titulo={vista === 'Abierta' ? 'No hay nada para resolver' : 'Todavía no se resolvió ninguna'}>{vista === 'Abierta' ? 'Cuando un torneo, una ausencia o un mantenimiento choque con la agenda, aparece acá.' : 'Cada decisión queda con quién, cuándo y por qué.'}</Vacio>}
        <ul className="space-y-3">{lista.map((e) => <Fila key={e.id} e={e} onActualizar={d.recargar} />)}</ul>
      </>}
    </>
  )
}

function FilaAviso({ x }: { x: AvisoCliente }) {
  const { aviso, enviando, enviar } = useComando()
  return (
    <li className="hoja space-y-3 p-4">
      <div className="flex justify-between gap-3"><p className="font-bold">{x.padel_jugadores?.nombre ?? x.padel_personal?.nombre}</p><span className="text-sm text-gris">{x.avisado_en ? `Avisado el ${momentoCorto(x.avisado_en)}` : momentoCorto(x.creado_en)}</span></div>
      <p>{x.texto}</p>
      {!x.avisado_en && <><Compartir texto={x.texto} etiqueta="Enviar por WhatsApp" /><Boton variante="texto" className="px-0" cargando={enviando} onClick={() => enviar('marcar_avisado', null, { aviso_id: x.id })}>Marcar como avisado</Boton></>}
      <Aviso aviso={aviso?.tono === 'bien' ? null : aviso} />
    </li>
  )
}

function Fila({ e, onActualizar }: { e: Excepcion; onActualizar: () => void }) {
  const { perfil } = useSesion()
  const [abierta, setAbierta] = useState(false)
  const [elegida, setElegida] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  const { aviso, setAviso, enviando, enviar } = useComando()
  const alt = useDatos(() => (abierta && e.estado === 'Abierta' ? rpc<Alternativa[]>('padel_alternativas', { p_excepcion: e.id }) : Promise.resolve(null)), [abierta, e.revision])
  const afectados = e.padel_bloques ? [`Bloque N.º ${e.padel_bloques.numero} (${e.padel_bloques.estado})`, e.padel_bloques.padel_jugadores?.nombre, e.padel_bloques.padel_personal?.nombre]
    : e.padel_grupos ? [e.padel_grupos.nombre, ...e.padel_grupos.padel_inscripciones.filter((i) => i.estado === 'En espera').map((i) => `${i.padel_jugadores?.nombre} (en espera)`)] : [e.padel_canchas?.nombre]
  return (
    <li className="hoja p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-titulo text-sm font-bold text-cancha">{CAUSA[e.causa]}</span><Etiqueta>{e.estado}</Etiqueta></div>
      <p className="mt-1 text-lg font-bold">{e.descripcion}</p>
      <p className="text-gris">Afecta a: {afectados.filter(Boolean).join(', ')}. Desde el {momentoCorto(e.creado_en)}.</p>
      {e.estado !== 'Abierta' && <p className="mt-1"><b>{e.estado}</b> el {momentoCorto(e.resuelto_en!)}: {e.motivo}</p>}
      <Boton variante="texto" className="px-0" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? 'Cerrar' : e.estado === 'Abierta' ? 'Ver alternativas' : 'Ver historial'}</Boton>
      {abierta && e.estado === 'Abierta' && (
        <div className="mt-3 space-y-4">
          <Estado {...alt} datos={alt.datos} reintentar={alt.recargar} />
          {alt.datos?.length === 0 && <p>No encontramos un lugar que cumpla todas las reglas en los próximos días. Podés proponer otra fecha desde la grilla o cancelar el bloque.</p>}
          {!!alt.datos?.length && <fieldset><legend className="mb-1 text-sm font-bold text-cancha">Alternativas viables</legend>
            <ul className="grid gap-2 lg:grid-cols-2">{alt.datos.map((x, i) => <li key={i}><label className={`flex min-h-12 items-center gap-3 rounded-md border-2 px-3 py-2 ${elegida === i ? 'border-cancha bg-nave' : 'border-linea'} ${perfil!.rol === 'direccion' ? 'cursor-pointer' : ''}`}>
              {perfil!.rol === 'direccion' && <input type="radio" name={e.id} className="size-4 accent-cancha" checked={elegida === i} onChange={() => setElegida(i)} />}{x.texto}</label></li>)}</ul></fieldset>}
          <Aviso aviso={aviso} onActualizar={() => { setAviso(null); setElegida(null); onActualizar(); void alt.recargar() }} />
          {perfil!.rol === 'direccion' ? <>
            <Campo etiqueta="Motivo de la decisión">{(p) => <input {...p} className="campo" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} />}</Campo>
            <div className="flex flex-wrap gap-2"><Boton variante="verde" cargando={enviando} disabled={elegida === null || !alt.datos} onClick={() => enviar('resolver_excepcion', e.revision, { excepcion_id: e.id, alternativa: alt.datos![elegida!], motivo })}>Aplicar alternativa</Boton>
              <Boton variante="secundario" cargando={enviando} onClick={() => enviar('descartar_excepcion', e.revision, { excepcion_id: e.id, motivo })}>Descartar</Boton></div>
          </> : <p className="text-gris">La resuelve dirección.</p>}
        </div>
      )}
      {abierta && <div className="mt-4"><Historial entidad="excepcion" id={e.id} /></div>}
    </li>
  )
}
