import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { textoPorcentaje } from '../dominio/ocupacion.ts'
import { numero, plata } from '../dominio/precios.ts'
import { ahoraEnClub, fechaCorta, fechaDe, lunesDe, momentoCorto, sumarDias } from '../dominio/tiempo.ts'
import { rpc } from '../lib/api.ts'
import { useCatalogo, useDatos } from '../lib/datos.tsx'
import { Boton, Estado, Titulo, Vacio } from '../ui/piezas.tsx'
import type { FichaCancha } from './Canchas.tsx'

type Metricas = {
  hay_datos: boolean
  ocupacion: { cancha_id: string; franja: 'valle' | 'pico'; abiertas: number; ocupadas: number; pct: number | null }[]
  ingresos: { tipo: string; nombre: string; importe: number | null; movimientos: number | null }[]
  clases: { personal: string; clases: number; horas: number }[]
  cancelaciones: { canceladas: number; ausentes: number; desplazadas: number; total: number }
}

export function Panel() {
  const cat = useCatalogo()
  const hoy = fechaDe(ahoraEnClub())
  const [lunes, setLunes] = useState(lunesDe(hoy))
  const m = useDatos(() => rpc<Metricas>('padel_metricas', { p_lunes: lunes }), [lunes])
  const c = useDatos(() => rpc<FichaCancha[]>('padel_canchas_estado'), [])
  const d = m.datos
  const total = d?.ingresos.reduce((s, i) => s + (i.importe ?? 0), 0) ?? 0
  const hayIngresos = d?.ingresos.some((i) => i.importe !== null)
  const maximo = Math.max(1, ...(d?.ingresos.map((i) => i.importe ?? 0) ?? []))
  const global = (['valle', 'pico'] as const).map((f) => { const x = d?.ocupacion.filter((o) => o.franja === f) ?? []; const a = x.reduce((s, o) => s + o.abiertas, 0); return { f, pct: d?.hay_datos && a ? Math.round((x.reduce((s, o) => s + o.ocupadas, 0) / a) * 1000) / 10 : null } })
  const flecha = 'grid size-11 place-items-center rounded-md border border-cancha bg-white text-cancha hover:bg-nave'
  const proximos = (c.datos ?? []).flatMap((x) => x.tareas.map((t) => ({ ...t, cancha: x.nombre, falta: x.umbral_horas - x.horas_uso, orden: t.vencida ? -1 : t.reinicia_uso ? (x.umbral_horas - x.horas_uso) / 4 : (Date.parse(t.vence ?? hoy) - Date.parse(hoy)) / 86_400_000 }))).sort((a, b) => a.orden - b.orden).slice(0, 6)
  return (
    <>
      <Titulo acciones={<div className="flex gap-1">
        <button type="button" aria-label="Semana anterior" className={flecha} onClick={() => setLunes(sumarDias(lunes, -7))}><ChevronLeft aria-hidden /></button>
        <Boton variante="secundario" onClick={() => setLunes(lunesDe(hoy))}>Esta semana</Boton>
        <button type="button" aria-label="Semana siguiente" className={flecha} onClick={() => setLunes(sumarDias(lunes, 7))}><ChevronRight aria-hidden /></button></div>}>
        Semana del {fechaCorta(lunes).slice(4)} al {fechaCorta(sumarDias(lunes, 6)).slice(4)}
      </Titulo>
      <Estado {...m} reintentar={m.recargar} />
      {d && !d.hay_datos && <Vacio titulo="Esa semana no tiene actividad">No hay bloques para medir. Elegí otra semana.</Vacio>}
      {d?.hay_datos && (
        <div className="grid gap-5 xl:grid-cols-2">
          <section className="hoja p-5 xl:col-span-2" aria-labelledby="ocup">
            <h2 id="ocup" className="text-lg font-bold">Ocupación por cancha y franja</h2>
            <p className="mb-3 text-gris">Horas con bloque sobre horas abiertas. Valle: lunes a viernes de {cat.apertura} a {cat.pico_desde}. Pico: de {cat.pico_desde} a {cat.cierre} y fines de semana.</p>
            <table className="w-full table-fixed border-separate border-spacing-y-1.5">
              <thead><tr className="text-left text-sm"><th scope="col" className="w-24 sm:w-32">Cancha</th>{global.map((g) => <th key={g.f} scope="col" className="pl-3">{g.f === 'valle' ? 'Valle' : 'Pico'}, {textoPorcentaje(g.pct)} en total</th>)}</tr></thead>
              <tbody>{cat.canchas.map((k) => <tr key={k.id}><th scope="row" className="text-left font-bold"><Link to={`/grilla?vista=semana&fecha=${lunes}&sector=${k.sector_id}`} title={`Ver el Sector ${k.sector_id} en la grilla`} className="underline decoration-linea underline-offset-4 hover:decoration-cancha">{k.nombre}</Link></th>{(['valle', 'pico'] as const).map((f) => {
                const o = d.ocupacion.find((x) => x.cancha_id === k.id && x.franja === f)
                return <td key={f} className="pl-3">{o && o.pct !== null ? (
                  <div className="group relative flex flex-col-reverse gap-1 sm:flex-row sm:items-center sm:gap-2" tabIndex={0} aria-label={`${k.nombre}, ${f}: ${textoPorcentaje(o.pct)}, ${numero(o.ocupadas)} de ${o.abiertas} horas`}>
                    <div className="h-3 sm:h-4 sm:flex-1 bg-[#e7ecf1]"><div className="h-full rounded-r bg-[#2b69a8]" style={{ width: `${o.pct}%` }} /></div>
                    <span className="w-14 sm:text-right text-sm font-bold tabular-nums">{textoPorcentaje(o.pct)}</span>
                    <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden rounded bg-cancha px-2 py-1 text-sm whitespace-nowrap text-white group-hover:block group-focus:block">{numero(o.ocupadas)} de {o.abiertas} horas</span>
                  </div>) : <span className="text-sm text-gris">{k.estado === 'Cerrada' ? 'Cerrada' : 'Sin datos'}</span>}</td>
              })}</tr>)}</tbody>
            </table>
          </section>
          <section className="hoja p-5" aria-labelledby="ing">
            <h2 id="ing" className="text-lg font-bold">Ingresos de la semana</h2>
            <p className="font-titulo text-4xl font-extrabold text-cancha">{hayIngresos ? plata(total) : 'Sin movimientos'}</p>
            <ul className="mt-4 space-y-3">{d.ingresos.map((i) => <li key={i.tipo}>
              <div className="flex justify-between gap-3"><span>{i.nombre}</span><span className="font-bold tabular-nums">{i.importe === null ? <span className="font-normal text-gris">{i.tipo === 'torneo' ? 'Sin arancel definido' : 'Sin movimientos'}</span> : plata(i.importe)}</span></div>
              {i.importe !== null && <div className="mt-1 h-2.5 bg-[#e7ecf1]"><div className="h-full rounded-r bg-[#2b69a8]" style={{ width: `${Math.max(0, (i.importe / maximo) * 100)}%` }} /></div>}
            </li>)}</ul>
            <p className="mt-3 text-sm text-gris">Las cuotas se cuentan en la semana de la primera clase del mes de cada alumno.</p>
          </section>
          <div className="space-y-5">
            <section className="hoja p-5" aria-labelledby="cla"><h2 id="cla" className="mb-2 text-lg font-bold">Clases dictadas por profesor</h2>
              {d.clases.length === 0 ? <p className="text-gris">Todavía no hay clases dictadas en esta semana.</p> : <table className="tabla"><thead><tr><th scope="col">Profesor</th><th scope="col" className="n">Clases</th><th scope="col" className="n">Horas</th></tr></thead><tbody>{d.clases.map((x) => <tr key={x.personal}><td>{x.personal}</td><td className="n">{x.clases}</td><td className="n">{numero(x.horas)}</td></tr>)}</tbody></table>}
            </section>
            <section className="hoja p-5" aria-labelledby="can"><h2 id="can" className="mb-2 text-lg font-bold">Lo que no se jugó</h2>
              <dl className="grid grid-cols-3 gap-3">{[['Cancelados', d.cancelaciones.canceladas], ['Ausentes', d.cancelaciones.ausentes], ['Desplazados', d.cancelaciones.desplazadas]].map(([n, v]) => <div key={n}><dd className="font-titulo text-3xl font-extrabold text-cancha">{v}</dd><dt className="text-sm">{n}</dt></div>)}</dl>
              <p className="mt-2 text-sm text-gris">Sobre {d.cancelaciones.total} bloques cargados en la semana.</p>
            </section>
          </div>
        </div>
      )}
      <section className="hoja mt-5 p-5" aria-labelledby="man"><h2 id="man" className="mb-2 text-lg font-bold">Próximos mantenimientos</h2>
        <Estado {...c} reintentar={c.recargar} />
        <ul className="grid gap-x-8 sm:grid-cols-2">{proximos.map((t) => <li key={t.cancha + t.id} className="border-b border-linea py-2"><p className="font-bold">{t.cancha}: {t.nombre.toLowerCase()} {t.vencida && <span className="rounded bg-pelota px-1.5 text-xs">Vencido</span>}</p><p className="text-sm text-gris">{t.vencida ? 'Registralo cuanto antes.' : t.reinicia_uso ? `Faltan ${numero(t.falta)} h de uso.` : `Vence el ${fechaCorta(t.vence!)}.`}{t.programada ? ` Programado: ${momentoCorto(t.programada)}.` : ''}</p></li>)}</ul>
      </section>
    </>
  )
}
