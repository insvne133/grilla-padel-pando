import { AlertTriangle, BarChart3, CalendarDays, CalendarPlus, ClipboardList, GitCompareArrows, GraduationCap, ListChecks, LogOut, Menu, Settings, Ticket, Trophy, Users, Wallet, Warehouse, X } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { configurada, leer, supabase } from './lib/api.ts'
import { Notificaciones, ProveedorCatalogo, ProveedorSesion, useDatos, useSesion } from './lib/datos.tsx'
import { NOMBRE_ROL, type Rol } from './lib/tipos.ts'
import { Disponibilidad, Ingreso } from './pantallas/Publicas.tsx'
import { Aviso, Boton } from './ui/piezas.tsx'
import { Marca, Pelota } from './ui/Marca.tsx'

const pendientes: (() => Promise<unknown>)[] = []
const perezosa = <K extends string>(f: () => Promise<Record<K, ComponentType>>, k: K) => { pendientes.push(f); return lazy(async () => ({ default: (await f())[k] })) }
const Grilla = perezosa(() => import('./pantallas/Grilla.tsx'), 'Grilla')
const NuevoBloque = perezosa(() => import('./pantallas/NuevoBloque.tsx'), 'NuevoBloque')
const Panel = perezosa(() => import('./pantallas/Panel.tsx'), 'Panel')
const Alquileres = perezosa(() => import('./pantallas/Alquileres.tsx'), 'Alquileres')
const Clases = perezosa(() => import('./pantallas/Clases.tsx'), 'Clases')
const Torneos = perezosa(() => import('./pantallas/Torneos.tsx'), 'Torneos')
const Planes = perezosa(() => import('./pantallas/Planes.tsx'), 'Planes')
const Excepciones = perezosa(() => import('./pantallas/Excepciones.tsx'), 'Excepciones')
const Canchas = perezosa(() => import('./pantallas/Canchas.tsx'), 'Canchas')
const Personal = perezosa(() => import('./pantallas/Personal.tsx'), 'Personal')
const Liquidacion = perezosa(() => import('./pantallas/Liquidacion.tsx'), 'Liquidacion')
const Ajustes = perezosa(() => import('./pantallas/Ajustes.tsx'), 'Ajustes')
const Bitacora = perezosa(() => import('./pantallas/Bitacora.tsx'), 'Bitacora')
const Recorrido = perezosa(() => import('./pantallas/Recorrido.tsx'), 'Recorrido')
const MiSemana = perezosa(() => import('./pantallas/Profesor.tsx'), 'MiSemana')
const Reservar = perezosa(() => import('./pantallas/Jugador.tsx'), 'Reservar')
const MisReservas = perezosa(() => import('./pantallas/Jugador.tsx'), 'MisReservas')
const MisClases = perezosa(() => import('./pantallas/Jugador.tsx'), 'MisClases')

type Enlace = { a: string; nombre: string; Icono: ComponentType<{ className?: string }>; roles: Rol[] }
const ENLACES: Enlace[] = [
  { a: '/grilla', nombre: 'Grilla', Icono: CalendarDays, roles: ['direccion', 'recepcion'] },
  { a: '/panel', nombre: 'Panel', Icono: BarChart3, roles: ['direccion'] },
  { a: '/alquileres', nombre: 'Alquileres', Icono: Ticket, roles: ['direccion', 'recepcion'] },
  { a: '/clases', nombre: 'Clases y escuela', Icono: GraduationCap, roles: ['direccion', 'recepcion'] },
  { a: '/torneos', nombre: 'Torneos', Icono: Trophy, roles: ['direccion', 'recepcion'] },
  { a: '/propuestas', nombre: 'Propuestas', Icono: GitCompareArrows, roles: ['direccion', 'recepcion'] },
  { a: '/excepciones', nombre: 'Excepciones', Icono: AlertTriangle, roles: ['direccion', 'recepcion'] },
  { a: '/canchas', nombre: 'Canchas', Icono: Warehouse, roles: ['direccion', 'recepcion'] },
  { a: '/personal', nombre: 'Personal', Icono: Users, roles: ['direccion'] },
  { a: '/liquidacion', nombre: 'Liquidación', Icono: Wallet, roles: ['direccion'] },
  { a: '/bitacora', nombre: 'Bitácora', Icono: ClipboardList, roles: ['direccion'] },
  { a: '/ajustes', nombre: 'Ajustes', Icono: Settings, roles: ['direccion'] },
  { a: '/recorrido', nombre: 'Recorrido de prueba', Icono: ListChecks, roles: ['direccion', 'recepcion'] },
  { a: '/mi-semana', nombre: 'Mi semana', Icono: CalendarDays, roles: ['profesor'] },
  { a: '/reservar', nombre: 'Reservar', Icono: CalendarPlus, roles: ['jugador'] },
  { a: '/mis-reservas', nombre: 'Mis reservas', Icono: Ticket, roles: ['jugador'] },
  { a: '/mis-clases', nombre: 'Clases', Icono: GraduationCap, roles: ['jugador'] },
]
const INICIO: Record<Rol, string> = { direccion: '/grilla', recepcion: '/grilla', profesor: '/mi-semana', jugador: '/reservar' }

function PantallaCompleta({ children }: { children: React.ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-6"><div className="w-full max-w-md">{children}</div></main>
}

/** Si una pantalla no se puede abrir (se cortó la red o se publicó otra versión), lo dice en vez de dejar todo en blanco. */
class Contencion extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError = () => ({ fallo: true })
  render() {
    return this.state.fallo ? <Aviso aviso={{ tono: 'red', texto: 'No pudimos abrir esta pantalla. Revisá tu conexión y volvé a cargarla.' }}><Boton variante="texto" className="px-0" onClick={() => location.reload()}>Volver a cargar</Boton></Aviso> : this.props.children
  }
}

function Marco() {
  const { perfil, salir } = useSesion()
  const rol = perfil!.rol
  const lugar = useLocation()
  const [menu, setMenu] = useState(false)
  useEffect(() => { setMenu(false); window.scrollTo(0, 0) }, [lugar.pathname])
  // Con la sesión abierta se traen todas las pantallas: cambiar de sección sigue andando aunque se corte la red.
  useEffect(() => { const t = setTimeout(() => pendientes.forEach((f) => f().catch(() => {})), 1500); return () => clearTimeout(t) }, [])
  const enlaces = ENLACES.filter((e) => e.roles.includes(rol))
  const staff = rol === 'direccion' || rol === 'recepcion'
  const abiertas = useDatos(async () => (staff ? (await leer<{ id: string }[]>(supabase.from('padel_excepciones').select('id').eq('estado', 'Abierta'))).length : 0), [staff])
  const permitido = ENLACES.find((e) => lugar.pathname.startsWith(e.a))
  if (permitido && !permitido.roles.includes(rol)) return <Navigate to={INICIO[rol]} replace />

  const item = ({ a, nombre, Icono }: Enlace) => (
    <li key={a}>
      <NavLink to={a} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.95rem] ${isActive ? 'bg-white font-bold text-cancha' : 'text-white hover:bg-cancha-2'}`}>
        <Icono className="size-5 shrink-0" />{nombre}
        {a === '/excepciones' && !!abiertas.datos && <span className="ml-auto rounded bg-pelota px-1.5 text-sm font-extrabold text-tinta" aria-label={`${abiertas.datos} abiertas`}>{abiertas.datos}</span>}
      </NavLink>
    </li>
  )
  const cuenta = (
    <div className="flex items-center justify-between gap-2 border-t border-white/25 pt-3 text-white">
      <p className="min-w-0 px-3 leading-tight"><span className="block truncate font-bold">{perfil!.nombre}</span><span className="text-sm text-white/80">{NOMBRE_ROL[rol]}</span></p>
      <button type="button" onClick={() => void salir()} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-bold hover:bg-cancha-2"><LogOut aria-hidden className="size-4" />Salir</button>
    </div>
  )
  return (
    <div className={staff ? 'lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]' : ''}>
      <a href="#contenido" onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus() }} className="sr-only z-50 bg-pelota p-3 font-bold focus:not-sr-only focus:fixed">Ir al contenido</a>
      {staff && (
        <aside className="sticky top-0 hidden h-dvh flex-col bg-cancha p-3 lg:flex">
          <div className="px-2 pt-2 pb-5"><Marca /></div>
          <nav aria-label="Secciones" className="-mx-1 flex-1 overflow-y-auto px-1"><ul className="space-y-0.5">{enlaces.map(item)}</ul></nav>
          {cuenta}
        </aside>
      )}
      <header className={`sticky top-0 z-30 bg-cancha ${staff ? 'lg:hidden' : ''}`}>
        <div className="mx-auto flex min-h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <Marca />
          {staff ? (
            <button type="button" aria-expanded={menu} aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setMenu(!menu)} className="grid size-11 place-items-center rounded-md text-white hover:bg-cancha-2">{menu ? <X aria-hidden /> : <Menu aria-hidden />}</button>
          ) : (
            <button type="button" onClick={() => void salir()} className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-bold text-white hover:bg-cancha-2"><LogOut aria-hidden className="size-4" />Salir</button>
          )}
        </div>
        {staff && menu && <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto px-3 pb-3"><nav aria-label="Secciones"><ul>{enlaces.map(item)}</ul></nav>{cuenta}</div>}
      </header>
      <main id="contenido" tabIndex={-1} className={`min-w-0 outline-none ${staff ? 'p-4 sm:p-6' : 'mx-auto max-w-3xl p-4 pb-28 sm:p-6 sm:pb-28'}`}>
        <Contencion key={lugar.pathname}><Suspense fallback={<p role="status" className="py-10 text-center text-gris">Cargando…</p>}><Outlet /></Suspense></Contencion>
      </main>
      {rol === 'jugador' && (
        <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-white">
          <ul className="mx-auto grid max-w-3xl grid-cols-3">
            {enlaces.map(({ a, nombre, Icono }) => (
              <li key={a}><NavLink to={a} className={({ isActive }) => `flex min-h-16 flex-col items-center justify-center gap-1 text-sm ${isActive ? 'font-extrabold text-cancha shadow-[inset_0_4px_0_var(--color-cesped)]' : 'text-gris'}`}><Icono className="size-5" />{nombre}</NavLink></li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  )
}

function Rutas() {
  const { perfil, cargando, error, reintentar, salir } = useSesion()
  if (cargando) return <PantallaCompleta><p role="status" className="flex items-center justify-center gap-3 text-gris"><Pelota />Abriendo la grilla…</p></PantallaCompleta>
  if (error) return <PantallaCompleta><Aviso aviso={{ tono: 'red', texto: error }} onActualizar={reintentar} /><Boton variante="texto" onClick={() => void salir()}>Ingresar con otra cuenta</Boton></PantallaCompleta>
  return (
    <Routes>
      <Route path="/canchas-libres" element={<Disponibilidad />} />
      {!perfil ? <Route path="*" element={<Ingreso />} /> : (
        <Route element={<Marco />}>
          <Route path="/grilla" element={<Grilla />} />
          <Route path="/grilla/nuevo" element={<NuevoBloque />} />
          <Route path="/panel" element={<Panel />} />
          <Route path="/alquileres" element={<Alquileres />} />
          <Route path="/clases" element={<Clases />} />
          <Route path="/torneos" element={<Torneos />} />
          <Route path="/propuestas" element={<Planes />} />
          <Route path="/excepciones" element={<Excepciones />} />
          <Route path="/canchas" element={<Canchas />} />
          <Route path="/personal" element={<Personal />} />
          <Route path="/liquidacion" element={<Liquidacion />} />
          <Route path="/bitacora" element={<Bitacora />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/recorrido" element={<Recorrido />} />
          <Route path="/mi-semana" element={<MiSemana />} />
          <Route path="/reservar" element={<Reservar />} />
          <Route path="/mis-reservas" element={<MisReservas />} />
          <Route path="/mis-clases" element={<MisClases />} />
          <Route path="*" element={<Navigate to={INICIO[perfil.rol]} replace />} />
        </Route>
      )}
    </Routes>
  )
}

export function App() {
  if (!configurada) return <PantallaCompleta><Aviso aviso={{ tono: 'red', texto: 'Falta configurar Supabase. Copiá .env.example como .env, completá los dos valores y volvé a iniciar la app.' }} /></PantallaCompleta>
  return (
    <ProveedorCatalogo espera={(error, reintentar) => (
      <PantallaCompleta>{error ? <Aviso aviso={{ tono: 'red', texto: error }} onActualizar={reintentar} /> : <p role="status" className="flex items-center justify-center gap-3 text-gris"><Pelota />Abriendo la grilla…</p>}</PantallaCompleta>
    )}>
      <ProveedorSesion><Rutas /><Notificaciones /></ProveedorSesion>
    </ProveedorCatalogo>
  )
}
