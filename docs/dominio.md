# Especificación de dominio

## Unidades

| Dato | Unidad |
|---|---|
| Dinero | Pesos uruguayos. Precios y señas enteros; liquidación con dos decimales |
| Horario | Hora local de Montevideo, sin zona. Los bloques empiezan y terminan en múltiplos de 30 minutos |
| Intervalos | Incluyen el inicio y no el final: un bloque que termina a las 19 no choca con otro que empieza a las 19 |
| Uso de cancha y horas de profesor | Horas decimales: 90 min = 1,5 h |
| Semana | De lunes a domingo |
| Período | `AAAA-MM`, según el inicio del bloque |

## Entidades

| Entidad | Tabla | Relaciones |
|---|---|---|
| Cancha | `padel_canchas` | Pertenece a un sector (A, B o C). Tiene deporte, umbral y estado |
| Bloque | `padel_bloques` | Ocupa una cancha. Según el tipo lleva profesor, grupo, torneo, tarea o jugador |
| Personal | `padel_personal` | Niveles y sectores habilitados, tarifa, ausencias |
| Jugador | `padel_jugadores` | Puede tener cuenta. Reserva y se inscribe |
| Grupo | `padel_grupos` | Nivel, profesor, cancha, días y cupo. Genera bloques semanales |
| Inscripción | `padel_inscripciones` | Jugador en un grupo: Inscripto, En espera o Baja |
| Torneo y pareja | `padel_torneos`, `padel_parejas` | Un torneo ocupa bloques. Cupo de parejas por categoría |
| Propuesta | `padel_planes`, `padel_plan_cambios` | Bloques a crear o mover. Se simula y se aplica entera |
| Excepción | `padel_excepciones` | Bloque, cancha o grupo afectado, causa y decisión |
| Aviso | `padel_avisos` | Texto para un jugador o profesor |
| Movimientos | `padel_uso`, `padel_ingresos`, `padel_horas` | Solo se agregan. De acá salen el contador de uso, los ingresos y la liquidación |
| Cierre y ajuste | `padel_liquidaciones`, `padel_ajustes` | Un cierre por mes. Los ajustes se vinculan y no lo modifican |
| Comando y evento | `padel_comandos`, `padel_eventos` | Cada operación pedida y cada cambio que produjo, con antes, después, motivo, autor y hora |

## Actividades y prioridad

| Prioridad | Actividad | Duración | Profesor |
|---|---|---|---|
| 1 | Torneo | Turnos de hasta 3 h | Opcional |
| 2 | Escuela de menores | 60 min | Obligatorio |
| 3 | Clase grupal | 60 min; Avanzado, 90 | Obligatorio |
| 4 | Clase particular | 60 min | Obligatorio |
| 5 | Alquiler | 60 o 90 min; pickleball, 60 | No lleva |
| 6 | Mantenimiento | La de la tarea | Personal de cancha |

Un bloque de más prioridad puede desplazar a uno de menos, solo a través de una propuesta que aplica dirección. A igual prioridad gana el que ya estaba. Dos excepciones: el mantenimiento vencido bloquea la cancha para todos, y la escuela del sábado de 9 a 12 en el Sector A no se desplaza nunca.

## Estados

| Actividad | Desde | Hacia | Qué lo provoca | Efecto |
|---|---|---|---|---|
| Alquiler | — | Pendiente | Reservar | Ocupa la cancha |
| Alquiler | Pendiente | Confirmada | Registrar seña | Ingresa la seña |
| Alquiler | Confirmada | Jugada | Marcar Jugada, al terminar | Ingresa el saldo y suma uso |
| Alquiler | Confirmada | Ausente | Marcar Ausente, desde el inicio | Retiene la seña, suma uso y libera la franja |
| Alquiler | Pendiente, Confirmada, Desplazada | Cancelada | Cancelar | Libera. Con más de 12 h devuelve la seña |
| Clase, particular | — | Confirmada | Crear | Ocupa cancha y profesor |
| Clase, escuela, particular | Confirmada | Dictada | Cerrar, o marcar asistencia al terminar | Suma uso y horas del profesor. Devenga la cuota o el precio |
| Clase, particular | Confirmada, Desplazada | Cancelada | Cancelar | Libera |
| Torneo | Confirmada | Jugada | Cerrar, al terminar | Suma uso y horas con adicional |
| Torneo | Confirmada | Cancelada | Cancelar | Libera |
| Mantenimiento | Confirmada | Realizada | Cerrar | Registra la tarea |
| Mantenimiento | Confirmada, Desplazada | Cancelada | Cancelar | Libera |
| Todas menos torneo y escuela del sábado | Pendiente, Confirmada | Desplazada | Aplicar una propuesta | Libera, avisa y abre una excepción |
| Las desplazadas | Desplazada | El estado que tenía | Resolver la excepción | Ocupa el nuevo lugar |

Jugada, Dictada, Realizada, Ausente y Cancelada son finales. Las transiciones están en `padel_transiciones` y se validan en la base.

Otros ciclos:

- **Propuesta:** Pendiente → Aplicada, Rechazada o Reemplazada por otra versión.
- **Excepción:** Abierta → Resuelta o Descartada. También se resuelve sola, con su evento, cuando la causa desaparece: se registra el mantenimiento o se sube el umbral, el bloque termina, se archiva el grupo, se anula la ausencia, reabre la cancha o se vacía la lista de espera.
- **Ajuste:** Pendiente → Aplicado o Rechazado.
- **Cancha:** Habilitada ↔ En mantenimiento, según el umbral. Dirección puede marcarla Cerrada.

## Reglas de una reserva

**Cancha**

1. No se superpone con otro bloque que ocupa.
2. Está dentro del horario, de 8 a 24, y en múltiplos de 30 minutos.
3. No está Cerrada ni con el umbral vencido. Se cuentan también los bloques agendados antes del que se pide: si la harán llegar al umbral, se rechaza desde ese momento. Un mantenimiento agendado reinicia la cuenta de ahí en adelante, salvo que su hora haya pasado sin que nadie lo registre.
4. El Sector A, los sábados de 9 a 12, es de la escuela.
5. El deporte de la cancha coincide con el del nivel. Un alquiler que se mueve sigue en una cancha del mismo deporte, porque conserva su precio.

**Profesor**

1. No tiene otro bloque a esa hora, en ninguna cancha.
2. Tiene habilitados el nivel y el sector. No se le pueden quitar mientras tenga bloques agendados que los necesiten.
3. No está ausente ese día.
4. No supera sus horas por día (7 al inicio).
5. No pasa de 3 horas seguidas sin su descanso (30 minutos al inicio). Dos bloques separados por menos que el descanso cuentan como seguidos.

**Cupo.** La inscripción número cupo + 1 entra En espera. Al darse alguien de baja sube la primera persona de la lista y recibe un aviso.

## Cálculos

| Qué | Fórmula |
|---|---|
| Franja | Pico si empieza sábado, domingo o desde las 17. Valle, el resto |
| Precio de alquiler | Tabla por deporte, duración y franja |
| Por jugador | Precio ÷ jugadores, redondeado hacia arriba a múltiplos de 10 |
| Diferencia de redondeo | Por jugador × jugadores − precio. Queda a favor del club |
| Seña | 30 % del precio |
| Saldo al jugar | Por jugador × jugadores − seña |
| Uso de cancha | Saldo inicial + horas de bloques cerrados − reinicios por mantenimiento |
| Importe de profesor | Horas × tarifa × (1 + 20 % si es torneo) |
| Ocupación | Horas ocupadas ÷ horas abiertas, por cancha y franja. Si la semana no tiene bloques dice «Sin datos», no 0 % |
| Ingresos de la semana | Suma de movimientos con fecha en la semana, por tipo |

Tres alquileres de control:

| Precio | Jugadores | Por jugador | A favor del club | Seña |
|---|---|---|---|---|
| $2.200 | 4 | $550 | $0 | $660 |
| $1.600 | 3 | $540 | $20 | $480 |
| $1.100 | 4 | $280 | $20 | $330 |

## Pádel con profesor y cancha conjuntamente

**El problema.** Una clase necesita dos recursos a la vez. Si se reservan por separado, dos recepcionistas pueden quedarse una con la cancha y otra con el profesor, o puede quedar una cancha tomada sin nadie que dicte.

**La solución.** `padel_comando` hace todo en una transacción:

1. Identifica a la persona por su sesión y revisa que su rol pueda ejecutar esa operación.
2. Toma el turno: bloquea la fila de `padel_agenda`. Si otra operación está en curso, espera.
3. Busca el id del comando. Si ya se aplicó con los mismos datos, devuelve aquel resultado y termina.
4. Compara la revisión que vio la pantalla con la actual, si se está editando algo.
5. Valida las reglas de cancha y de profesor sobre el estado de ese momento.
6. Guarda el bloque, con cancha y profesor en la misma fila, el historial y los movimientos.
7. Si algo falla en cualquier paso, deshace todo lo anterior y guarda solo el rechazo con su motivo.

**Qué lo respalda si el motor fallara.** `cancha_sin_superposicion` y `personal_sin_superposicion` son restricciones de exclusión de Postgres sobre el intervalo. `clase_con_profesor` impide guardar una clase sin quien la dicte. Rigen también para quien escriba en la tabla como administrador.

**Si se repite.** El mismo id con los mismos datos da un solo efecto. Con otros datos, `COMANDO_REUTILIZADO` y ninguna escritura.

**Si dos piden lo mismo.** Entra el primero. El segundo recibe con qué bloque choca y nada queda a medias.

**Cómo se aplica una propuesta.** Primero se liberan los bloques que se mueven y después se ubican todos, así dos bloques pueden intercambiar lugares. Simular ejecuta exactamente ese mismo código y lo deshace: lo que muestra la comparación es lo que va a pasar. Si la agenda cambió desde la simulación, aplicar se rechaza y pide simular de nuevo.

## Seguridad

- RLS está activa en todas las tablas y solo hay políticas de lectura. Los roles de la API no tienen permiso de escritura.
- Un alta genera siempre su propio id: el que venga en el pedido se ignora, así no puede apuntar a un bloque ajeno.
- Quien cubre una clase ve la lista de ese grupo, aunque el grupo sea de otro profesor.
- El rol se lee de `padel_perfiles`, nunca de lo que envía el navegador.
- Las funciones públicas son `security definer` con esquema de búsqueda fijo y verifican el rol al entrar. El asesor de Supabase las señala por ser ejecutables con sesión: es a propósito, son la única puerta.
- Las funciones internas viven en el esquema `padel`, que la API no expone.
- Un visitante solo puede consultar catálogo, disponibilidad y cupos. Ninguno trae nombres de jugadores.
- El registro público crea siempre un jugador, aunque el pedido diga otro rol, y tiene un tope de altas por hora.
