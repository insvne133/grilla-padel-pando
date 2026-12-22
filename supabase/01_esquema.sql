-- Pando Padel Club · 01 · Esquema
-- Todas las tablas llevan el prefijo padel_ y viven en public (expuestas por la API, con RLS).
-- Las funciones internas viven en el esquema padel, que la API no expone.
-- Fechas y horas: "timestamp" en hora local de Montevideo. Duraciones en horas. Importes en pesos uruguayos.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists padel;

-- ───────────── Configuración (dato editable) ─────────────

create table public.padel_config (
  clave text primary key,
  valor numeric not null,
  unidad text not null,
  descripcion text not null,
  minimo numeric not null default 0,
  maximo numeric not null default 1000,
  revision int not null default 1,
  check (valor between minimo and maximo)
);

create table public.padel_prioridades (
  tipo text primary key,
  prioridad int not null unique,
  nombre text not null
);

create table public.padel_precios (
  deporte text not null check (deporte in ('padel','pickleball')),
  duracion int not null check (duracion in (60, 90)),
  franja text not null check (franja in ('valle','pico')),
  precio int not null check (precio > 0),
  revision int not null default 1,
  primary key (deporte, duracion, franja)
);

create table public.padel_niveles (
  id text primary key,
  nombre text not null,
  tipo text not null check (tipo in ('clase','escuela')),
  deporte text not null check (deporte in ('padel','pickleball')),
  duracion int not null check (duracion in (60, 90)),
  cupo int not null check (cupo > 0),
  cuota int not null check (cuota > 0),
  orden int not null,
  revision int not null default 1
);

create table public.padel_tareas (
  id text primary key,
  nombre text not null,
  deporte text check (deporte in ('padel','pickleball')),  -- null: todas las canchas
  frecuencia_horas int,
  frecuencia_dias int,
  reinicia_uso boolean not null,
  duracion int not null default 60,
  check (num_nonnulls(frecuencia_horas, frecuencia_dias) = 1)
);

-- Tabla de transiciones válidas. El motor no acepta ninguna que no esté acá.
create table public.padel_transiciones (
  tipo text not null references public.padel_prioridades(tipo),
  desde text not null,
  hacia text not null,
  comando text not null,
  primary key (tipo, desde, hacia)
);

-- Qué rol puede pedir cada comando.
create table public.padel_permisos (
  comando text not null,
  rol text not null check (rol in ('direccion','recepcion','profesor','jugador')),
  primary key (comando, rol)
);

-- ───────────── Personas ─────────────

create table public.padel_perfiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rol text not null check (rol in ('direccion','recepcion','profesor','jugador')),
  nombre text not null check (length(nombre) between 2 and 60),
  creado_en timestamptz not null default now()
);

create table public.padel_personal (
  id text primary key,
  nombre text not null unique check (length(nombre) between 2 and 60),
  puesto text not null check (puesto in ('profesor','cancha')),
  horas_max_dia numeric(4,1) not null default 7 check (horas_max_dia between 1 and 16),
  descanso_min int not null default 30 check (descanso_min between 0 and 240),
  user_id uuid unique references auth.users(id) on delete set null,
  archivado boolean not null default false,
  revision int not null default 1
);

-- Separada de la ficha para que recepción no pueda leerla.
create table public.padel_tarifas (
  personal_id text primary key references public.padel_personal(id),
  tarifa_hora numeric(8,2) not null check (tarifa_hora > 0)
);

create table public.padel_sectores (id text primary key, nombre text not null);

create table public.padel_personal_niveles (
  personal_id text references public.padel_personal(id),
  nivel_id text references public.padel_niveles(id),
  primary key (personal_id, nivel_id)
);
create table public.padel_personal_sectores (
  personal_id text references public.padel_personal(id),
  sector_id text references public.padel_sectores(id),
  primary key (personal_id, sector_id)
);

create table public.padel_ausencias (
  id uuid primary key default gen_random_uuid(),
  personal_id text not null references public.padel_personal(id),
  desde date not null,
  hasta date not null,
  motivo text not null check (length(motivo) >= 3),
  anulada boolean not null default false,
  check (hasta >= desde)
);

create table public.padel_jugadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(nombre) between 2 and 60),
  user_id uuid unique references auth.users(id) on delete set null,
  archivado boolean not null default false,
  revision int not null default 1
);

-- ───────────── Canchas ─────────────

create table public.padel_canchas (
  id text primary key,
  nombre text not null unique,
  deporte text not null check (deporte in ('padel','pickleball')),
  sector_id text not null references public.padel_sectores(id),
  umbral_horas numeric(6,1) not null check (umbral_horas > 0),
  estado text not null default 'Habilitada' check (estado in ('Habilitada','En mantenimiento','Cerrada')),
  orden int not null,
  revision int not null default 1
);

-- ───────────── Grupos, torneos y bloques ─────────────

create table public.padel_grupos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  nivel_id text not null references public.padel_niveles(id),
  personal_id text not null references public.padel_personal(id),
  cancha_id text not null references public.padel_canchas(id),
  dias int[] not null check (cardinality(dias) between 1 and 7),  -- 1 lunes … 7 domingo
  hora time not null,
  cupo int not null check (cupo > 0),
  archivado boolean not null default false,
  revision int not null default 1
);

create table public.padel_torneos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(nombre) between 3 and 80),
  estado text not null default 'Propuesto' check (estado in ('Propuesto','Programado','Rechazado')),
  canchas text[] not null,
  ventanas jsonb not null,           -- [{fecha, desde, hasta}]
  cupo_parejas int not null default 12 check (cupo_parejas > 0),
  categorias text[] not null check (cardinality(categorias) > 0),
  creado_por uuid,
  revision int not null default 1
);

create table public.padel_parejas (
  id uuid primary key default gen_random_uuid(),
  torneo_id uuid not null references public.padel_torneos(id),
  categoria text not null check (categoria in ('Mixta','Femenina','Masculina','Menores')),
  nombre text not null check (length(nombre) between 3 and 80),
  estado text not null default 'Inscripta' check (estado in ('Inscripta','Baja'))
);

create table public.padel_bloques (
  id uuid primary key default gen_random_uuid(),
  numero int generated by default as identity unique,
  tipo text not null references public.padel_prioridades(tipo),
  cancha_id text not null references public.padel_canchas(id),
  personal_id text references public.padel_personal(id),
  nivel_id text references public.padel_niveles(id),
  grupo_id uuid references public.padel_grupos(id),
  torneo_id uuid references public.padel_torneos(id),
  tarea_id text references public.padel_tareas(id),
  jugador_id uuid references public.padel_jugadores(id),
  jugadores int,
  inicio timestamp not null,
  fin timestamp not null,
  estado text not null check (estado in
    ('Pendiente','Confirmada','Jugada','Ausente','Cancelada','Desplazada','Dictada','Realizada')),
  estado_previo text,                 -- con qué estado vuelve una Desplazada al reubicarse
  -- Instantánea histórica: se congela al crear y no se recalcula si cambia la configuración.
  franja text check (franja in ('valle','pico')),
  precio int,
  precio_jugador int,
  sena int,
  nota text not null default '',
  creado_por uuid,
  creado_en timestamp not null,
  revision int not null default 1,
  ocupa boolean generated always as (estado in ('Pendiente','Confirmada','Jugada','Dictada','Realizada')) stored,
  rango tsrange generated always as (tsrange(inicio, fin)) stored,

  check (fin > inicio),
  -- Una clase sin profesor no puede existir ni siquiera por un instante.
  constraint clase_con_profesor check (tipo not in ('clase','escuela','particular') or personal_id is not null),
  constraint clase_con_grupo check (tipo not in ('clase','escuela') or (grupo_id is not null and nivel_id is not null)),
  constraint alquiler_completo check (tipo <> 'alquiler' or
    (jugador_id is not null and jugadores is not null and precio is not null and sena is not null)),
  constraint mantenimiento_con_tarea check (tipo <> 'mantenimiento' or (tarea_id is not null and personal_id is not null)),
  constraint torneo_identificado check (tipo <> 'torneo' or torneo_id is not null),

  -- Última defensa: aunque una regla del motor fallara, la base no guarda dos bloques superpuestos.
  constraint cancha_sin_superposicion exclude using gist (cancha_id with =, rango with &&) where (ocupa),
  constraint personal_sin_superposicion exclude using gist (personal_id with =, rango with &&) where (ocupa and personal_id is not null)
);
create index on public.padel_bloques (inicio);
create index on public.padel_bloques (jugador_id);
create index on public.padel_bloques (personal_id, inicio);
create index on public.padel_bloques (grupo_id);

create table public.padel_inscripciones (
  id uuid primary key default gen_random_uuid(),
  orden bigint generated by default as identity,   -- turno en la lista de espera
  grupo_id uuid not null references public.padel_grupos(id),
  jugador_id uuid not null references public.padel_jugadores(id),
  estado text not null check (estado in ('Inscripto','En espera','Baja')),
  cuota int not null,                              -- congelada al inscribirse
  creado_en timestamp not null
);
create unique index padel_inscripcion_activa on public.padel_inscripciones (grupo_id, jugador_id) where (estado <> 'Baja');
create index on public.padel_inscripciones (jugador_id);

create table public.padel_asistencias (
  bloque_id uuid not null references public.padel_bloques(id),
  jugador_id uuid not null references public.padel_jugadores(id),
  presente boolean not null,
  primary key (bloque_id, jugador_id)
);

-- ───────────── Libros de movimientos (los totales se suman desde acá, no hay contadores) ─────────────

create table public.padel_uso (
  id bigint generated by default as identity primary key,
  cancha_id text not null references public.padel_canchas(id),
  tipo text not null check (tipo in ('inicial','uso','mantenimiento')),
  horas numeric(8,2) not null,      -- mantenimiento resta lo acumulado
  bloque_id uuid references public.padel_bloques(id),
  instante timestamp not null
);
create unique index padel_uso_una_vez on public.padel_uso (bloque_id) where (tipo = 'uso');
create index on public.padel_uso (cancha_id);

create table public.padel_mantenimientos (
  id uuid primary key default gen_random_uuid(),
  cancha_id text not null references public.padel_canchas(id),
  tarea_id text not null references public.padel_tareas(id),
  personal_id text not null references public.padel_personal(id),
  bloque_id uuid references public.padel_bloques(id),
  hecho_en timestamp not null,
  horas_previas numeric(8,2) not null
);

create table public.padel_ingresos (
  id bigint generated by default as identity primary key,
  fecha date not null,
  tipo text not null references public.padel_prioridades(tipo),
  concepto text not null check (concepto in ('seña','saldo','redondeo','devolución de seña','clase particular','cuota mensual')),
  importe int not null,
  cancha_id text not null references public.padel_canchas(id),
  bloque_id uuid not null references public.padel_bloques(id),
  inscripcion_id uuid references public.padel_inscripciones(id),
  periodo text not null
);
create unique index padel_ingreso_bloque on public.padel_ingresos (bloque_id, concepto) where (inscripcion_id is null);
create unique index padel_ingreso_cuota on public.padel_ingresos (inscripcion_id, periodo) where (inscripcion_id is not null);
create index on public.padel_ingresos (fecha);

create table public.padel_liquidaciones (
  periodo text primary key check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cerrado_en timestamp not null,
  cerrado_por uuid,
  horas numeric(8,2) not null,
  importe numeric(12,2) not null
);

-- Una fila por bloque dictado, con la tarifa vigente ese día.
create table public.padel_horas (
  bloque_id uuid primary key references public.padel_bloques(id),
  personal_id text not null references public.padel_personal(id),
  tipo text not null,
  periodo text not null,
  horas numeric(5,2) not null,
  tarifa numeric(8,2) not null,
  adicional_pct numeric(5,2) not null,
  importe numeric(10,2) not null
);
create index on public.padel_horas (periodo);

create table public.padel_ajustes (
  id uuid primary key default gen_random_uuid(),
  periodo text not null references public.padel_liquidaciones(periodo),
  personal_id text not null references public.padel_personal(id),
  bloque_id uuid references public.padel_bloques(id),
  horas numeric(5,2) not null default 0,
  importe numeric(10,2) not null check (importe <> 0),
  motivo text not null check (length(motivo) >= 10),
  estado text not null default 'Pendiente' check (estado in ('Pendiente','Aplicado','Rechazado')),
  creado_por uuid, creado_en timestamp not null,
  decidido_por uuid, decidido_en timestamp, decision text,
  revision int not null default 1
);

-- ───────────── Propuestas y excepciones ─────────────

create table public.padel_planes (
  id uuid primary key default gen_random_uuid(),
  codigo int not null,
  version int not null default 1,
  nombre text not null,
  origen text not null check (origen in ('torneo','reprogramacion','prioridad')),
  torneo_id uuid references public.padel_torneos(id),
  estado text not null default 'Pendiente' check (estado in ('Pendiente','Aplicada','Rechazada','Reemplazada')),
  fecha_base date not null,
  agenda_base int not null,          -- revisión de la agenda de la que partió
  motivo text not null check (length(motivo) >= 5),
  creado_por uuid, creado_en timestamp not null,
  decidido_por uuid, decidido_en timestamp, decision text,
  resultado jsonb,                   -- instantánea de lo aplicado
  revision int not null default 1,
  unique (codigo, version)
);

create table public.padel_plan_cambios (
  id bigint generated by default as identity primary key,
  plan_id uuid not null references public.padel_planes(id),
  operacion text not null check (operacion in ('crear','mover')),
  bloque_id uuid references public.padel_bloques(id),
  bloque_revision int,
  datos jsonb not null,
  check (operacion <> 'mover' or (bloque_id is not null and bloque_revision is not null))
);
create index on public.padel_plan_cambios (plan_id);

create table public.padel_excepciones (
  id uuid primary key default gen_random_uuid(),
  causa text not null check (causa in ('bloqueo','ausencia','mantenimiento','demanda')),
  descripcion text not null,
  bloque_id uuid references public.padel_bloques(id),
  cancha_id text references public.padel_canchas(id),
  grupo_id uuid references public.padel_grupos(id),
  estado text not null default 'Abierta' check (estado in ('Abierta','Resuelta','Descartada')),
  creado_en timestamp not null,
  resuelto_por uuid, resuelto_en timestamp, motivo text, cambios jsonb,
  revision int not null default 1
);
create unique index padel_excepcion_abierta on public.padel_excepciones
  (causa, coalesce(bloque_id::text, cancha_id, grupo_id::text)) where (estado = 'Abierta');

create table public.padel_avisos (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid references public.padel_jugadores(id),
  personal_id text references public.padel_personal(id),
  bloque_id uuid references public.padel_bloques(id),
  texto text not null,
  creado_en timestamp not null,
  avisado_en timestamp,
  avisado_por uuid,
  check (num_nonnulls(jugador_id, personal_id) = 1)
);
create index on public.padel_avisos (jugador_id);

-- ───────────── Trazabilidad ─────────────

-- Una sola fila. Cada comando la bloquea: así dos operaciones nunca validan sobre la misma foto.
create table public.padel_agenda (
  id int primary key default 1 check (id = 1),
  revision int not null default 0,
  sembrada_el date
);
insert into public.padel_agenda default values;

create table public.padel_comandos (
  id uuid primary key,
  tipo text not null,
  actor uuid not null,
  instante timestamp not null,
  revision_esperada int,
  datos jsonb not null,
  huella text not null,
  estado text not null check (estado in ('Aplicado','Rechazado')),
  resultado jsonb,
  entidad text,
  entidad_id text,
  agenda_revision int                 -- revisión que dejó la agenda; null si se rechazó
);
create index on public.padel_comandos (instante desc);

create table public.padel_eventos (
  id bigint generated by default as identity primary key,
  comando_id uuid not null references public.padel_comandos(id),
  entidad text not null,
  entidad_id text not null,
  tipo text not null,
  antes jsonb,
  despues jsonb,
  efecto text not null,
  motivo text,
  actor uuid not null,
  instante timestamp not null
);
create index on public.padel_eventos (entidad, entidad_id);
create index on public.padel_eventos (comando_id);

-- ───────────── Datos de referencia del encargo ─────────────

insert into public.padel_config (clave, valor, unidad, descripcion, minimo, maximo) values
  ('apertura', 8, 'hora', 'Hora de apertura', 0, 23),
  ('cierre', 24, 'hora', 'Hora de cierre', 1, 24),
  ('pico_desde', 17, 'hora', 'Desde qué hora rige la franja pico de lunes a viernes. Sábados y domingos son pico completos', 1, 23),
  ('sena_pct', 30, '%', 'Seña sobre el precio del alquiler', 0, 100),
  ('redondeo', 10, '$', 'Múltiplo hacia arriba para dividir el precio por jugador', 1, 100),
  ('cancelacion_horas', 12, 'horas', 'Con más anticipación que esta se devuelve la seña', 0, 168),
  ('adicional_torneo_pct', 20, '%', 'Adicional al profesor por horas de torneo', 0, 100),
  ('horas_seguidas_max', 3, 'horas', 'Horas seguidas de un profesor antes del descanso mínimo', 1, 12),
  ('precio_particular', 1200, '$', 'Precio de una clase particular', 1, 100000),
  ('ausente_suma_uso', 1, '1 sí / 0 no', 'Si un alquiler Ausente también suma horas de uso a la cancha', 0, 1);

insert into public.padel_prioridades values
  ('torneo',1,'Torneo'), ('escuela',2,'Escuela de menores'), ('clase',3,'Clase grupal'),
  ('particular',4,'Clase particular'), ('alquiler',5,'Alquiler'), ('mantenimiento',6,'Mantenimiento');

insert into public.padel_precios (deporte, duracion, franja, precio) values
  ('padel',90,'valle',1600), ('padel',90,'pico',2200),
  ('padel',60,'valle',1100), ('padel',60,'pico',1500),
  ('pickleball',60,'valle',800), ('pickleball',60,'pico',1100);

insert into public.padel_niveles (id, nombre, tipo, deporte, duracion, cupo, cuota, orden) values
  ('iniciacion','Iniciación adultos','clase','padel',60,4,1900,1),
  ('intermedio','Intermedio','clase','padel',60,4,2100,2),
  ('avanzado','Avanzado','clase','padel',90,4,2600,3),
  ('menores','Escuela de menores','escuela','padel',60,6,1500,4),
  ('pickleball','Pickleball iniciación','clase','pickleball',60,6,1400,5);

insert into public.padel_tareas values
  ('cepillado','Cepillado y arena','padel',60,null,true),
  ('superficie','Limpieza de superficie','pickleball',80,null,true),
  ('vidrios','Revisión de vidrios y redes','padel',null,30,false),
  ('luminarias','Control de luminarias',null,null,30,false);

insert into public.padel_sectores values ('A','Sector A'), ('B','Sector B'), ('C','Sector C');

insert into public.padel_transiciones values
  ('alquiler','Pendiente','Confirmada','registrar_sena'),
  ('alquiler','Confirmada','Jugada','marcar_jugada'),
  ('alquiler','Confirmada','Ausente','marcar_ausente'),
  ('alquiler','Pendiente','Cancelada','cancelar'),
  ('alquiler','Confirmada','Cancelada','cancelar'),
  ('alquiler','Desplazada','Cancelada','cancelar'),
  ('clase','Confirmada','Dictada','cerrar_bloque'),
  ('clase','Confirmada','Cancelada','cancelar'),
  ('clase','Desplazada','Cancelada','cancelar'),
  ('escuela','Confirmada','Dictada','cerrar_bloque'),
  ('particular','Confirmada','Dictada','cerrar_bloque'),
  ('particular','Confirmada','Cancelada','cancelar'),
  ('particular','Desplazada','Cancelada','cancelar'),
  ('torneo','Confirmada','Jugada','cerrar_bloque'),
  ('torneo','Confirmada','Cancelada','cancelar'),
  ('mantenimiento','Confirmada','Realizada','cerrar_bloque'),
  ('mantenimiento','Confirmada','Cancelada','cancelar'),
  ('mantenimiento','Desplazada','Cancelada','cancelar');

insert into public.padel_permisos (comando, rol)
select c, r from (values
  ('crear_alquiler', array['direccion','recepcion','jugador']),
  ('registrar_sena', array['direccion','recepcion']),
  ('marcar_jugada', array['direccion','recepcion']),
  ('marcar_ausente', array['direccion','recepcion']),
  ('cancelar', array['direccion','recepcion','jugador']),
  ('crear_bloque', array['direccion','recepcion']),
  ('asignar_personal', array['direccion','recepcion']),
  ('cerrar_bloque', array['direccion','recepcion','profesor']),
  ('asistencia', array['direccion','recepcion','profesor']),
  ('crear_grupo', array['direccion','recepcion']),
  ('archivar_grupo', array['direccion','recepcion']),
  ('inscribir', array['direccion','recepcion','jugador']),
  ('baja', array['direccion','recepcion','jugador']),
  ('guardar_jugador', array['direccion','recepcion']),
  ('registrar_mantenimiento', array['direccion','recepcion']),
  ('crear_torneo', array['direccion','recepcion']),
  ('inscribir_pareja', array['direccion','recepcion']),
  ('baja_pareja', array['direccion','recepcion']),
  ('crear_plan', array['direccion','recepcion']),
  ('marcar_avisado', array['direccion','recepcion']),
  ('aplicar_plan', array['direccion']),
  ('rechazar_plan', array['direccion']),
  ('resolver_excepcion', array['direccion']),
  ('descartar_excepcion', array['direccion']),
  ('guardar_personal', array['direccion']),
  ('guardar_ausencia', array['direccion']),
  ('anular_ausencia', array['direccion']),
  ('guardar_cancha', array['direccion']),
  ('guardar_config', array['direccion']),
  ('guardar_precio', array['direccion']),
  ('guardar_nivel', array['direccion']),
  ('cerrar_mes', array['direccion']),
  ('crear_ajuste', array['direccion']),
  ('decidir_ajuste', array['direccion'])
) t(c, roles), unnest(roles) r;
