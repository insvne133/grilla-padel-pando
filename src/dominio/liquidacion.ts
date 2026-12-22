import { fechaDe, horaDe } from './tiempo.ts'

export type ItemLiquidacion = {
  bloque_id: string; numero: number; inicio: string; fin: string; nombre: string; cancha_id: string; personal_id: string; personal: string
  tipo: string; horas: number; tarifa: number; adicional_pct: number; importe: number
}
export type Ajuste = { id: string; personal_id: string; personal: string; numero: number | null; bloque_id: string | null; horas: number; importe: number; motivo: string; estado: string; revision: number; creado: string | null; creado_en: string; decidio: string | null; decision: string | null }

const centavos = (n: number) => Math.round(n * 100)

/** Suma por profesor desde los bloques dictados. Trabaja en centavos para no arrastrar decimales. */
export function resumirLiquidacion(items: ItemLiquidacion[], ajustes: Ajuste[] = []) {
  const filas = new Map<string, { personal_id: string; personal: string; horas: number; tipos: Record<string, number>; importe: number; ajuste: number }>()
  const fila = (id: string, nombre: string) => {
    if (!filas.has(id)) filas.set(id, { personal_id: id, personal: nombre, horas: 0, tipos: {}, importe: 0, ajuste: 0 })
    return filas.get(id)!
  }
  for (const i of items) {
    const f = fila(i.personal_id, i.personal)
    f.horas += i.horas
    f.tipos[i.tipo] = (f.tipos[i.tipo] ?? 0) + i.horas
    f.importe += centavos(i.importe)
  }
  for (const a of ajustes) if (a.estado === 'Aplicado') fila(a.personal_id, a.personal).ajuste += centavos(a.importe)
  const lista = [...filas.values()].map((f) => ({ ...f, importe: f.importe / 100, ajuste: f.ajuste / 100, total: (f.importe + f.ajuste) / 100 }))
  lista.sort((a, b) => a.personal.localeCompare(b.personal))
  const sumar = (k: 'horas' | 'importe' | 'ajuste' | 'total') => lista.reduce((s, f) => s + centavos(f[k]), 0) / 100
  return { filas: lista, horas: sumar('horas'), importe: sumar('importe'), ajuste: sumar('ajuste'), total: sumar('total') }
}

const celda = (v: unknown) => {
  const t = String(v ?? '')
  // Un texto que empieza con = + - @ se ejecutaría como fórmula al abrirlo en una planilla.
  const seguro = typeof v === 'string' && /^[=+\-@]/.test(t) ? `'${t}` : t
  return /[";\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro
}
const decimal = (n: number) => String(n).replace('.', ',')

/** Una fila por bloque, después los ajustes aplicados, el subtotal de los bloques (el del cierre) y el total. Separador ; y coma decimal, como abre una planilla en español. */
export function csvLiquidacion(periodo: string, items: ItemLiquidacion[], ajustes: Ajuste[]) {
  const filas: unknown[][] = [['período', 'registro', 'bloque', 'fecha', 'hora', 'cancha', 'actividad', 'tipo', 'profesor', 'horas', 'tarifa', 'adicional %', 'importe']]
  for (const i of items) filas.push([periodo, 'bloque', i.numero, fechaDe(i.inicio), horaDe(i.inicio), i.cancha_id, i.nombre, i.tipo, i.personal, decimal(i.horas), decimal(i.tarifa), decimal(i.adicional_pct), decimal(i.importe)])
  for (const a of ajustes) if (a.estado === 'Aplicado') filas.push([periodo, 'ajuste', a.numero ?? '', fechaDe(a.creado_en), '', '', a.motivo, 'ajuste', a.personal, decimal(a.horas), '', '', decimal(a.importe)])
  const r = resumirLiquidacion(items, ajustes)
  const horasAjuste = ajustes.reduce((s, a) => s + (a.estado === 'Aplicado' ? a.horas : 0), 0)
  if (r.ajuste || horasAjuste) filas.push([periodo, 'subtotal bloques', '', '', '', '', '', '', '', decimal(r.horas), '', '', decimal(r.importe)])
  filas.push([periodo, 'total', '', '', '', '', '', '', '', decimal(r.horas + horasAjuste), '', '', decimal(r.total)])
  return '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\r\n')
}
