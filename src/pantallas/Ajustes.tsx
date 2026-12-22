import { useState } from 'react'
import { plata } from '../dominio/precios.ts'
import { leer, rpc, supabase } from '../lib/api.ts'
import { avisarCambio, notificar, useComando, useDatos } from '../lib/datos.tsx'
import { Aviso, Boton, Campo, Estado, Titulo } from '../ui/piezas.tsx'

const ORDEN = ['apertura', 'cierre', 'pico_desde', 'sena_pct', 'redondeo', 'cancelacion_horas', 'precio_particular', 'adicional_torneo_pct', 'horas_seguidas_max', 'ausente_suma_uso']
const UNIDAD: Record<string, string> = { '%': 'Porcentaje', '$': 'Pesos', hora: 'Hora del día', horas: 'Horas' }
type Fila = { clave: string; nombre: string; unidad: string; valor: number; revision: number; comando: string; datos: (v: number) => Record<string, unknown> }

function Editable({ f }: { f: Fila }) {
  const [v, setV] = useState(String(f.valor))
  const { aviso, enviando, enviar } = useComando()
  return (
    <li className="border-b border-linea py-3">
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(f.comando, f.revision, f.datos(Number(v))) }}>
        <div className="flex-1"><Campo etiqueta={f.nombre} ayuda={f.unidad}>{(p) => <input {...p} type="number" step="any" className="campo max-w-40" value={v} onChange={(e) => setV(e.target.value)} />}</Campo></div>
        <Boton type="submit" variante="secundario" cargando={enviando} disabled={v === '' || Number(v) === f.valor}>Guardar</Boton>
      </form>
      {aviso && aviso.tono !== 'bien' && <div className="mt-2"><Aviso aviso={aviso} /></div>}
    </li>
  )
}

export function Ajustes() {
  const d = useDatos(async () => {
    const [config, precios, niveles, prioridades] = await Promise.all([
      leer<{ clave: string; valor: number; unidad: string; descripcion: string; revision: number }[]>(supabase.from('padel_config').select('*')).then((c) => c.sort((a, b) => ORDEN.indexOf(a.clave) - ORDEN.indexOf(b.clave))),
      leer<{ deporte: string; duracion: number; franja: string; precio: number; revision: number }[]>(supabase.from('padel_precios').select('*').order('deporte').order('duracion').order('franja', { ascending: false })),
      leer<{ id: string; nombre: string; cuota: number; revision: number }[]>(supabase.from('padel_niveles').select('*').order('orden')),
      leer<{ tipo: string; prioridad: number; nombre: string }[]>(supabase.from('padel_prioridades').select('*').order('prioridad')),
    ])
    return { config, precios, niveles, prioridades }
  }, [])
  const [confirmar, setConfirmar] = useState(false)
  const [reinicio, setReinicio] = useState<'no' | 'en curso' | string>('no')
  const restaurar = async () => {
    setReinicio('en curso')
    try { await rpc('padel_restaurar_demo'); setReinicio('no'); setConfirmar(false); notificar('Datos de ejemplo restaurados con fecha de hoy.'); avisarCambio() } catch (e) { setReinicio((e as Error).message) }
  }
  const x = d.datos
  return (
    <>
      <Titulo bajada="Rigen para lo que se cargue desde ahora. Lo ya confirmado conserva los valores con los que se creó.">Ajustes</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      {x && <div className="grid gap-5 lg:grid-cols-2">
        <section className="hoja p-5"><h2 className="text-lg font-bold">Precios de alquiler</h2><ul>{x.precios.map((p) => <Editable key={`${p.deporte}${p.duracion}${p.franja}${p.revision}`} f={{ clave: '', nombre: `${p.deporte === 'padel' ? 'Pádel' : 'Pickleball'} ${p.duracion} min, ${p.franja}`, unidad: `Hoy ${plata(p.precio)}`, valor: p.precio, revision: p.revision, comando: 'guardar_precio', datos: (precio) => ({ deporte: p.deporte, duracion: p.duracion, franja: p.franja, precio }) }} />)}</ul></section>
        <section className="hoja p-5"><h2 className="text-lg font-bold">Cuotas mensuales</h2><ul>{x.niveles.map((n) => <Editable key={n.id + n.revision} f={{ clave: n.id, nombre: n.nombre, unidad: `Hoy ${plata(n.cuota)} por alumno`, valor: n.cuota, revision: n.revision, comando: 'guardar_nivel', datos: (cuota) => ({ nivel_id: n.id, cuota }) }} />)}</ul></section>
        <section className="hoja p-5"><h2 className="text-lg font-bold">Reglas y cálculos</h2><ul>{x.config.map((c) => <Editable key={c.clave + c.revision} f={{ clave: c.clave, nombre: c.descripcion, unidad: UNIDAD[c.unidad] ?? c.unidad, valor: c.valor, revision: c.revision, comando: 'guardar_config', datos: (valor) => ({ clave: c.clave, valor }) }} />)}</ul></section>
        <div className="space-y-5">
          <section className="hoja p-5"><h2 className="text-lg font-bold">Orden de prioridades</h2><ol className="mt-2 space-y-1.5">{x.prioridades.map((p) => <li key={p.tipo} className="flex items-center gap-3"><span className={`iman iman-${p.tipo} grid size-8 place-items-center font-titulo font-bold`}>{p.prioridad}</span>{p.nombre}</li>)}</ol><p className="mt-3 text-sm text-gris">El mantenimiento vencido no compite: bloquea la cancha. La escuela del sábado de 9 a 12 no se desplaza nunca.</p></section>
          <section className="hoja space-y-3 p-5"><h2 className="text-lg font-bold">Datos de ejemplo</h2><p>Vuelve a cargar la demo con fechas a partir de hoy. Borra todo lo que se haya cargado, devuelve los precios y reglas originales y conserva las cuentas.</p>
            {!confirmar ? <Boton variante="peligro" onClick={() => setConfirmar(true)}>Restaurar datos de ejemplo</Boton> : <div className="flex flex-wrap gap-2"><Boton variante="peligro" cargando={reinicio === 'en curso'} onClick={restaurar}>Sí, borrar y restaurar</Boton><Boton variante="texto" onClick={() => setConfirmar(false)}>Volver</Boton></div>}
            {!['no', 'en curso'].includes(reinicio) && <Aviso aviso={{ tono: 'red', texto: reinicio }} />}</section>
        </div>
      </div>}
    </>
  )
}
