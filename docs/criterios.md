# Los 18 criterios, uno por uno

Qué se comprobó, dónde está la prueba y cómo repetirlo a mano. Las cuentas están en el [README](../README.md#cuentas-de-prueba).

| Archivo | Se corre con |
|---|---|
| `tests/db/*.test.ts` | `npm run test:db` |
| `tests/remoto/supabase.test.ts` | `npm run test:remoto`, contra el proyecto de Supabase |
| `tests/dominio/dominio.test.ts` | `npm test` |

| # | Criterio | Prueba automática | Cómo verlo en la app |
|---|---|---|---|
| 1 | Un jugador solo lee sus reservas, por consulta directa | `supabase.test.ts`: cada jugador pide todas las filas y después el id de una ajena. `permisos.test.ts`: cada tabla con cada rol. `segunda-revision.test.ts`: tampoco mueve una ajena mandando su id en un alta | `jugador1` y `jugador2` en dos ventanas |
| 2 | Superposición con igual o mayor prioridad, y con cuál choca | `reglas.test.ts`: «Cancha 4 ya está tomada por Alquiler de 10 a 11:30» | Grilla → Nuevo bloque sobre uno existente |
| 3 | Profesor con nivel y sector habilitados, nunca en dos bloques | `reglas.test.ts`: nivel, sector, puesto. `bordes.test.ts`: tampoco se le puede quitar un nivel que tiene agendado | Nuevo bloque → Clase particular: cada profesor dice por qué no puede |
| 4 | Horas máximas por día y descanso | `reglas.test.ts`: 7 h y 3 h seguidas. `bordes.test.ts`: una pausa corta no cuenta como descanso | Personal → ficha → horas y descanso |
| 5 | El torneo desplaza con aviso y no toca la escuela | `reglas.test.ts`: dos desplazados con aviso, la escuela queda idéntica y un torneo encima de ella se rechaza | Propuestas → Relámpago mixto → Aplicar. Después, Excepciones → Avisos |
| 6 | Cancha en el umbral no acepta bloques | `reglas.test.ts`: rechaza, se registra la tarea, acepta. `bordes.test.ts`: un mantenimiento sin registrar no la libera | Pickleball 2, en Canchas |
| 7 | Precio y división de los tres alquileres de control | `reglas.test.ts` y `dominio.test.ts`: $550, $540 y $280 por jugador | Recorrido de prueba |
| 8 | Cupo, lista de espera y subida | `reglas.test.ts`: también con dos sesiones por el último lugar | Clases → Iniciación adultos → Dar de baja |
| 9 | Jugado suma uso; Ausente cobra la seña y libera | `reglas.test.ts`: suma 1,5 h; retiene $480 y la franja se vuelve a reservar | Un alquiler ya empezado en la grilla |
| 10 | Liquidación mensual y mes en solo lectura | `reglas.test.ts`: el cierre es igual a la suma de sus bloques y después rechaza cambios | Liquidación → Cerrar mes |
| 11 | Caso de aceptación | `reserva-conjunta.test.ts`: los dos rechazos | Recorrido → los dos primeros casos |
| 12 | Última combinación de cancha y profesor | `reserva-conjunta.test.ts`: dos sesiones a la vez y veinte a la vez dejan un bloque, sin clase huérfana | Dos ventanas con el mismo formulario |
| 13 | Mismo id, un solo efecto | `reserva-conjunta.test.ts` y `supabase.test.ts` | Recorrido → Cortar después de confirmar, y reintentar |
| 14 | Revisión desactualizada conserva todo y dice qué falló | `reserva-conjunta.test.ts`, `reglas.test.ts`: la huella de todas las tablas no cambia | Dos ventanas sobre el mismo bloque |
| 15 | Concurrencia y vuelta atrás | `reserva-conjunta.test.ts`: error provocado después de la primera escritura | Solo automática. `azar.test.ts`: 900 operaciones al azar, con once reglas y el descanso controlados después de cada una |
| 16 | Historial, valores aplicados y ajuste vinculado | `reglas.test.ts`: un cambio de precio no toca lo reservado, el ajuste no reescribe el cierre. `bordes.test.ts`: la corrección guarda cómo estaba | Historial en cada ficha; Liquidación → Crear ajuste |
| 17 | Resúmenes y exportaciones concilian, sin 0 % inventado | `reglas.test.ts`: ocupación e ingresos contra sus registros. `dominio.test.ts`: el CSV suma lo mismo que la pantalla | Panel en una semana de 2025: «Esa semana no tiene actividad» |
| 18 | Repositorio, README, SQL, `.env.example` y URL | GitHub Actions corre las pruebas en cada push | Este repositorio |
