# Grilla de Pando Padel Club

Agenda semanal para un club de Pando, Uruguay, con cuatro canchas de pádel y dos de pickleball. Recepción carga alquileres, clases, torneos y mantenimientos. Dirección decide qué desplaza a qué y cierra la liquidación. Los profesores marcan asistencia y los jugadores reservan desde el celular.

La base de datos decide, no la pantalla: cada bloque reserva la cancha y el profesor en una sola operación, que se aplica entera o no deja nada.

**App:** https://insvne133.github.io/grilla-padel-pando/ · **Especificación de dominio:** [docs/dominio.md](docs/dominio.md) · **Los 18 criterios:** [docs/criterios.md](docs/criterios.md) · **Pruebas y resultados:** [docs/pruebas.md](docs/pruebas.md)

**En este archivo:** [cuentas](#cuentas-de-prueba) · [arrancar el proyecto](#correrlo-en-tu-computadora) · [reiniciar los datos](#reiniciar-los-datos-de-ejemplo) · [qué está simulado](#qué-está-simulado-y-qué-no) · [dónde está cada cosa](#estructura) · [dónde se cambia cada regla](#dónde-se-cambia-cada-regla)

![Grilla semanal con canchas en columnas y bloques de colores por actividad](docs/capturas/grilla.png)

## Cuentas de prueba

Todas usan la contraseña `PandoDemo2026`.

| Correo | Rol | Entra a |
|---|---|---|
| `direccion@demo.pandopadel.uy` | Dirección | Todo |
| `coordinacion@demo.pandopadel.uy` | Dirección | Todo. Segunda cuenta, para ver quién tomó cada decisión |
| `recepcion@demo.pandopadel.uy` | Recepción | Grilla, alquileres, clases, torneos, propuestas, excepciones, canchas |
| `profesor.a@demo.pandopadel.uy` | Profesor | Su semana, asistencia y calendario `.ics` |
| `profesor.b@demo.pandopadel.uy` | Profesor | Ídem |
| `jugador1@demo.pandopadel.uy` | Jugador | Reservar, sus reservas, clases |
| `jugador2@demo.pandopadel.uy` | Jugador | Ídem |

Cualquiera puede ver las canchas libres sin ingresar y registrarse como jugador.

## Correrlo en tu computadora

Hace falta Node 22 o superior.

```bash
npm install
cp .env.example .env    # completá la URL y la clave pública de tu proyecto
npm run dev
```

## Crear la base en Supabase (plan gratis)

1. Creá un proyecto en [supabase.com](https://supabase.com). Alcanza con el plan gratis.
2. En **SQL Editor**, ejecutá estos archivos en orden:

   | Archivo | Qué hace |
   |---|---|
   | `supabase/01_esquema.sql` | Tablas, restricciones, precios, tarifas y prioridades iniciales |
   | `supabase/02_motor.sql` | Reglas de cancha, profesor, prioridad y mantenimiento |
   | `supabase/03_comandos.sql` | Las operaciones que escriben, todas detrás de `padel_comando` |
   | `supabase/04_consultas.sql` | Consultas de disponibilidad, métricas, liquidación y simulación |
   | `supabase/05_permisos.sql` | RLS y permisos por rol |
   | `supabase/06_cuentas.sql` | Las siete cuentas de prueba |
   | `supabase/07_datos_demo.sql` | Datos de ejemplo con fechas a partir de hoy |

3. En **Edge Functions**, creá la función `registro-jugador` con el contenido de `supabase/functions/registro-jugador/index.ts`. Solo la usa el registro de jugadores nuevos; el resto anda sin ella.
4. En **Project Settings → API**, copiá la URL y la clave `anon` a `.env`.

| Variable | Qué es |
|---|---|
| `VITE_SUPABASE_URL` | Dirección del proyecto |
| `VITE_SUPABASE_ANON_KEY` | Clave pública. Viaja al navegador; lo que protege los datos es RLS |

La clave `service_role` no se usa en la app ni está en el repositorio. La función de registro la toma del entorno de Supabase.

**Publicar.** Cada push a `main` corre las pruebas y publica en GitHub Pages (`.github/workflows/publicar.yml`). Hay que elegir una vez **Settings → Pages → Source: GitHub Actions**. Para otra base, cambiá las dos variables en ese archivo.

## Reiniciar los datos de ejemplo

La app ya viene con datos cargados. Para volver a ese punto: ingresá con dirección → **Ajustes → «Restaurar datos de ejemplo»**. Borra lo cargado, vuelve a los precios y reglas iniciales, conserva las cuentas y recalcula las fechas desde hoy.

Los datos viven en Supabase, así que borrar el `localStorage` no los reinicia: solo cierra la sesión de ese navegador. Un formulario a medio cargar queda en `sessionStorage` y se va al cerrar la pestaña o con «Descartar el borrador».

## Recorrido por etapas

En **Recorrido de prueba** (dirección y recepción) están los casos del encargo con los formularios completos.

1. **Recepción carga un alquiler.** Grilla → clic en una franja libre, o arrastrá para elegir 60 o 90 minutos. Aparecen precio, valor por jugador y seña antes de confirmar. Queda Pendiente; al registrar la seña pasa a Confirmada.
2. **Profesor superpuesto.** Recorrido → «Abrir el caso». Profesor B dicta Avanzado de 21 a 22:30 en Cancha 2; la particular de las 22 en Cancha 4 se rechaza y dice por qué.
3. **Mantenimiento vencido.** Segundo caso: Cancha 1 está cerca de su umbral y un alquiler anterior la hace llegar. La particular de las 19 se rechaza.
4. **Torneo que desplaza.** Propuestas → «Relámpago mixto». Compará la agenda vigente con la propuesta y mirá a quién desplaza. Con dirección, aplicala.
5. **Excepciones.** Cada alquiler desplazado aparece con horarios que cumplen todas las reglas y un aviso listo para WhatsApp.
6. **Profesor.** Ingresá como `profesor.b`, marcá asistencia y descargá la semana en `.ics`.
7. **Mover arrastrando.** Con dirección, arrastrá un alquiler futuro a otra cancha: en verde si parece libre, en amarillo si choca. Elegí el motivo y confirmá. Con recepción, el mismo gesto crea una propuesta.
8. **Jugador, desde el celular.** Ingresá como `jugador1`, reservá, compartí la invitación y cancelá.
9. **Liquidación.** Con dirección, abrí el mes anterior, revisá los bloques de un profesor, exportá el CSV y cerrá el mes. Después creá un ajuste: el cierre no cambia.
10. **Corte de conexión.** En Recorrido, elegí un corte y guardá cualquier formulario. Los datos siguen ahí y al reintentar se guarda una sola vez.

## Qué puede hacer cada rol

La lectura la filtra RLS por fila. **Nadie escribe directo en las tablas**, tampoco dirección: toda escritura pasa por `padel_comando`, que revisa el rol en `padel_permisos`.

| Datos | Visitante | Jugador | Profesor | Recepción | Dirección |
|---|---|---|---|---|---|
| Disponibilidad, sin nombres | Lee | Lee | Lee | Lee | Lee |
| Bloques | — | Lee los suyos · crea y cancela alquileres propios | Lee los suyos | Lee todo · crea, cancela, cobra seña, marca Jugada o Ausente | Ídem recepción |
| Grupos e inscripciones | Lee grupos y cupos | Lee las suyas · se anota y se da de baja | Lee sus alumnos · marca asistencia | Lee y gestiona | Lee y gestiona |
| Torneos y parejas | — | — | — | Lee, carga e inscribe | Lee, carga e inscribe |
| Propuestas | — | — | — | Lee, simula y crea | Ídem · aplica y rechaza |
| Excepciones | — | — | — | Lee | Lee, resuelve y descarta |
| Avisos | — | Lee los suyos | Lee los suyos | Lee y marca enviados | Lee y marca enviados |
| Canchas y mantenimiento | — | Nombre y estado | Lee canchas | Lee · registra tareas | Ídem · edita umbral y estado |
| Fichas y ausencias | — | — | La suya | Lee, sin tarifas | Lee y edita |
| Tarifas, ingresos, métricas | — | — | — | — | Lee · edita tarifas |
| Liquidación y ajustes | — | — | — | — | Lee, cierra y ajusta |
| Configuración y bitácora | — | Precios vigentes | Precios vigentes | Precios vigentes | Lee y edita configuración · lee bitácora |

**Comprobarlo con dos jugadores.** Ingresá con `jugador1` en una ventana y `jugador2` en otra privada: cada una ve solo sus reservas. Para probarlo contra la API, `npm run test:remoto` ingresa con las dos cuentas, pide el id de una reserva ajena, intenta modificar tablas y hace que las dos pidan el mismo turno a la vez.

## Dónde se cambia cada regla

| Qué | Dónde |
|---|---|
| Precios de alquiler, cuotas, precio de la particular | Ajustes, o `padel_precios`, `padel_niveles` y `padel_config` |
| Horario, comienzo del pico, seña, redondeo, plazo de cancelación, adicional de torneo, horas seguidas | Ajustes, o `padel_config` |
| Tarifa por hora, máximo diario, descanso, niveles y sectores | Personal, en la ficha |
| Umbral de horas de cada cancha | Canchas → Editar ficha |
| Frecuencia y duración de las tareas de mantenimiento | `padel_tareas` |
| Orden de prioridades | `padel_prioridades` |
| Qué rol ejecuta cada operación | `padel_permisos` |
| Cambios de estado permitidos | `padel_transiciones` |

Los cambios rigen para lo nuevo. Un bloque conserva el precio con el que se reservó y una hora dictada conserva su tarifa.

## La operación indivisible

`padel_comando(id, tipo, revisión, datos)` es la única puerta de escritura:

- **Todo o nada.** Cancha, profesor, precio, cupo, evento e historial se guardan en la misma transacción. Un rechazo deshace todo y solo deja el motivo en la bitácora.
- **Repetir es seguro.** Cada envío lleva un id. Si se corta la conexión, el reintento usa el mismo y la base devuelve el primer resultado. El mismo id con otros datos se rechaza.
- **Dos personas a la vez.** Los comandos se atienden de a uno. El segundo valida sobre lo que dejó el primero. Además, dos restricciones de Postgres impiden superponer una cancha o una persona aunque alguien escriba por fuera del motor.
- **Pantalla desactualizada.** Editar algo que otro cambió se rechaza y ofrece actualizar, sin borrar lo escrito en el formulario.

El detalle está en [docs/dominio.md](docs/dominio.md#pádel-con-profesor-y-cancha-conjuntamente).

## Conciliación manual

Con los datos cargados el 22/12/2026. Si los restaurás otro día cambian las fechas y los números de bloque, y la cuenta se arma igual.

**Un alquiler, bloque N.º 350.** Lunes 21/12 de 18 a 19:30 en Cancha 4, cuatro jugadores.

| Paso | Cuenta | Resultado |
|---|---|---|
| Precio | Pádel, 90 min, empieza a las 18: franja pico | $2.200 |
| Por jugador | 2.200 ÷ 4 = 550, ya múltiplo de 10 | $550 |
| Seña | 30 % de 2.200 | $660 |
| Al marcar Jugada | 550 × 4 − 660 | $1.540 |
| Ingreso total | 660 + 1.540 | $2.200 |
| Uso de la cancha | 90 min | 1,5 h |

**Un profesor, liquidación de noviembre de 2026, Profesor B** ($650 por hora).

| Concepto | Cuenta | Importe |
|---|---|---|
| Avanzado, 8 clases de 90 min | 12 h × 650 | $7.800 |
| Torneo, 3 turnos de 3 h | 9 h × 650 × 1,20 | $7.020 |
| **Total** | 21 h | **$14.820** |

Coincide con la pantalla Liquidación, con la lista de bloques que abre su nombre y con el CSV.

## Decisiones de diseño

- **Un pizarrón con imanes.** La grilla copia el pizarrón de recepción: una columna por cancha, un color por actividad y siempre el texto al lado del color.
- **El verde es lo libre y lo que avanza; el amarillo, los torneos y lo que está en conflicto.** Ningún otro elemento usa esos colores.
- **La semana abre en el día de hoy.** En el celular abre la vista por día.
- **Arrastrar es un atajo, no el único camino.** Con mouse, un bloque se arrastra a otro horario o cancha y un espacio libre se arrastra para elegir la duración. Con teclado o con el dedo se llega a lo mismo desde «Proponer cambio» y «Nuevo bloque». Soltar no cambia la agenda: abre una confirmación con el motivo y pasa por los mismos comandos.
- **El motivo del rechazo se ve antes de confirmar.** El formulario consulta la base mientras se completa y dice con qué bloque choca.

## Cómo se leyó el encargo

Donde el texto admitía más de una lectura, se eligió una y quedó en un solo lugar para poder cambiarla:

- **Ausente también suma horas de uso**, retiene la seña y libera la franja. Se apaga en Ajustes con «Si un alquiler Ausente también suma horas de uso».
- **Cargar un torneo crea una propuesta.** El desplazamiento ocurre cuando dirección la aplica, después de ver a quién afecta.
- **Las excepciones las resuelve el rol dirección.** Coordinación es una segunda cuenta con ese rol. Mientras un bloque está en la bandeja, recepción no puede cancelarlo ni cambiarle el profesor; el jugador sí puede retirar su propia reserva.
- **El umbral de horas bloquea la cancha; las tareas por días solo avisan** cuando se vencen.
- **Una clase la cierra recepción o dirección, o queda Dictada al guardar la asistencia** después de su hora de fin. El profesor lee sus bloques y marca asistencia, nada más.
- **La franja la define la hora de inicio**: un alquiler de 16:30 es valle completo.
- **La cuota mensual se devenga una vez por alumno**, con la primera clase dictada del mes.
- **La escuela del sábado de 9 a 12 no se mueve, no se cancela ni se desplaza.** Sí se le puede cambiar el profesor.

## Qué está simulado y qué no

| Real | Simulado o fuera de alcance |
|---|---|
| Cuentas, sesiones y permisos con Supabase Auth y RLS | Los datos: son sintéticos y las personas son alias |
| Reglas, transacciones, historial y liquidación en Postgres | Los pagos: «Registrar seña» anota que se cobró, no cobra |
| Enlace a WhatsApp con el texto listo y archivo `.ics` | Los envíos: el mensaje lo manda la persona desde su WhatsApp |
| Registro de jugadores nuevos | La confirmación por correo: la cuenta queda activa sin enviar nada |
| El reintento después de un corte | El corte del Recorrido, que se provoca a propósito desde un botón |

## Limitaciones

- Los comandos se procesan de a uno. Para un club alcanza; varias sedes con mucha carga pedirían un bloqueo por sede.
- La grilla se actualiza cada minuto y al volver a la pestaña, no en vivo; las demás pantallas, al operar o al entrar. Si otra persona cambió algo, la base lo detecta al guardar.
- Los aranceles de torneo no estaban definidos: el panel dice «Sin arancel definido» y no inventa un importe.
- Un proyecto gratis de Supabase se pausa tras una semana sin uso y se reactiva desde su panel.
- No hay recuperación de contraseña porque la app no envía correos.

## Pruebas

```bash
npm test              # cálculo, emisor de comandos, CSV e .ics
npm run test:db       # reglas, permisos y concurrencia sobre un Postgres local
npm run test:remoto   # dos jugadores y demás roles contra Supabase, con las claves de .env
```

`test:db` usa `postgres://postgres:postgres@localhost:5432/postgres` (se cambia con `DATABASE_URL`), crea la base `padel_pruebas` y ejecuta los mismos archivos de `supabase/`. `test:remoto` restaura los datos de ejemplo al empezar y al terminar. Los resultados están en [docs/pruebas.md](docs/pruebas.md).

## Estructura

```
src/dominio/     cálculos puros: fechas, precios, liquidación, CSV, .ics
src/lib/         conexión, sesión, envío de comandos
src/pantallas/   una por sección
src/ui/          pizarrón, formularios, avisos
supabase/        toda la base, en orden de ejecución
tests/           dominio, base local y Supabase
```

Tipografías Montserrat y Nunito Sans (licencia OFL), íconos Lucide (ISC). El logotipo y los dibujos de cancha se hicieron para esta demo.
