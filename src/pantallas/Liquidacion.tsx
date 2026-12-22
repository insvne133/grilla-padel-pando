import { ChevronLeft, ChevronRight, Download, Lock } from 'lucide-react'
import { useState } from 'react'
import { csvLiquidacion, resumirLiquidacion, type Ajuste, type ItemLiquidacion } from '../dominio/liquidacion.ts'
import { numero, plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaCorta, fechaDe, momentoCorto, nombrePeriodo, sumarMeses, textoTramo } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { traerPersonal } from '../lib/consultas.ts'
import { useCatalogo, useComando, useDatos } from '../lib/datos.tsx'
import { Aviso, Boton, Campo, descargar, Estado, Etiqueta, Titulo, Vacio, Ventana } from '../ui/piezas.tsx'

type Datos = { periodo: string; cierre: { cerrado_en: string; por: string | null; horas: number; importe: number } | null; items: ItemLiquidacion[]; ingresos: { cancha_id: string; concepto: string; importe: number; movimientos: number }[]; sin_cerrar: number; terminado: boolean; ajustes: Ajuste[] }
const TIPOS = [['clase', 'Clases'], ['escuela', 'Escuela'], ['particular', 'Particulares'], ['torneo', 'Torneo']] as const

export function Liquidacion() {
  const cat = useCatalogo()
  const [periodo, setPeriodo] = useState(sumarMeses(ahoraEnClub().slice(0, 7), -1))
  const d = useDatos(() => rpc<Datos>('padel_liquidacion', { p_periodo: periodo }), [periodo])
  const { aviso, setAviso, enviando, enviar } = useComando()
  const [detalle, setDetalle] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const x = d.datos?.periodo === periodo ? d.datos : null
  const r = x && resumirLiquidacion(x.items, x.ajustes)
  const conceptos = [...new Set(x?.ingresos.map((i) => i.concepto))]
  const ingreso = (c: string, k?: string) => { const f = x!.ingresos.filter((i) => i.cancha_id === c && (!k || i.concepto === k)); return f.length ? plata(f.reduce((s, i) => s + i.importe, 0)) : '—' }
  const concilia = x?.cierre && r ? Math.abs(x.cierre.importe - r.importe) < 0.005 : null
  const flecha = 'grid size-11 place-items-center rounded-md border border-cancha bg-white text-cancha hover:bg-nave disabled:opacity-40'
  return (
    <>
      <Titulo bajada="Horas dictadas por tarifa, más 20 % por las horas de torneo. Cada importe sale de un bloque." acciones={<div className="flex gap-1">
        <button type="button" aria-label="Mes anterior" className={flecha} onClick={() => { setAviso(null); setPeriodo(sumarMeses(periodo, -1)) }}><ChevronLeft aria-hidden /></button>
        <button type="button" aria-label="Mes siguiente" className={flecha} disabled={periodo >= ahoraEnClub().slice(0, 7)} onClick={() => { setAviso(null); setPeriodo(sumarMeses(periodo, 1)) }}><ChevronRight aria-hidden /></button></div>}>Liquidación de {nombrePeriodo(periodo)}</Titulo>
      <Estado {...d} datos={x} reintentar={d.recargar} />
      <Aviso aviso={aviso} onActualizar={() => { setAviso(null); void d.recargar() }} />
      {x && r && <div className="mt-4 space-y-5">
        <div className="hoja flex flex-wrap items-center justify-between gap-4 p-5">
          <div>{x.cierre ? <><p className="flex items-center gap-2 font-bold"><Lock aria-hidden className="size-4" />Mes cerrado, solo lectura</p><p className="text-gris">Lo cerró {x.cierre.por ?? 'dirección'} el {momentoCorto(x.cierre.cerrado_en)}. {concilia ? 'El total coincide con la suma de sus bloques.' : `Hay una diferencia de ${plata(r.importe - x.cierre.importe)} contra sus bloques.`}</p></>
            : <><p className="font-bold">Mes abierto</p><p className="text-gris">{!x.terminado ? 'Se puede cerrar cuando termine el mes.' : x.sin_cerrar ? `${x.sin_cerrar === 1 ? 'Falta cerrar 1 bloque' : `Faltan cerrar ${x.sin_cerrar} bloques`} en la grilla.` : 'Está listo para cerrar.'}</p></>}</div>
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" disabled={!x.items.length} onClick={() => descargar(`liquidacion-${periodo}.csv`, csvLiquidacion(periodo, x.items, x.ajustes), 'text/csv')}><Download aria-hidden className="size-4" />Exportar CSV</Boton>
            {x.cierre ? <Boton onClick={() => setNuevo(true)}>Crear ajuste</Boton> : <Boton disabled={!x.terminado || !x.items.length} cargando={enviando} onClick={() => enviar('cerrar_mes', null, { periodo })}>Cerrar mes</Boton>}
          </div>
        </div>
        {x.items.length === 0 ? <Vacio titulo="Este mes no tiene horas dictadas">Se suman cuando una clase queda Dictada o un torneo, Jugado.</Vacio> : (
          <section className="hoja overflow-x-auto" tabIndex={0} aria-label="Horas e importe por profesor"><table className="tabla sm:min-w-[40rem]">
            <thead><tr><th scope="col">Profesor</th>{TIPOS.map(([k, n]) => <th key={k} scope="col" className="n max-sm:hidden">{n}</th>)}<th scope="col" className="n">Horas</th><th scope="col" className="n max-sm:hidden">Importe</th><th scope="col" className="n max-sm:hidden">Ajustes</th><th scope="col" className="n">A pagar</th></tr></thead>
            <tbody>{r.filas.map((f) => <tr key={f.personal_id}><td><button type="button" className="-my-2 min-h-9 text-left font-bold text-cancha underline underline-offset-4" onClick={() => setDetalle(f.personal_id)}>{f.personal}</button></td>{TIPOS.map(([k]) => <td key={k} className="n max-sm:hidden">{f.tipos[k] ? `${numero(f.tipos[k])} h` : '—'}</td>)}<td className="n">{numero(f.horas)} h</td><td className="n max-sm:hidden">{plata(f.importe)}</td><td className="n max-sm:hidden">{f.ajuste ? plata(f.ajuste) : '—'}</td><td className="n font-bold">{plata(f.total)}</td></tr>)}</tbody>
            <tfoot><tr className="font-bold"><td>Total</td><td colSpan={4} className="max-sm:hidden" /><td className="n">{numero(r.horas)} h</td><td className="n max-sm:hidden">{plata(r.importe)}</td><td className="n max-sm:hidden">{r.ajuste ? plata(r.ajuste) : '—'}</td><td className="n">{plata(r.total)}</td></tr></tfoot></table></section>
        )}
        <section className="hoja overflow-x-auto" tabIndex={0} aria-label="Ingresos por cancha"><table className="tabla"><caption className="px-3 pt-3 text-left font-titulo font-bold text-cancha">Ingresos por cancha</caption>
          {x.ingresos.length === 0 ? <tbody><tr><td className="text-gris">Sin movimientos en el mes.</td></tr></tbody> : <>
            <thead><tr><th scope="col">Cancha</th>{conceptos.map((k) => <th key={k} scope="col" className="n first-letter:uppercase">{k}</th>)}<th scope="col" className="n">Total</th></tr></thead>
            <tbody>{cat.canchas.map((c) => <tr key={c.id}><td>{c.nombre}</td>{conceptos.map((k) => <td key={k} className="n">{ingreso(c.id, k)}</td>)}<td className="n font-bold">{ingreso(c.id)}</td></tr>)}</tbody>
            <tfoot><tr className="font-bold"><td>Total</td><td colSpan={conceptos.length} /><td className="n">{plata(x.ingresos.reduce((s, i) => s + i.importe, 0))}</td></tr></tfoot></>}
        </table></section>
        {x.cierre && <section><h2 className="mb-2 text-lg font-bold">Ajustes vinculados al cierre</h2>
          {x.ajustes.length === 0 ? <p className="text-gris">No hay ajustes. Una corrección posterior se carga acá y no reescribe lo cerrado.</p> : <ul className="space-y-3">{x.ajustes.map((a) => <FilaAjuste key={a.id} a={a} />)}</ul>}</section>}
      </div>}
      <Ventana titulo={`Bloques de ${r?.filas.find((f) => f.personal_id === detalle)?.personal ?? ''}`} abierta={!!detalle} onCerrar={() => setDetalle(null)}>
        <ul>{x?.items.filter((i) => i.personal_id === detalle).map((i) => <li key={i.bloque_id} className="flex justify-between gap-3 border-b border-linea py-2"><span><b>N.º {i.numero}</b> {i.nombre}<span className="block text-sm text-gris">{fechaCorta(fechaDe(i.inicio))} {textoTramo(i)} · {numero(i.horas)} h × {plata(i.tarifa)}{i.adicional_pct ? ` + ${numero(i.adicional_pct)} %` : ''}</span></span><span className="font-bold tabular-nums">{plata(i.importe)}</span></li>)}</ul>
      </Ventana>
      <Ventana titulo={`Ajuste sobre ${nombrePeriodo(periodo)}`} abierta={nuevo} onCerrar={() => setNuevo(false)}>{x && <NuevoAjuste periodo={periodo} items={x.items} onListo={() => setNuevo(false)} />}</Ventana>
    </>
  )
}

function FilaAjuste({ a }: { a: Ajuste }) {
  const [motivo, setMotivo] = useState('')
  const { aviso, enviando, enviar } = useComando()
  const decidir = (aplicar: boolean) => enviar('decidir_ajuste', a.revision, { ajuste_id: a.id, aplicar, motivo })
  return (
    <li className="hoja space-y-3 p-4">
      <div className="flex flex-wrap justify-between gap-2"><p className="font-bold">{a.personal}: {plata(a.importe)}{a.horas ? ` por ${numero(a.horas)} h` : ''}{a.numero ? `, bloque N.º ${a.numero}` : ''}</p><Etiqueta>{a.estado}</Etiqueta></div>
      <p>{a.motivo}<span className="block text-sm text-gris">Lo propuso {a.creado ?? 'dirección'} el {momentoCorto(a.creado_en)}.{a.decision ? ` ${a.estado} por ${a.decidio}: ${a.decision}` : ''}</span></p>
      {a.estado === 'Pendiente' && <div className="flex flex-wrap items-end gap-2"><div className="min-w-56 flex-1"><Campo etiqueta="Motivo de la decisión">{(p) => <input {...p} className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo></div><Boton variante="verde" cargando={enviando} onClick={() => decidir(true)}>Aplicar</Boton><Boton variante="peligro" cargando={enviando} onClick={() => decidir(false)}>Rechazar</Boton></div>}
      <Aviso aviso={aviso} />
    </li>
  )
}

function NuevoAjuste({ periodo, items, onListo }: { periodo: string; items: ItemLiquidacion[]; onListo: () => void }) {
  const personal = useDatos(async () => (await traerPersonal()).filter((p) => p.puesto === 'profesor'), [])
  const [f, setF] = useState({ personal_id: '', bloque_id: '', horas: '', importe: '', motivo: '' })
  const { aviso, enviando, enviar } = useComando()
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if ((await enviar('crear_ajuste', null, { periodo, ...f, horas: Number(f.horas || 0), importe: Number(f.importe || 0) }))?.ok) onListo() }}>
      <p>El cierre no se reescribe. El ajuste queda vinculado y se suma aparte cuando se aplica.</p>
      <Campo etiqueta="Profesor">{(p) => <select {...p} className="campo" value={f.personal_id} onChange={(e) => setF({ ...f, personal_id: e.target.value, bloque_id: '' })}><option value="">Elegí</option>{personal.datos?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
      <Campo etiqueta="Bloque que corrige" ayuda="Opcional">{(p) => <select {...p} className="campo" value={f.bloque_id} onChange={(e) => setF({ ...f, bloque_id: e.target.value })}><option value="">Ninguno en particular</option>{items.filter((i) => i.personal_id === f.personal_id).map((i) => <option key={i.bloque_id} value={i.bloque_id}>N.º {i.numero}, {i.nombre}, {fechaCorta(fechaDe(i.inicio))}</option>)}</select>}</Campo>
      <div className="grid grid-cols-2 gap-3"><Campo etiqueta="Horas" ayuda="Negativas si restan">{(p) => <input {...p} type="number" step="0.5" className="campo" value={f.horas} onChange={(e) => setF({ ...f, horas: e.target.value })} />}</Campo><Campo etiqueta="Importe en pesos">{(p) => <input {...p} type="number" step="0.01" className="campo" value={f.importe} onChange={(e) => setF({ ...f, importe: e.target.value })} />}</Campo></div>
      <Campo etiqueta="Motivo" ayuda="Al menos 10 caracteres">{(p) => <textarea {...p} rows={3} className="campo" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />}</Campo>
      <Aviso aviso={aviso} /><Boton type="submit" cargando={enviando}>Proponer ajuste</Boton>
    </form>
  )
}
