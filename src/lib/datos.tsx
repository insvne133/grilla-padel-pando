import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { crearEmisor, type Resultado } from '../dominio/comandos.ts'
import { enviarComando, ErrorDePermiso, ErrorDeRed, rpc, supabase } from './api.ts'
import type { Catalogo, Perfil } from './tipos.ts'

const CAMBIO = 'padel:cambio'
export const avisarCambio = () => window.dispatchEvent(new Event(CAMBIO))

/** Lee y vuelve a leer después de cada comando aplicado. Conserva lo anterior mientras recarga. */
export function useDatos<T>(cargar: () => Promise<T>, claves: unknown[]) {
  const [estado, setEstado] = useState<{ datos: T | null; error: string | null; cargando: boolean }>({ datos: null, error: null, cargando: true })
  const vuelta = useRef(0)
  const funcion = useRef(cargar)
  funcion.current = cargar
  const recargar = useCallback(async () => {
    const mia = ++vuelta.current
    setEstado((e) => ({ ...e, cargando: true }))
    try {
      const datos = await funcion.current()
      if (mia === vuelta.current) setEstado({ datos, error: null, cargando: false })
    } catch (e) {
      if (mia === vuelta.current) setEstado((a) => ({ datos: a.datos, error: (e as Error).message, cargando: false }))
    }
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void recargar() }, claves)
  useEffect(() => {
    const f = () => void recargar()
    window.addEventListener(CAMBIO, f)
    return () => window.removeEventListener(CAMBIO, f)
  }, [recargar])
  return { ...estado, recargar }
}

export type Aviso = { tono: 'bien' | 'conflicto' | 'red'; texto: string; codigo?: string } | null

/** Envía comandos y traduce la respuesta a un aviso. El formulario nunca se vacía por un rechazo o un corte. */
export function useComando() {
  const [aviso, setAviso] = useState<Aviso>(null)
  const [enviando, setEnviando] = useState(false)
  const emisor = useRef(crearEmisor(enviarComando, () => crypto.randomUUID()))
  const enviar = useCallback(async (tipo: string, revision: number | null, datos: Record<string, unknown>): Promise<Resultado | null> => {
    setEnviando(true)
    setAviso(null)
    try {
      const r = await emisor.current({ tipo, revision, datos })
      setAviso({ tono: r.ok ? 'bien' : 'conflicto', texto: r.mensaje, codigo: r.codigo })
      if (r.ok) notificar(r.mensaje)
      if (r.ok || r.codigo === 'REVISION_DESACTUALIZADA') avisarCambio()
      return r
    } catch (e) {
      if (e instanceof ErrorDePermiso) setAviso({ tono: 'conflicto', texto: e.message })
      else setAviso({ tono: 'red', texto: e instanceof ErrorDeRed ? 'No pudimos guardar: se cortó la conexión. Tus datos siguen acá. Volvé a intentar: si la operación ya se había guardado, no se repite.' : (e as Error).message })
      return null
    } finally {
      setEnviando(false)
    }
  }, [])
  return { aviso, setAviso, enviando, enviar }
}

/* Mensaje breve de confirmación, visible aunque el formulario se cierre. */
const NOTIFICAR = 'padel:notificar'
export const notificar = (texto: string) => window.dispatchEvent(new CustomEvent(NOTIFICAR, { detail: texto }))
export function Notificaciones() {
  const [texto, setTexto] = useState('')
  useEffect(() => {
    let t = 0
    const f = (e: Event) => { setTexto((e as CustomEvent<string>).detail); clearTimeout(t); t = window.setTimeout(() => setTexto(''), 6000) }
    window.addEventListener(NOTIFICAR, f)
    return () => { window.removeEventListener(NOTIFICAR, f); clearTimeout(t) }
  }, [])
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex justify-center lg:bottom-6">
      {texto && <p className="max-w-lg rounded-md border-l-4 border-cesped bg-cancha px-4 py-3 text-white shadow-lg">{texto}</p>}
    </div>
  )
}

/* Sesión */
type Sesion = { perfil: Perfil | null; cargando: boolean; error: string | null; reintentar: () => void; salir: () => Promise<void> }
const Contexto = createContext<Sesion>(null!)
export const useSesion = () => useContext(Contexto)

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const usuario = useRef<string | null>(null)
  const cargar = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    // Al volver a la pestaña supabase-js repite SIGNED_IN. Si es la misma persona no se recarga nada: se perderían los formularios abiertos.
    if (data.session && data.session.user.id === usuario.current) return
    setError(null)
    if (!data.session) { usuario.current = null; setPerfil(null); setCargando(false); return }
    setCargando(true)
    try {
      const p = await rpc<Perfil | null>('padel_mi_perfil')
      if (!p) setError('Tu cuenta no tiene un perfil del club. Pedile a dirección que lo revise.')
      usuario.current = p && data.session.user.id
      setPerfil(p)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCargando(false)
    }
  }, [])
  useEffect(() => {
    void cargar()
    const { data } = supabase.auth.onAuthStateChange((ev) => {
      // Fuera del callback: supabase-js bloquea si se consulta adentro.
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(() => void cargar(), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [cargar])
  const salir = async () => { await supabase.auth.signOut({ scope: 'local' }); sessionStorage.clear(); usuario.current = null; setError(null); setPerfil(null) }
  return <Contexto.Provider value={{ perfil, cargando, error, reintentar: () => void cargar(), salir }}>{children}</Contexto.Provider>
}

/* Catálogo público, compartido por todas las pantallas */
const ContextoCatalogo = createContext<Catalogo>(null!)
export const useCatalogo = () => useContext(ContextoCatalogo)
export function ProveedorCatalogo({ children, espera }: { children: ReactNode; espera: (error: string | null, reintentar: () => void) => ReactNode }) {
  const c = useDatos(() => rpc<Catalogo>('padel_catalogo'), [])
  if (!c.datos) return espera(c.error, c.recargar)
  return <ContextoCatalogo.Provider value={c.datos}>{children}</ContextoCatalogo.Provider>
}
