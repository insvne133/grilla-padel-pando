// Ciclo de vida del id de un comando.
// Mientras no llegue una respuesta, reintentar usa el mismo id: si la base ya lo había aplicado, devuelve el resultado guardado.
// Con una respuesta definitiva (aplicado o rechazado) o con otros datos, el próximo envío lleva un id nuevo.

export type Resultado = { ok: boolean; codigo?: string; mensaje: string; id?: string; repetido?: boolean; [k: string]: unknown }
export type Pedido = { tipo: string; revision: number | null; datos: Record<string, unknown> }
export type Transporte = (id: string, p: Pedido) => Promise<Resultado>

export function crearEmisor(transporte: Transporte, nuevoId: () => string) {
  let pendiente: { id: string; huella: string } | null = null
  return async (p: Pedido): Promise<Resultado> => {
    const huella = JSON.stringify(p)
    if (pendiente?.huella !== huella) pendiente = { id: nuevoId(), huella }
    const r = await transporte(pendiente.id, p) // si lanza, `pendiente` queda para el reintento
    pendiente = null
    return r
  }
}
