import { ArrowRight, Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { aMinutos, fechaCorta, fechaDe, horaCorta, textoTramo, tramoEnMinutos } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { useCatalogo, useComando, useDatos, useSesion } from '../lib/datos.tsx'
import type { Bloque, Problema } from '../lib/tipos.ts'
import { Aviso, Boton, Campo, Estado, Ventana } from './piezas.tsx'

export type Destino = { fecha: string; hora: string; cancha_id: string }
type Previa = { problemas: Problema[]; profesores: { id: string; nombre: string; libre: boolean; motivo: string | null }[] }
type Simulacion = { agenda_revision: number; conflictos: { mensaje: string }[]; desplazados: unknown[] }
const MOTIVOS = ['Lo pidió el jugador', 'Cambio del profesor', 'Clima o estado de la cancha']

/** Confirma lo que se arrastró en la grilla. Usa los mismos comandos que «Proponer cambio», así que queda con motivo, aviso e historial. */
export function MoverBloque({ bloque, destino, onCerrar }: { bloque: Bloque | null; destino: Destino | null; onCerrar: () => void }) {
  return (
    <Ventana titulo={bloque ? `Mover bloque N.º ${bloque.numero}` : ''} abierta={!!bloque && !!destino} onCerrar={onCerrar}>
      {bloque && destino && <Confirmar key={`${bloque.id}${destino.fecha}${destino.hora}${destino.cancha_id}`} b={bloque} destino={destino} onCerrar={onCerrar} />}
    </Ventana>
  )
}

function Confirmar({ b, destino, onCerrar }: { b: Bloque; destino: Destino; onCerrar: () => void }) {
  const cat = useCatalogo()
  const decide = useSesion().perfil!.rol === 'direccion'
  const { aviso, setAviso, enviando, enviar } = useComando()
  const [motivo, setMotivo] = useState('')
  const [personal, setPersonal] = useState(b.personal_id ?? '')
  const [plan, setPlan] = useState<string | null>(null)
  const { desde, hasta } = tramoEnMinutos(b)
  const datos = { ...destino, personal_id: personal }
  const previa = useDatos(() => rpc<Previa>('padel_previsualizar', { p_datos: {
    ...datos, id: b.id, tipo: b.tipo === 'escuela' ? 'clase' : b.tipo, duracion: hasta - desde, nivel_id: b.nivel_id, grupo_id: b.grupo_id,
    torneo_id: b.torneo_id, tarea_id: b.tarea_id, jugador_id: b.jugador_id, jugadores: b.jugadores } }), [personal])
  useEffect(() => { setAviso(null) }, [motivo, personal, setAviso])
  const problemas = previa.datos?.problemas ?? []
  const libre = !!previa.datos && !previa.cargando && problemas.length === 0
  const cancha = (id: string) => cat.canchas.find((c) => c.id === id)?.nombre ?? id
  const m = aMinutos(destino.hora)

  const mover = async (aplicar: boolean) => {
    let id = plan
    if (!id) {
      const r = await enviar('crear_plan', null, { nombre: `Mover ${b.nombre} al ${fechaCorta(destino.fecha)}, ${destino.hora}`, origen: 'reprogramacion', motivo, cambios: [{ operacion: 'mover', bloque_id: b.id, datos }] })
      if (!r?.ok) return
      id = r.id!
      setPlan(id)
    }
    if (!aplicar) { onCerrar(); return }
    try {
      const s = await rpc<Simulacion>('padel_simular_plan', { p_plan: id })
      if (s.conflictos.length || s.desplazados.length) { setAviso({ tono: 'conflicto', texto: s.conflictos[0]?.mensaje ?? 'Ahora el cambio desplazaría a otra actividad. Quedó como propuesta para que lo revises.' }); return }
      const r = await enviar('aplicar_plan', s.agenda_revision, { plan_id: id, motivo })
      if (r?.ok) onCerrar()
    } catch (e) { setAviso({ tono: 'red', texto: (e as Error).message }) }
  }

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void mover(decide) }}>
      <p className="font-titulo text-lg font-extrabold text-cancha">{b.nombre}{b.jugador ? ` de ${b.jugador}` : ''}</p>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="hoja p-3"><p className="text-sm text-gris">Estaba</p><p className="font-bold">{fechaCorta(fechaDe(b.inicio))}</p><p>{textoTramo(b)}</p><p>{cancha(b.cancha_id)}</p></div>
        <ArrowRight aria-hidden className="text-cancha" />
        <div className={`hoja border-2 p-3 ${libre ? 'border-cesped' : problemas.length ? 'border-pelota' : ''}`}><p className="text-sm text-gris">Pasa a</p><p className="font-bold">{fechaCorta(destino.fecha)}</p><p>de {horaCorta(m)} a {horaCorta(m + hasta - desde)}</p><p>{cancha(destino.cancha_id)}</p></div>
      </div>
      {b.tipo !== 'alquiler' && previa.datos && (
        <Campo etiqueta={b.tipo === 'mantenimiento' ? 'Personal' : 'Profesor'}>{(p) => (
          <select {...p} className="campo" value={personal} disabled={!!plan} onChange={(e) => setPersonal(e.target.value)}>
            {!b.personal_id && <option value="">Sin asignar</option>}
            {previa.datos!.profesores.map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.libre ? '' : ' · no disponible'}</option>)}
          </select>
        )}</Campo>
      )}
      <Estado {...previa} reintentar={previa.recargar} />
      <div aria-live="polite">
        {libre && !aviso && <p className="flex items-center gap-2 rounded-md border-l-[6px] border-cesped bg-[#e9f6ef] px-4 py-3 font-bold"><Check aria-hidden className="size-5" />El lugar está libre.</p>}
        {problemas.length > 0 && <div className="rounded-md border-l-[6px] border-pelota bg-[#fdf8d8] px-4 py-3"><p className="font-bold">Ahí no puede ir</p><ul className="mt-1 list-disc space-y-1.5 pl-5">{problemas.map((x, i) => <li key={i}>{x.mensaje}</li>)}</ul></div>}
      </div>
      {!problemas.length && <div>
        <Campo etiqueta="Motivo" ayuda="Queda en el historial con tu nombre.">{(p) => <input {...p} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
        <div className="mt-2 flex flex-wrap gap-2">{MOTIVOS.map((t) => <button key={t} type="button" aria-pressed={motivo === t} onClick={() => setMotivo(t)} className={`min-h-9 rounded-full border px-3 text-sm font-bold ${motivo === t ? 'border-cancha bg-cancha text-white' : 'border-linea text-cancha hover:border-cancha'}`}>{t}</button>)}</div>
      </div>}
      <Aviso aviso={aviso} />
      {plan && aviso && <Link className="block font-bold text-cancha underline underline-offset-4" to={`/propuestas?ver=${plan}`}>Abrir la propuesta</Link>}
      {!decide && !problemas.length && <p className="text-gris">Queda como propuesta. La agenda cambia cuando dirección la aplica.</p>}
      <div className="flex flex-wrap gap-2">
        {!problemas.length && <Boton type="submit" variante="verde" disabled={!libre || motivo.trim().length < 5} cargando={enviando}>{decide ? 'Mover y avisar' : 'Crear propuesta'}</Boton>}
        <Boton variante={problemas.length ? 'secundario' : 'texto'} onClick={onCerrar}>{problemas.length ? 'Volver a la grilla' : 'Dejarlo donde estaba'}</Boton>
      </div>
    </form>
  )
}
