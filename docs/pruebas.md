# Pruebas y resultados observados

Corridas el 22 y el 23/12/2026. Acá figura solo lo que se ejecutó.

| Prueba | Dónde corrió | Resultado |
|---|---|---|
| `npm run tipos` | Local y GitHub Actions | 0 errores |
| `npm test` | Local y GitHub Actions | 14 de 14 |
| `npm run test:db` | GitHub Actions, Postgres 17, con el mismo SQL que Supabase | 85 de 85 |
| `npm run test:remoto` con `PROBAR_ALTA=1` | Proyecto real de Supabase | 10 de 10. Las nueve primeras se repitieron después de la última actualización de la base; la del alta de cuenta, que no cambió, no |

En cada push, GitHub Actions repite las tres primeras.

## Qué cubre la base local

| Tema | Comprobación |
|---|---|
| Reserva conjunta | Dos sesiones piden a la vez la última cancha con el último profesor: una confirma y la otra no deja nada. Veinte pedidos simultáneos dejan un solo bloque |
| Restricciones | Una clase sin profesor o una superposición no entran ni escribiendo en la tabla como administrador |
| Repetición | Mismo id y mismos datos, un efecto. Mismo id y otros datos, rechazo. Otra persona no recupera un resultado ajeno |
| Vuelta atrás | Un error provocado después de la primera escritura revierte bloque, historial y comando. Un torneo que falla a mitad de camino no desplaza a nadie |
| Revisión | Dos sesiones confirman la misma: una aplica y la otra recibe el conflicto |
| Casos del encargo | Profesor B a las 22 en Cancha 4, superpuesto. Particular a las 19 en Cancha 1, mantenimiento vencido |
| Reglas | Prioridad, horario, escuela del sábado, nivel, sector, descanso, 7 horas diarias, ausencias, cupo y espera, umbral |
| Dinero | Los tres alquileres de control, seña según anticipación, adicional de torneo, cierre de mes y ajustes, métricas contra movimientos |
| Permisos | Cada operación con cada rol, lectura por fila, escritura directa negada a todos |
| Bordes | Mantenimiento agendado que nadie registró, alquiler de pádel llevado a pickleball, prioridad de torneo colada en una propuesta común, nivel quitado a un profesor con clases, pausas más cortas que el descanso, ausencia anulada, cancha cerrada y reabierta, mes con desplazados sin resolver |
| Datos de ejemplo | Cumplen las reglas en distintas fechas de carga |

Las pruebas usan un reloj fijo, martes 29/12/2026 a las 15:20 de Montevideo.

## Qué cubre Supabase real

Con la clave pública, como el navegador, y las cuentas de prueba:

1. Cada jugador lee solo sus reservas, también si pide el id de una ajena.
2. Modificar o borrar tablas por la API devuelve el error 42501.
3. Un jugador no puede cancelar la reserva de otro.
4. Los dos piden el mismo turno a la vez y queda una sola reserva.
5. Repetir un comando no reserva dos veces.
6. Recepción no lee tarifas ni la liquidación.
7. Un profesor lee solo sus bloques.
8. Un visitante ve la disponibilidad sin nombres y ninguna tabla.
9. El registro rechaza un correo inválido y señala el campo.
10. El registro crea un jugador aunque el pedido diga «dirección».

## Recorrido por la interfaz

Con un navegador automatizado, sobre una base local:

- Las 20 pantallas a 1366 y a 360 px de ancho: sin desplazamiento horizontal de la página ni errores de consola.
- Rechazo por profesor superpuesto y por mantenimiento, con el formulario intacto.
- Corte antes de enviar y corte después de confirmar: aviso visible, datos intactos y una sola reserva al reintentar.
- Seña, torneo, aplicar una propuesta con dos desplazados, resolver una excepción, marcar un aviso, exportar el CSV, cerrar el mes, aplicar un ajuste, registrar un mantenimiento, cargar una ausencia y cambiar un precio.
- Arrastrar un alquiler a otra cancha y confirmar, cancelar el arrastre con Escape, intentar llevarlo a una cancha de otro deporte, elegir la duración sobre un espacio libre, buscar y resaltar por actividad. Con recepción, el arrastre termina en una propuesta.
- Borrador de un bloque recuperado al recargar la página y descartado con su botón. Segunda versión de una propuesta.
- Jugador: reservar, cancelar y entrar en lista de espera. Profesor: `.ics` y asistencia.

Sobre Supabase real se abrieron panel, excepciones, reservas de un jugador y semana de un profesor, sin errores de consola.
