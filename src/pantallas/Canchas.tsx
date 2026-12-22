import { useState } from 'react'
import { numero } from '../dominio/precios.ts'
import { fechaCorta, fechaDe, momentoCorto } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { traerPersonal } from '../lib/consultas.ts'
import { useComando, useDatos, useSesion } from '../lib/datos.tsx'
import { Historial } from '../ui/Historial.tsx'
import { Aviso, Boton, Campo, Estado, Etiqueta, Titulo, Ventana } from '../ui/piezas.tsx'

export type FichaCancha = {
  id: string; nombre: string; deporte: string; sector_id: string; estado: string; umbral_horas: number; horas_uso: number; revision: number
  tareas: { id: string; nombre: string; frecuencia_horas: number | null; frecuencia_dias: number | null; reinicia_uso: boolean; ultima: string | null; por: string | null; vence: string | null; vencida: boolean; programada: string | null }[]
}

export function MedidorUso({ c }: { c: Pick<FichaCancha, 'horas_uso' | 'umbral_horas' | 'nombre'> }) {
  const pct = Math.min(100, (c.horas_uso / c.umbral_horas) * 100)
  const falta = c.umbral_horas - c.horas_uso
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2"><span className="font-titulo text-2xl font-extrabold text-cancha tabular-nums">{numero(c.horas_uso)} h</span><span className="text-sm text-gris">umbral {numero(c.umbral_horas)} h</span></div>
      <div role="meter" aria-label={`Uso de ${c.nombre}`} aria-valuenow={c.horas_uso} aria-valuemin={0} aria-valuemax={c.umbral_horas} className="mt-1 h-2.5 overflow-hidden rounded-sm bg-[#dbe2e9]"><div className={`h-full rounded-r-sm ${falta <= 0 ? 'bg-pelota' : 'bg-cancha'}`} style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-sm font-bold">{falta <= 0 ? 'Mantenimiento vencido: no acepta bloques nuevos' : `${falta === 1 ? 'Falta' : 'Faltan'} ${numero(falta)} h para el mantenimiento`}</p>
    </div>
  )
}

export function Canchas() {
  const { perfil } = useSesion()
  const d = useDatos(() => rpc<FichaCancha[]>('padel_canchas_estado'), [])
  const [abierta, setAbierta] = useState<{ id: string; tarea?: string } | null>(null)
  const c = d.datos?.find((x) => x.id === abierta?.id) ?? null
  return (
    <>
      <Titulo bajada="Horas de uso, umbrales y tareas. Al llegar al umbral la cancha deja de aceptar bloques hasta registrar el mantenimiento.">Canchas y mantenimiento</Titulo>
      <Estado {...d} reintentar={d.recargar} />
      <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {d.datos?.map((x) => (
          <li key={x.id} className="hoja flex flex-col p-5">
            <div className="mb-3 flex items-start justify-between gap-2"><div><h2 className="text-lg font-bold">{x.nombre}</h2><p className="text-gris">{x.deporte === 'padel' ? 'Pádel' : 'Pickleball'} · Sector {x.sector_id}</p></div><Etiqueta>{x.estado}</Etiqueta></div>
            <MedidorUso c={x} />
            <ul className="mt-4 flex-1 divide-y divide-linea border-t border-linea">
              {x.tareas.map((t) => (
                <li key={t.id} className="py-2.5"><p className="flex flex-wrap items-center gap-2 font-bold">{t.nombre}{t.vencida && <span className="rounded bg-pelota px-1.5 text-xs">Vencida</span>}</p>
                  <p className="text-sm text-gris">Cada {t.frecuencia_horas ? `${numero(t.frecuencia_horas)} h de uso` : `${t.frecuencia_dias} días`}. {t.ultima ? `Última: ${fechaCorta(fechaDe(t.ultima))}, ${t.por}.` : 'Sin registros.'}{t.vence ? ` Vence el ${fechaCorta(t.vence)}.` : ''}{t.programada ? ` Programada: ${momentoCorto(t.programada)}.` : ''}</p></li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2"><Boton onClick={() => setAbierta({ id: x.id, tarea: x.tareas[0].id })}>Registrar tarea</Boton><Boton variante="secundario" onClick={() => setAbierta({ id: x.id })}>{perfil!.rol === 'direccion' ? 'Editar ficha' : 'Historial'}</Boton></div>
          </li>
        ))}
      </ul>
      <Ventana titulo={c ? (abierta?.tarea ? `Registrar tarea · ${c.nombre}` : c.nombre) : ''} abierta={!!c} onCerrar={() => setAbierta(null)}>
        {c && (abierta!.tarea ? <Registrar c={c} onListo={() => setAbierta(null)} onActualizar={d.recargar} /> : <div className="space-y-6">{perfil!.rol === 'direccion' && <Editar key={c.revision} c={c} onActualizar={d.recargar} />}<Historial entidad="cancha" id={c.id} /></div>)}
      </Ventana>
    </>
  )
}

function Registrar({ c, onListo, onActualizar }: { c: FichaCancha; onListo: () => void; onActualizar: () => void }) {
  const personal = useDatos(async () => (await traerPersonal()).filter((p) => p.puesto === 'cancha' && !p.archivado), [])
  const [tarea, setTarea] = useState(c.tareas[0].id)
  const [quien, setQuien] = useState('')
  const { aviso, setAviso, enviando, enviar } = useComando()
  const t = c.tareas.find((x) => x.id === tarea)!
  const elegido = quien || (personal.datos?.length === 1 ? personal.datos[0].id : '')
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('registrar_mantenimiento', c.revision, { cancha_id: c.id, tarea_id: tarea, personal_id: elegido }))?.ok) onListo() }}>
      <Campo etiqueta="Tarea hecha" ayuda={t.reinicia_uso ? `Vuelve a cero las ${numero(c.horas_uso)} h acumuladas y habilita la cancha.` : 'No cambia las horas de uso.'}>{(p) => <select {...p} className="campo" value={tarea} onChange={(e) => setTarea(e.target.value)}>{c.tareas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
      <Campo etiqueta="Quién la hizo">{(p) => <select {...p} className="campo" value={elegido} onChange={(e) => setQuien(e.target.value)}><option value="">Elegí</option>{personal.datos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      <Boton type="submit" variante="verde" className="w-full" cargando={enviando}>Registrar mantenimiento</Boton>
    </form>
  )
}

function Editar({ c, onActualizar }: { c: FichaCancha; onActualizar: () => void }) {
  const [umbral, setUmbral] = useState(String(c.umbral_horas))
  const [estado, setEstado] = useState(c.estado)
  const { aviso, setAviso, enviando, enviar } = useComando()
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void enviar('guardar_cancha', c.revision, { cancha_id: c.id, umbral_horas: Number(umbral), estado }) }}>
      <Campo etiqueta="Umbral de mantenimiento, en horas de uso">{(p) => <input {...p} type="number" min={1} max={1000} step="0.5" className="campo" value={umbral} onChange={(e) => setUmbral(e.target.value)} />}</Campo>
      <Campo etiqueta="Estado" ayuda={estado === 'Cerrada' ? 'Los bloques ya agendados pasan a Excepciones.' : 'En mantenimiento lo pone el sistema al llegar al umbral.'}>{(p) => <select {...p} className="campo" value={estado} onChange={(e) => setEstado(e.target.value)}>{[...new Set([c.estado, 'Habilitada', 'Cerrada'])].map((x) => <option key={x}>{x}</option>)}</select>}</Campo>
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); onActualizar() }} />
      <Boton type="submit" cargando={enviando}>Guardar ficha</Boton>
    </form>
  )
}
