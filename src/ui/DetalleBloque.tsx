import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { textoInvitacion } from '../dominio/compartir.ts'
import { plata } from '../dominio/precios.ts'
import { ahoraEnClub, diaSemana, fechaDe, fechaLarga, horaDe, textoTramo } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { useCatalogo, useComando, useDatos, useSesion } from '../lib/datos.tsx'
import { NOMBRE_TIPO, PRIORIDAD, type Bloque } from '../lib/tipos.ts'
import { Historial } from './Historial.tsx'
import { Aviso, Boton, Campo, Compartir, Dato, Etiqueta, Ventana } from './piezas.tsx'
import { claseIman } from './Pizarron.tsx'

type Paso = 'cancelar' | 'mover' | 'personal' | null

/** Ficha de un bloque con las acciones que admite su estado. La base vuelve a validar cada una. */
export function DetalleBloque({ bloque, onCerrar, onActualizar }: { bloque: Bloque | null; onCerrar: () => void; onActualizar: () => void }) {
  return <Ventana titulo={bloque ? `Bloque N.º ${bloque.numero}` : ''} abierta={!!bloque} onCerrar={onCerrar}>{bloque && <Ficha key={bloque.id} b={bloque} onActualizar={onActualizar} />}</Ventana>
}

function Ficha({ b, onActualizar }: { b: Bloque; onActualizar: () => void }) {
  const cat = useCatalogo()
  const { perfil } = useSesion()
  const { aviso, setAviso, enviando, enviar } = useComando()
  const navegar = useNavigate()
  const [paso, setPaso] = useState<Paso>(null)
  const [motivo, setMotivo] = useState('')
  const [destino, setDestino] = useState({ fecha: fechaDe(b.inicio), hora: horaDe(b.inicio), cancha_id: b.cancha_id, personal_id: b.personal_id ?? '' })
  useEffect(() => { setMotivo('') }, [paso])
  const cancha = cat.canchas.find((c) => c.id === b.cancha_id)!
  const ahora = ahoraEnClub()
  const empezo = b.inicio <= ahora
  const termino = b.fin <= ahora
  const intocable = b.tipo === 'escuela' && diaSemana(fechaDe(b.inicio)) === 6 && horaDe(b.inicio) < '12:00' && horaDe(b.fin) > '09:00'
  const decide = b.estado !== 'Desplazada' || perfil!.rol === 'direccion' // lo desplazado lo resuelve dirección
  const vivo = ['Pendiente', 'Confirmada', 'Desplazada'].includes(b.estado)
  const accion = async (tipo: string, datos: Record<string, unknown> = {}) => { const r = await enviar(tipo, b.revision, { bloque_id: b.id, ...datos }); if (r?.ok) setPaso(null) }
  const datosPersonal = { tipo: b.tipo === 'escuela' ? 'clase' : b.tipo, cancha_id: b.cancha_id, fecha: fechaDe(b.inicio), hora: horaDe(b.inicio), duracion: Math.round((Date.parse(b.fin + 'Z') - Date.parse(b.inicio + 'Z')) / 60000), nivel_id: b.nivel_id, grupo_id: b.grupo_id, torneo_id: b.torneo_id, tarea_id: b.tarea_id, jugador_id: b.jugador_id, jugadores: b.jugadores, id: b.id }
  const libres = useDatos(async () => (paso === 'personal' || paso === 'mover') && b.tipo !== 'alquiler' ? (await rpc<{ profesores: { id: string; nombre: string; libre: boolean; motivo: string | null }[] }>('padel_previsualizar', { p_datos: { ...datosPersonal, ...(paso === 'mover' ? destino : {}) } })).profesores : [], [paso, destino.fecha, destino.hora, destino.cancha_id])

  const proponer = async () => {
    const r = await enviar('crear_plan', null, { nombre: `Mover ${b.nombre} del ${fechaLarga(fechaDe(b.inicio))}`, origen: 'reprogramacion', motivo, cambios: [{ operacion: 'mover', bloque_id: b.id, datos: destino }] })
    if (r?.ok) navegar(`/propuestas?ver=${r.id}`)
  }
  return (
    <div className="space-y-6">
      <div className={`${claseIman(b)} p-4`}>
        <p className="font-titulo text-lg font-extrabold">{b.nombre}</p>
        <p className="first-letter:uppercase">{fechaLarga(fechaDe(b.inicio))} {textoTramo(b)}</p>
        <p>{cancha.nombre}</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Dato etiqueta="Estado"><Etiqueta>{b.estado}</Etiqueta></Dato>
        <Dato etiqueta="Actividad">{NOMBRE_TIPO[b.tipo]} (prioridad {PRIORIDAD[b.tipo]})</Dato>
        {b.tipo !== 'alquiler' && <Dato etiqueta={b.tipo === 'mantenimiento' ? 'Personal' : 'Profesor'}>{b.personal ?? 'Sin asignar'}</Dato>}
        {b.jugador && <Dato etiqueta="A nombre de">{b.jugador}</Dato>}
        {b.jugadores && <Dato etiqueta={b.tipo === 'particular' ? 'Alumnos' : 'Jugadores'}>{b.jugadores}</Dato>}
        {b.precio !== null && <Dato etiqueta="Precio">{plata(b.precio)}{b.franja && b.tipo === 'alquiler' ? ` · franja ${b.franja}` : ''}</Dato>}
        {b.precio_jugador !== null && <Dato etiqueta="Por jugador">{plata(b.precio_jugador)}{b.precio_jugador * b.jugadores! > b.precio! ? ` (${plata(b.precio_jugador * b.jugadores! - b.precio!)} a favor del club)` : ''}</Dato>}
        {b.sena !== null && <Dato etiqueta="Seña">{plata(b.sena)}</Dato>}
        {b.nota && <Dato etiqueta="Nota">{b.nota}</Dato>}
      </dl>
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />

      {vivo && !paso && (
        <div className="flex flex-wrap gap-2">
          {b.tipo === 'alquiler' && b.estado === 'Pendiente' && <Boton variante="verde" cargando={enviando} onClick={() => accion('registrar_sena')}>Registrar seña de {plata(b.sena!)}</Boton>}
          {b.tipo === 'alquiler' && b.estado === 'Confirmada' && empezo && <><Boton variante="verde" disabled={!termino} cargando={enviando} onClick={() => accion('marcar_jugada')}>Marcar Jugada</Boton><Boton variante="secundario" cargando={enviando} onClick={() => accion('marcar_ausente')}>Marcar Ausente</Boton></>}
          {b.tipo !== 'alquiler' && b.estado === 'Confirmada' && termino && <Boton variante="verde" cargando={enviando} onClick={() => accion('cerrar_bloque')}>{b.tipo === 'mantenimiento' ? 'Marcar Realizada' : b.tipo === 'torneo' ? 'Marcar Jugado' : 'Marcar Dictada'}</Boton>}
          {(b.tipo === 'clase' || b.tipo === 'escuela') && empezo && <Link to={`/clases?asistencia=${b.id}&fecha=${fechaDe(b.inicio)}`} className="inline-flex min-h-11 items-center rounded-md border border-cancha px-4 font-titulo text-sm font-semibold text-cancha">Tomar asistencia</Link>}
          {b.tipo !== 'alquiler' && b.estado === 'Confirmada' && !empezo && <Boton variante="secundario" onClick={() => setPaso('personal')}>{b.personal_id ? 'Cambiar' : 'Asignar'} {b.tipo === 'mantenimiento' ? 'personal' : 'profesor'}</Boton>}
          {!intocable && (!empezo || b.estado === 'Desplazada') && <Boton variante="secundario" onClick={() => setPaso('mover')}>Proponer cambio</Boton>}
          {!intocable && decide && (!empezo || b.tipo !== 'alquiler' || b.estado !== 'Confirmada') && <Boton variante="peligro" onClick={() => setPaso('cancelar')}>Cancelar bloque</Boton>}
        </div>
      )}
      {intocable && vivo && !paso && <p className="text-sm text-gris">La escuela de los sábados de 9 a 12 no se mueve ni se cancela. Sí podés cambiar el profesor.</p>}
      {b.estado === 'Desplazada' && !paso && <Link className="block font-bold text-cancha underline underline-offset-4" to="/excepciones">{decide ? 'Ver horarios para reubicarlo' : 'Ver alternativas. La decisión es de dirección'}</Link>}

      {paso === 'cancelar' && (
        <form className="space-y-4 rounded-md border border-linea p-4" onSubmit={(e) => { e.preventDefault(); void accion('cancelar', { motivo }) }}>
          <p>{b.tipo === 'alquiler' && b.estado === 'Confirmada' ? `Con más de ${cat.cancelacion_horas} horas de anticipación se devuelve la seña. Con menos, la seña se pierde.` : b.tipo === 'alquiler' && b.estado === 'Desplazada' ? 'Si había dejado la seña, se le devuelve completa.' : 'La franja queda libre.'}</p>
          <Campo etiqueta="Motivo">{(p) => <input {...p} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
          <div className="flex gap-2"><Boton type="submit" variante="peligro" cargando={enviando}>Cancelar el bloque</Boton><Boton variante="texto" onClick={() => setPaso(null)}>Volver</Boton></div>
        </form>
      )}
      {(paso === 'personal' || paso === 'mover') && (
        <form className="space-y-4 rounded-md border border-linea p-4" onSubmit={(e) => { e.preventDefault(); void (paso === 'mover' ? proponer() : accion('asignar_personal', { personal_id: destino.personal_id, motivo })) }}>
          {paso === 'mover' && <>
            <p>El cambio queda como propuesta. {perfil!.rol === 'direccion' ? 'La agenda cambia cuando la aplicás.' : 'La agenda cambia cuando dirección la aplica.'}</p>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Fecha">{(p) => <input {...p} type="date" className="campo" value={destino.fecha} onChange={(e) => setDestino({ ...destino, fecha: e.target.value })} />}</Campo>
              <Campo etiqueta="Hora">{(p) => <input {...p} type="time" step={1800} className="campo" value={destino.hora} onChange={(e) => setDestino({ ...destino, hora: e.target.value })} />}</Campo>
            </div>
            <Campo etiqueta="Cancha">{(p) => <select {...p} className="campo" value={destino.cancha_id} onChange={(e) => setDestino({ ...destino, cancha_id: e.target.value })}>{cat.canchas.filter((c) => c.deporte === cancha.deporte).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>
          </>}
          {b.tipo !== 'alquiler' && <Campo etiqueta={b.tipo === 'mantenimiento' ? 'Personal' : 'Profesor'} ayuda={libres.datos?.find((x) => x.id === destino.personal_id)?.motivo ?? undefined}>{(p) => (
            <select {...p} className="campo" value={destino.personal_id} onChange={(e) => setDestino({ ...destino, personal_id: e.target.value })}>
              {b.tipo === 'torneo' && <option value="">Sin asignar</option>}
              {libres.datos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}{x.libre ? '' : ' · no disponible'}</option>)}
            </select>
          )}</Campo>}
          <Campo etiqueta="Motivo">{(p) => <input {...p} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
          <div className="flex gap-2"><Boton type="submit" cargando={enviando}>{paso === 'mover' ? 'Crear propuesta' : 'Guardar'}</Boton><Boton variante="texto" onClick={() => setPaso(null)}>Volver</Boton></div>
        </form>
      )}
      {b.tipo === 'alquiler' && b.ocupa && !termino && <Compartir texto={textoInvitacion({ ...b, cancha: cancha.nombre })} />}
      <Historial entidad="bloque" id={b.id} />
    </div>
  )
}
