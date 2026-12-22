-- Pando Padel Club · 03 · Comandos
-- padel_comando(id, tipo, revisión esperada, datos) es la única puerta de escritura.

create function padel.entero(d jsonb, k text) returns int language plpgsql immutable as $$
begin return (d->>k)::int; exception when others then
  raise exception using errcode = 'PD001', message = 'El dato «' || k || '» no es un número entero.', detail = '{"codigo":"DATOS_INVALIDOS"}'; end $$;

create function padel.momento(d jsonb, p_fecha text, p_hora text) returns timestamp language plpgsql immutable as $$
begin
  if coalesce(d->>p_fecha, '') = '' or coalesce(d->>p_hora, '') = '' then raise exception 'x'; end if;
  return (d->>p_fecha)::date + (d->>p_hora)::time;
exception when others then
  raise exception using errcode = 'PD001', message = 'Completá la fecha y la hora de inicio.', detail = '{"codigo":"DATOS_INVALIDOS"}'; end $$;

create function padel.exigir_motivo(p text) returns text language plpgsql as $$
begin
  if length(trim(coalesce(p, ''))) < 5 then
    perform padel.rechazar('FALTA_MOTIVO', 'Escribí el motivo (al menos 5 caracteres). Queda en el historial.');
  end if;
  return trim(p);
end $$;

create function padel.buscar_bloque(p_id text, p_revision int) returns public.padel_bloques
language plpgsql set search_path = pg_catalog, public, padel as $$
declare b padel_bloques;
begin
  select * into b from padel_bloques where id = p_id::uuid for update;
  if b.id is null then perform padel.rechazar('NO_EXISTE', 'Ese bloque no existe.'); end if;
  perform padel.exigir_revision(b.revision, p_revision, 'El bloque');
  return b;
end $$;

-- Lo que está en la bandeja de excepciones lo decide dirección, no recepción.
create function padel.exigir_sin_excepcion(b public.padel_bloques) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  if exists (select 1 from padel_excepciones where bloque_id = b.id and estado = 'Abierta') then
    perform padel.rechazar('EXCEPCION_ABIERTA', padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' tiene una excepción abierta. La resuelve dirección desde Excepciones.',
      jsonb_build_object('bloque_id', b.id)); end if;
end $$;

create function padel.cambiar_estado(b public.padel_bloques, p_hacia text, p_efecto text, p_motivo text default null)
returns public.padel_bloques language plpgsql set search_path = pg_catalog, public, padel as $$
declare r padel_bloques;
begin
  perform padel.exigir_mes_abierto(b.inicio);
  perform padel.exigir_transicion(b, p_hacia);
  update padel_bloques set estado = p_hacia, revision = revision + 1 where id = b.id returning * into r;
  perform padel.evento('bloque', b.id::text, lower(p_hacia), padel.foto(b), padel.foto(r), p_efecto, p_motivo);
  -- Un bloque que ya terminó no deja una excepción que nadie pueda resolver. Cancelar la cierra con su motivo.
  if p_hacia in ('Jugada','Ausente','Dictada','Realizada') then perform padel.cerrar_excepciones(b, r, 'El bloque terminó en ' || p_hacia); end if;
  return r;
end $$;

-- Arma un bloque candidato desde los datos del formulario. Lo usan el alta, la vista previa y las propuestas.
create function padel.armar_bloque(d jsonb) returns public.padel_bloques
language plpgsql stable set search_path = pg_catalog, public, padel as $$
declare b padel_bloques; g padel_grupos; v_dur int; v_dep text; p jsonb;
begin
  b.id := coalesce((d->>'id')::uuid, gen_random_uuid());
  b.tipo := d->>'tipo'; b.cancha_id := d->>'cancha_id'; b.personal_id := nullif(d->>'personal_id','');
  b.nota := left(coalesce(d->>'nota',''), 300);
  b.inicio := padel.momento(d, 'fecha', 'hora');
  v_dur := padel.entero(d, 'duracion'); b.estado := 'Confirmada'; b.revision := 1;
  if b.tipo = 'alquiler' then
    b.estado := 'Pendiente'; b.personal_id := null;
    b.jugador_id := nullif(d->>'jugador_id','')::uuid; b.jugadores := padel.entero(d, 'jugadores');
    select deporte into v_dep from padel_canchas where id = b.cancha_id;
    if v_dep is null then perform padel.rechazar('CANCHA_INEXISTENTE', 'Elegí una cancha.'); end if;
    p := padel.precio_alquiler(v_dep, b.inicio, v_dur, b.jugadores);
    b.precio := (p->>'precio')::int; b.precio_jugador := (p->>'por_jugador')::int; b.sena := (p->>'sena')::int;
  elsif b.tipo = 'particular' then
    b.nivel_id := nullif(d->>'nivel_id',''); b.jugador_id := nullif(d->>'jugador_id','')::uuid;
    b.jugadores := padel.entero(d, 'jugadores'); v_dur := coalesce(v_dur, 60); b.precio := padel.cfg('precio_particular');
    if b.nivel_id is null then perform padel.rechazar('FALTA_NIVEL', 'Elegí el nivel de la clase particular.'); end if;
    if b.jugadores is null or b.jugadores not between 1 and 2 then
      perform padel.rechazar('JUGADORES_INVALIDOS', 'La clase particular es para 1 o 2 alumnos.'); end if;
  elsif b.tipo in ('clase','escuela') then
    select * into g from padel_grupos where id = nullif(d->>'grupo_id','')::uuid and not archivado;
    if g.id is null then perform padel.rechazar('FALTA_GRUPO', 'Elegí el grupo de la clase.'); end if;
    b.grupo_id := g.id; b.nivel_id := g.nivel_id; b.personal_id := coalesce(b.personal_id, g.personal_id);
    select tipo, coalesce(v_dur, duracion) into b.tipo, v_dur from padel_niveles where id = g.nivel_id;
  elsif b.tipo = 'mantenimiento' then
    b.tarea_id := nullif(d->>'tarea_id',''); v_dur := coalesce(v_dur, 60);
    if b.tarea_id is null then perform padel.rechazar('FALTA_TAREA', 'Elegí la tarea de mantenimiento.'); end if;
  elsif b.tipo = 'torneo' then b.torneo_id := (d->>'torneo_id')::uuid;
  else perform padel.rechazar('TIPO_INVALIDO', 'Elegí el tipo de actividad.');
  end if;
  if b.tipo in ('alquiler','particular') and not exists (select 1 from padel_jugadores where id = b.jugador_id and not archivado) then
    perform padel.rechazar('FALTA_JUGADOR', 'Elegí a nombre de quién queda la reserva.');
  end if;
  if coalesce(v_dur, 0) <= 0 then perform padel.rechazar('DURACION_INVALIDA', 'Elegí la duración.'); end if;
  b.fin := b.inicio + make_interval(mins => v_dur);
  return b;
end $$;

-- Aplica todos los cambios de un plan. Con p_simular junta los conflictos en vez de cortar en el primero.
create function padel.ejecutar_plan(p_plan public.padel_planes, p_simular boolean) returns jsonb
language plpgsql set search_path = pg_catalog, public, padel as $$
declare x record; b padel_bloques; v_orig jsonb := '{}'; v_conf jsonb := '[]'; v_ok int := 0; v_fallo int := 0; m text; det text;
begin
  -- Primero se liberan todos los bloques que se mueven: así dos bloques pueden intercambiar lugar.
  for x in select * from padel_plan_cambios where plan_id = p_plan.id and operacion = 'mover' order by id loop
    begin
      select * into b from padel_bloques where id = x.bloque_id for update;
      perform padel.exigir_revision(b.revision, x.bloque_revision, padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio));
      if padel.es_intocable(b) then perform padel.rechazar('ESCUELA_INTOCABLE', 'La escuela de menores del sábado a la mañana no se mueve.', jsonb_build_object('bloque_id', b.id)); end if;
      if b.estado not in ('Pendiente','Confirmada','Desplazada') then
        perform padel.rechazar('TRANSICION_INVALIDA', padel.nombre_bloque(b) || ' ya está en ' || b.estado || ' y no se puede reprogramar.', jsonb_build_object('bloque_id', b.id)); end if;
      perform padel.exigir_mes_abierto(b.inicio);
      if b.inicio <= padel.ahora() and b.estado <> 'Desplazada' then
        perform padel.rechazar('EN_EL_PASADO', padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' ya empezó y no se puede reprogramar.', jsonb_build_object('bloque_id', b.id)); end if;
      v_orig := v_orig || jsonb_build_object(b.id::text, to_jsonb(b));
      update padel_bloques set estado = 'Desplazada' where id = b.id;
    exception when sqlstate 'PD001' then
      if not p_simular then raise; end if;
      get stacked diagnostics m = message_text, det = pg_exception_detail;
      v_conf := v_conf || (det::jsonb || jsonb_build_object('cambio_id', x.id, 'mensaje', m)); v_fallo := v_fallo + 1;
    end;
  end loop;
  for x in select * from padel_plan_cambios where plan_id = p_plan.id order by id loop
    begin
      if x.operacion = 'crear' then
        b := padel.armar_bloque(x.datos);
      else
        if not v_orig ? x.bloque_id::text then continue; end if;
        b := jsonb_populate_record(null::padel_bloques, v_orig->(x.bloque_id::text));
        if b.estado = 'Desplazada' then b.estado := coalesce(b.estado_previo, 'Confirmada'); end if;
        b.fin := padel.momento(x.datos, 'fecha', 'hora') + (b.fin - b.inicio);
        b.inicio := padel.momento(x.datos, 'fecha', 'hora');
        b.cancha_id := coalesce(x.datos->>'cancha_id', b.cancha_id);
        b.personal_id := coalesce(nullif(x.datos->>'personal_id',''), b.personal_id);
      end if;
      b := padel.colocar_bloque(b, true, p_plan.nombre || ': ' || p_plan.motivo);
      if x.operacion = 'mover' then
        perform padel.avisar_cambio(jsonb_populate_record(null::padel_bloques, v_orig->(x.bloque_id::text)), b);
      end if;
      v_ok := v_ok + 1;
    exception when sqlstate 'PD001' then
      if not p_simular then raise; end if;
      get stacked diagnostics m = message_text, det = pg_exception_detail;
      v_conf := v_conf || (det::jsonb || jsonb_build_object('cambio_id', x.id, 'mensaje', m)); v_fallo := v_fallo + 1;
      if x.operacion = 'mover' then  -- en la simulación, lo que no entra se queda donde estaba
        begin
          update padel_bloques set estado = v_orig->(x.bloque_id::text)->>'estado' where id = x.bloque_id;
        exception when exclusion_violation then null; end;
      end if;
    end;
  end loop;
  return jsonb_build_object('conflictos', v_conf, 'aplicados', v_ok, 'rechazados', v_fallo);
end $$;

create function padel.crear_plan(d jsonb, p_torneo uuid) returns public.padel_planes
language plpgsql set search_path = pg_catalog, public, padel as $$
declare r padel_planes; v padel_planes; x jsonb; b padel_bloques; v_agenda int;
begin
  select revision into v_agenda from padel_agenda;
  if d ? 'reemplaza' then
    select * into v from padel_planes where id = (d->>'reemplaza')::uuid for update;
    if v.id is null or v.estado <> 'Pendiente' then
      perform padel.rechazar('PLAN_DECIDIDO', 'Solo se puede hacer una versión nueva de una propuesta pendiente.'); end if;
    perform padel.exigir_revision(v.revision, padel.entero(d, 'reemplaza_revision'), 'La propuesta');
    update padel_planes set estado = 'Reemplazada', revision = revision + 1 where id = v.id;
  end if;
  if coalesce(jsonb_array_length(d->'cambios'), 0) not between 1 and 200 then
    perform padel.rechazar('PLAN_VACIO', 'La propuesta no tiene cambios.'); end if;
  insert into padel_planes (codigo, version, nombre, origen, torneo_id, fecha_base, agenda_base, motivo, creado_por, creado_en)
  values (coalesce(v.codigo, (select coalesce(max(codigo), 0) + 1 from padel_planes)), coalesce(v.version + 1, 1),
    coalesce(nullif(trim(d->>'nombre'),''), v.nombre, 'Reprogramación'), coalesce(v.origen, d->>'origen', 'reprogramacion'),
    coalesce(p_torneo, v.torneo_id), padel.ahora()::date, v_agenda, padel.exigir_motivo(d->>'motivo'), auth.uid(), padel.ahora())
  returning * into r;
  for x in select * from jsonb_array_elements(d->'cambios') loop
    if x->>'operacion' = 'mover' then
      select * into b from padel_bloques where id = (x->>'bloque_id')::uuid;
      if b.id is null then perform padel.rechazar('NO_EXISTE', 'Uno de los bloques de la propuesta no existe.'); end if;
      perform padel.momento(x->'datos', 'fecha', 'hora');
      insert into padel_plan_cambios (plan_id, operacion, bloque_id, bloque_revision, datos) values (r.id, 'mover', b.id, b.revision, x->'datos');
    else
      -- La prioridad de torneo solo existe dentro de la propuesta de ese torneo.
      if x->'datos'->>'tipo' = 'torneo' and (r.torneo_id is null or x->'datos'->>'torneo_id' is distinct from r.torneo_id::text) then
        perform padel.rechazar('TIPO_INVALIDO', 'Los torneos se cargan desde Torneos.'); end if;
      perform padel.armar_bloque(x->'datos');  -- valida que los datos estén completos; no reserva nada
      insert into padel_plan_cambios (plan_id, operacion, datos) values (r.id, 'crear', (x->'datos') - 'id');
    end if;
  end loop;
  perform padel.evento('plan', r.id::text, 'propuesto', null, jsonb_build_object('estado','Pendiente','codigo',r.codigo,'version',r.version),
    'Propuesta creada. La agenda no cambió', r.motivo);
  return r;
end $$;

create function padel.promover_espera(g public.padel_grupos) returns text
language plpgsql set search_path = pg_catalog, public, padel as $$
declare i padel_inscripciones; v_nombre text; v_total text := null;
begin
  while (select count(*) from padel_inscripciones where grupo_id = g.id and estado = 'Inscripto') <
        (select cupo from padel_grupos where id = g.id) loop
    select * into i from padel_inscripciones where grupo_id = g.id and estado = 'En espera' order by orden limit 1;
    exit when i.id is null;
    update padel_inscripciones set estado = 'Inscripto' where id = i.id;
    select nombre into v_nombre from padel_jugadores where id = i.jugador_id;
    perform padel.evento('inscripcion', i.id::text, 'subió de la lista', jsonb_build_object('estado','En espera'),
      jsonb_build_object('estado','Inscripto'), v_nombre || ' pasó de la lista de espera a ' || g.nombre);
    insert into padel_avisos (jugador_id, texto, creado_en) values (i.jugador_id,
      'Hola, ' || v_nombre || '. Te escribimos de Pando Padel Club. Se liberó un lugar en ' || g.nombre || ' y ya quedaste en el grupo.', padel.ahora());
    v_total := concat_ws(', ', v_total, v_nombre);
  end loop;
  if not exists (select 1 from padel_inscripciones where grupo_id = g.id and estado = 'En espera') then
    perform padel.cerrar_excepcion(id, 'La lista de espera quedó vacía', jsonb_build_object('promovido', v_total))
      from padel_excepciones where causa = 'demanda' and grupo_id = g.id and estado = 'Abierta';
  end if;
  return v_total;
end $$;

create function padel.dictar(b public.padel_bloques) returns public.padel_bloques
language plpgsql set search_path = pg_catalog, public, padel as $$
declare r padel_bloques; v_tar numeric; v_adic numeric; v_h numeric := padel.horas(b.inicio, b.fin);
begin
  if padel.ahora() < b.fin then
    perform padel.rechazar('TODAVIA_NO', padel.nombre_bloque(b) || ' termina a las ' || padel.hh(b.fin, true) || ' del ' || padel.dia(b.inicio) || '. Cerralo después de esa hora.'); end if;
  r := padel.cambiar_estado(b, case b.tipo when 'torneo' then 'Jugada' when 'mantenimiento' then 'Realizada' else 'Dictada' end,
    case when b.tipo = 'mantenimiento' then 'Tarea realizada' else 'Sumó ' || padel.num(v_h) || ' h de uso a la cancha' end);
  if b.tipo = 'mantenimiento' then
    perform padel.hacer_mantenimiento(b.cancha_id, b.tarea_id, b.personal_id, b.id);
    return r;
  end if;
  perform padel.sumar_uso(r);
  if b.personal_id is not null then
    select tarifa_hora into v_tar from padel_tarifas where personal_id = b.personal_id;
    v_adic := case when b.tipo = 'torneo' then padel.cfg('adicional_torneo_pct') else 0 end;
    insert into padel_horas (bloque_id, personal_id, tipo, periodo, horas, tarifa, adicional_pct, importe)
    values (b.id, b.personal_id, b.tipo, to_char(b.inicio, 'YYYY-MM'), v_h, v_tar, v_adic, round(v_h * v_tar * (1 + v_adic / 100), 2));
  end if;
  if b.tipo = 'particular' then perform padel.ingreso(b, 'clase particular', b.precio);
  elsif b.tipo in ('clase','escuela') then
    -- La cuota del mes se devenga una sola vez por alumno, con su primera clase dictada del mes.
    insert into padel_ingresos (fecha, tipo, concepto, importe, cancha_id, bloque_id, inscripcion_id, periodo)
    select b.inicio::date, b.tipo, 'cuota mensual', i.cuota, b.cancha_id, b.id, i.id, to_char(b.inicio, 'YYYY-MM')
      from padel_inscripciones i where i.grupo_id = b.grupo_id and i.estado = 'Inscripto'
    on conflict (inscripcion_id, periodo) where (inscripcion_id is not null) do nothing;
  end if;
  return r;
end $$;

-- ───────────── Un caso por comando ─────────────

create function padel.ejecutar(p_tipo text, p_rev int, d jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, public, padel as $$
declare
  v_rol text := padel.rol(); b padel_bloques; r padel_bloques; g padel_grupos; i padel_inscripciones; c padel_canchas;
  p padel_personal; t padel_torneos; pl padel_planes; e padel_excepciones; a padel_ajustes; j padel_jugadores; n padel_niveles;
  v_id uuid; v_int int; v_num numeric; v_txt text; v_fecha date; v_ini timestamp; v_fin timestamp; v_dias int[];
  v_cambios jsonb; x jsonb; k text; s record; v_res jsonb; v_antes jsonb; v_monto int;
begin
  case p_tipo

  -- Alquileres ------------------------------------------------------------
  -- Un alta nunca acepta un id de afuera: con el de un bloque existente lo estaría moviendo sin revisar su dueño ni su revisión.
  when 'crear_alquiler' then
    d := d - 'id';
    if v_rol = 'jugador' then d := d || jsonb_build_object('jugador_id', padel.mi_jugador()); end if;
    b := padel.armar_bloque(d || '{"tipo":"alquiler"}');
    r := padel.colocar_bloque(b, false);
    return jsonb_build_object('entidad','bloque','id',r.id,'numero',r.numero,'mensaje',
      'Reserva N.º ' || r.numero || ' pendiente de seña ($' || r.sena || ').');

  when 'registrar_sena' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    r := padel.cambiar_estado(b, 'Confirmada', 'Seña de $' || b.sena || ' recibida');
    perform padel.ingreso(r, 'seña', r.sena);
    return jsonb_build_object('entidad','bloque','id',r.id,'mensaje','Seña registrada. La reserva quedó Confirmada.');

  when 'marcar_jugada' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if padel.ahora() < b.fin then perform padel.rechazar('TODAVIA_NO', 'El alquiler termina a las ' || padel.hh(b.fin, true) || ' del ' || padel.dia(b.inicio) || '. Marcalo Jugada después.'); end if;
    r := padel.cambiar_estado(b, 'Jugada', 'Sumó ' || padel.num(padel.horas(b.inicio, b.fin)) || ' h de uso y cobró el saldo');
    perform padel.ingreso(r, 'saldo', r.precio - r.sena);
    perform padel.ingreso(r, 'redondeo', r.precio_jugador * r.jugadores - r.precio);
    perform padel.sumar_uso(r);
    return jsonb_build_object('entidad','bloque','id',r.id,'mensaje','Alquiler Jugado. La cancha sumó ' || padel.num(padel.horas(b.inicio, b.fin)) || ' h de uso.');

  when 'marcar_ausente' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if padel.ahora() < b.inicio then perform padel.rechazar('TODAVIA_NO', 'El alquiler empieza a las ' || padel.hh(b.inicio) || ' del ' || padel.dia(b.inicio) || '. Marcalo Ausente después.'); end if;
    r := padel.cambiar_estado(b, 'Ausente', 'Se queda la seña de $' || b.sena || ' y se libera la franja');
    if padel.cfg('ausente_suma_uso') = 1 then perform padel.sumar_uso(r); else perform padel.revisar_umbral(r.cancha_id); end if;
    return jsonb_build_object('entidad','bloque','id',r.id,'mensaje','Ausente: el club retiene la seña de $' || r.sena || ' y la franja quedó libre.');

  when 'cancelar' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if v_rol = 'jugador' and (b.tipo <> 'alquiler' or b.jugador_id is distinct from padel.mi_jugador()) then
      raise exception using errcode = '42501', message = 'Esa reserva no es tuya.'; end if;
    if padel.es_intocable(b) then perform padel.rechazar('ESCUELA_INTOCABLE', 'La escuela de menores del sábado a la mañana no se cancela ni se mueve.'); end if;
    if v_rol = 'recepcion' then perform padel.exigir_sin_excepcion(b); end if;
    if b.inicio <= padel.ahora() and b.estado = 'Confirmada' and b.tipo = 'alquiler' then
      perform padel.rechazar('YA_EMPEZO', 'El alquiler ya empezó. Marcalo Jugada o Ausente.'); end if;
    v_txt := case when v_rol = 'jugador' then coalesce(nullif(trim(d->>'motivo'),''), 'Cancelada por el jugador') else padel.exigir_motivo(d->>'motivo') end;
    -- Una Desplazada con seña siempre la recupera: el club le sacó el lugar.
    v_int := (select coalesce(sum(importe), 0) from padel_ingresos where bloque_id = b.id);
    if b.tipo = 'alquiler' and v_int > 0 and (b.estado = 'Desplazada' or b.inicio - padel.ahora() > make_interval(hours => padel.cfg('cancelacion_horas')::int)) then
      v_monto := v_int; end if;
    k := case when b.tipo <> 'alquiler' or v_int = 0 then 'Liberó la franja'
              when v_monto > 0 then 'Liberó la franja y devolvió la seña de $' || v_monto
              else 'Liberó la franja. La seña de $' || v_int || ' se pierde por cancelar con ' || padel.num(padel.cfg('cancelacion_horas')) || ' h o menos' end;
    r := padel.cambiar_estado(b, 'Cancelada', k, v_txt);
    if v_monto > 0 then perform padel.ingreso(r, 'devolución de seña', -v_monto); end if;
    perform padel.cerrar_excepciones(b, r, v_txt);
    perform padel.revisar_umbral(b.cancha_id);
    if v_rol <> 'jugador' then perform padel.avisar(r, 'quedó sin efecto. Motivo: ' || v_txt || '.'); end if;
    return jsonb_build_object('entidad','bloque','id',r.id,'mensaje', k || '.');

  -- Clases, particulares y mantenimiento -----------------------------------
  when 'crear_bloque' then
    if d->>'tipo' = 'torneo' then perform padel.rechazar('TIPO_INVALIDO', 'Los torneos se cargan desde Torneos, como propuesta.'); end if;
    b := padel.armar_bloque(d - 'id');
    r := padel.colocar_bloque(b, false);
    return jsonb_build_object('entidad','bloque','id',r.id,'numero',r.numero,'mensaje', 'Bloque N.º ' || r.numero || ' confirmado: ' ||
      padel.nombre_bloque(r) || ', ' || padel.dia(r.inicio) || ' ' || padel.tramo(r.inicio, r.fin) || '.');

  when 'asignar_personal' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if b.estado <> 'Confirmada' or b.tipo = 'alquiler' then perform padel.rechazar('TRANSICION_INVALIDA', 'Solo se cambia el profesor de un bloque Confirmado que no sea un alquiler.'); end if;
    if v_rol = 'recepcion' then perform padel.exigir_sin_excepcion(b); end if;
    r := b; b.personal_id := nullif(d->>'personal_id','');
    for x in select * from jsonb_array_elements(padel.revisar_personal(b)) loop
      perform padel.rechazar(x->>'codigo', x->>'mensaje', x - 'mensaje'); end loop;
    if b.inicio <= padel.ahora() then perform padel.rechazar('EN_EL_PASADO', 'Ese bloque ya empezó.'); end if;
    if r.personal_id is not distinct from b.personal_id then perform padel.rechazar('SIN_CAMBIOS', 'Ese bloque ya está a cargo de esa persona.'); end if;
    v_antes := to_jsonb(r); v_txt := coalesce(nullif(trim(d->>'motivo'),''), 'Cambio de profesor');
    update padel_bloques set personal_id = b.personal_id, revision = revision + 1 where id = b.id returning * into r;
    b := jsonb_populate_record(null::padel_bloques, v_antes);
    perform padel.evento('bloque', b.id::text, 'personal asignado', padel.foto(b), padel.foto(r),
      'Queda a cargo ' || coalesce((select nombre from padel_personal where id = r.personal_id), 'nadie'), v_txt);
    perform padel.avisar_cambio(b, r);
    perform padel.cerrar_excepciones(b, r, v_txt);
    return jsonb_build_object('entidad','bloque','id',b.id,'mensaje','Listo, el bloque quedó a cargo de ' || coalesce((select nombre from padel_personal where id = r.personal_id), 'nadie') || '.');

  when 'cerrar_bloque' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if b.tipo = 'alquiler' then perform padel.rechazar('TRANSICION_INVALIDA', 'Un alquiler se cierra como Jugada o Ausente.'); end if;
    r := padel.dictar(b);
    return jsonb_build_object('entidad','bloque','id',r.id,'mensaje', padel.nombre_bloque(r) || ' quedó en ' || r.estado || '.');

  when 'asistencia' then
    b := padel.buscar_bloque(d->>'bloque_id', p_rev);
    if v_rol = 'profesor' and b.personal_id is distinct from padel.mi_personal() then
      raise exception using errcode = '42501', message = 'Ese bloque no es tuyo.'; end if;
    if b.tipo not in ('clase','escuela') or b.estado not in ('Confirmada','Dictada') then
      perform padel.rechazar('TRANSICION_INVALIDA', 'La asistencia se marca en clases Confirmadas o Dictadas.'); end if;
    if padel.ahora() < b.inicio then perform padel.rechazar('TODAVIA_NO', 'La clase empieza el ' || padel.dia(b.inicio) || ' a las ' || padel.hh(b.inicio) || '. La asistencia se marca desde esa hora.'); end if;
    perform padel.exigir_mes_abierto(b.inicio);
    if exists (select 1 from jsonb_object_keys(d->'presentes') q where not exists (select 1 from padel_inscripciones where grupo_id = b.grupo_id and jugador_id = q::uuid and estado = 'Inscripto')) then
      perform padel.rechazar('ALUMNO_AJENO', 'Uno de los alumnos ya no está en el grupo. Actualizá la lista.'); end if;
    select jsonb_object_agg(jugador_id, presente) into v_antes from padel_asistencias where bloque_id = b.id;
    insert into padel_asistencias select b.id, key::uuid, value::boolean from jsonb_each_text(d->'presentes')
      on conflict (bloque_id, jugador_id) do update set presente = excluded.presente;
    select count(*) filter (where presente), count(*) into v_int, v_monto from padel_asistencias where bloque_id = b.id;
    update padel_bloques set revision = revision + 1 where id = b.id returning * into r;
    perform padel.evento('bloque', b.id::text, 'asistencia', v_antes, d->'presentes', 'Presentes: ' || v_int || ' de ' || v_monto,
      case when v_antes is not null then coalesce(nullif(trim(d->>'motivo'),''), 'Corrección de la lista') end);
    if b.estado = 'Confirmada' and padel.ahora() >= b.fin then r := padel.dictar(r); end if;
    return jsonb_build_object('entidad','bloque','id',b.id,'mensaje','Asistencia guardada: ' || v_int || ' de ' || v_monto || '.' ||
      case when r.estado = 'Dictada' and b.estado <> 'Dictada' then ' La clase quedó Dictada.' else '' end);

  when 'crear_grupo' then
    select * into n from padel_niveles where id = d->>'nivel_id';
    if n.id is null then perform padel.rechazar('FALTA_NIVEL', 'Elegí el nivel del grupo.'); end if;
    select array_agg(value::int order by value::int) into v_dias from jsonb_array_elements_text(d->'dias');
    if v_dias is null or exists (select 1 from unnest(v_dias) q where q not between 1 and 7) then perform padel.rechazar('FALTAN_DIAS', 'Elegí al menos un día de la semana.'); end if;
    if length(trim(coalesce(d->>'nombre',''))) < 3 then perform padel.rechazar('FALTA_NOMBRE', 'Poné un nombre al grupo.'); end if;
    v_int := padel.entero(d, 'semanas');
    if v_int is null or v_int not between 1 and 12 then perform padel.rechazar('DATOS_INVALIDOS', 'Elegí entre 1 y 12 semanas.'); end if;
    v_ini := padel.momento(d, 'desde', 'hora');
    if not exists (select 1 from padel_personal where id = d->>'personal_id') then perform padel.rechazar('FALTA_PROFESOR', 'Elegí un profesor.'); end if;
    if not exists (select 1 from padel_canchas where id = d->>'cancha_id') then perform padel.rechazar('CANCHA_INEXISTENTE', 'Elegí una cancha.'); end if;
    insert into padel_grupos (nombre, nivel_id, personal_id, cancha_id, dias, hora, cupo)
    values (trim(d->>'nombre'), n.id, d->>'personal_id', d->>'cancha_id', v_dias, v_ini::time, n.cupo) returning * into g;
    v_monto := 0;
    for v_fecha in select f::date from generate_series(v_ini::date, v_ini::date + v_int * 7 - 1, interval '1 day') f where extract(isodow from f)::int = any(v_dias) loop
      if v_fecha + g.hora > padel.ahora() then
        b := padel.armar_bloque(jsonb_build_object('tipo','clase','grupo_id',g.id,'cancha_id',g.cancha_id,'fecha',v_fecha,'hora',g.hora));
        perform padel.colocar_bloque(b, false); v_monto := v_monto + 1;
      end if;
    end loop;
    if v_monto = 0 then perform padel.rechazar('SIN_CLASES', 'En ese período no cae ninguna clase. Revisá la fecha de inicio y los días.'); end if;
    perform padel.evento('grupo', g.id::text, 'creado', null, to_jsonb(g), 'Grupo con ' || v_monto || ' clases agendadas');
    return jsonb_build_object('entidad','grupo','id',g.id,'mensaje', g.nombre || ' creado con ' || v_monto || ' clases agendadas.');

  when 'archivar_grupo' then
    select * into g from padel_grupos where id = (d->>'grupo_id')::uuid for update;
    if g.id is null then perform padel.rechazar('NO_EXISTE', 'Ese grupo no existe.'); end if;
    perform padel.exigir_revision(g.revision, p_rev, 'El grupo');
    if exists (select 1 from padel_bloques where grupo_id = g.id and estado in ('Confirmada','Desplazada') and inicio > padel.ahora()) then
      perform padel.rechazar('GRUPO_CON_CLASES', g.nombre || ' tiene clases agendadas. Cancelalas antes de archivar el grupo.'); end if;
    update padel_grupos set archivado = true, revision = revision + 1 where id = g.id;
    perform padel.cerrar_excepcion(id, 'El grupo se archivó', null) from padel_excepciones where causa = 'demanda' and grupo_id = g.id and estado = 'Abierta';
    perform padel.evento('grupo', g.id::text, 'archivado', jsonb_build_object('archivado',false), jsonb_build_object('archivado',true), 'Sale de las listas y conserva su historial', padel.exigir_motivo(d->>'motivo'));
    return jsonb_build_object('entidad','grupo','id',g.id,'mensaje', g.nombre || ' quedó archivado.');

  when 'inscribir' then
    select * into g from padel_grupos where id = (d->>'grupo_id')::uuid and not archivado for update;
    if g.id is null then perform padel.rechazar('NO_EXISTE', 'Ese grupo no está activo.'); end if;
    perform padel.exigir_revision(g.revision, p_rev, 'El cupo de ' || g.nombre);
    select * into j from padel_jugadores where id = case when v_rol = 'jugador' then padel.mi_jugador() else nullif(d->>'jugador_id','')::uuid end and not archivado;
    if j.id is null then perform padel.rechazar('FALTA_JUGADOR', 'Elegí a quién inscribir.'); end if;
    select * into i from padel_inscripciones where grupo_id = g.id and jugador_id = j.id and estado <> 'Baja';
    if i.id is not null then perform padel.rechazar('YA_INSCRIPTO', j.nombre || ' ya está en ' || g.nombre || ' (' || i.estado || ').'); end if;
    select count(*) into v_int from padel_inscripciones where grupo_id = g.id and estado = 'Inscripto';
    insert into padel_inscripciones (grupo_id, jugador_id, estado, cuota, creado_en)
    values (g.id, j.id, case when v_int < g.cupo then 'Inscripto' else 'En espera' end, (select cuota from padel_niveles where id = g.nivel_id), padel.ahora())
    returning * into i;
    update padel_grupos set revision = revision + 1 where id = g.id;
    perform padel.evento('inscripcion', i.id::text, 'alta', jsonb_build_object('lugares', g.cupo - v_int),
      jsonb_build_object('estado', i.estado, 'lugares', greatest(g.cupo - v_int - 1, 0)), j.nombre || ' en ' || g.nombre || ': ' || i.estado);
    if i.estado = 'En espera' then
      perform padel.abrir_excepcion('demanda', g.nombre || ' tiene el cupo completo y alumnos en lista de espera', null, null, g.id);
      select count(*) into v_int from padel_inscripciones where grupo_id = g.id and estado = 'En espera';
      return jsonb_build_object('entidad','inscripcion','id',i.id,'estado',i.estado,'mensaje', 'El cupo de ' || g.nombre || ' está completo. ' || j.nombre || ' quedó en el lugar ' || v_int || ' de la lista de espera.');
    end if;
    return jsonb_build_object('entidad','inscripcion','id',i.id,'estado',i.estado,'mensaje', j.nombre || ' quedó en ' || g.nombre || '. ' || padel.lugares(g.cupo - v_int - 1) || '.');

  when 'baja' then
    select * into i from padel_inscripciones where id = (d->>'inscripcion_id')::uuid for update;
    if i.id is null then perform padel.rechazar('NO_EXISTE', 'Esa inscripción no existe.'); end if;
    if v_rol = 'jugador' and i.jugador_id is distinct from padel.mi_jugador() then
      raise exception using errcode = '42501', message = 'Esa inscripción no es tuya.'; end if;
    select * into g from padel_grupos where id = i.grupo_id for update;
    perform padel.exigir_revision(g.revision, p_rev, 'El grupo ' || g.nombre);
    if i.estado = 'Baja' then perform padel.rechazar('TRANSICION_INVALIDA', 'Esa inscripción ya estaba dada de baja.'); end if;
    update padel_inscripciones set estado = 'Baja' where id = i.id;
    update padel_grupos set revision = revision + 1 where id = g.id;
    select nombre into v_txt from padel_jugadores where id = i.jugador_id;
    perform padel.evento('inscripcion', i.id::text, 'baja', jsonb_build_object('estado', i.estado), jsonb_build_object('estado','Baja'), v_txt || ' salió de ' || g.nombre, d->>'motivo');
    k := padel.promover_espera(g);
    return jsonb_build_object('entidad','inscripcion','id',i.id,'promovido', k, 'mensaje', v_txt || ' ya no está en ' || g.nombre || '.' || coalesce(' Subió ' || k || ' desde la lista de espera.', ''));

  when 'guardar_jugador' then
    if length(trim(coalesce(d->>'nombre',''))) < 2 then perform padel.rechazar('FALTA_NOMBRE', 'Escribí el nombre o alias del jugador.'); end if;
    insert into padel_jugadores (nombre) values (left(trim(d->>'nombre'), 60)) returning * into j;
    perform padel.evento('jugador', j.id::text, 'creado', null, jsonb_build_object('nombre', j.nombre), 'Alta de jugador');
    return jsonb_build_object('entidad','jugador','id',j.id,'mensaje', j.nombre || ' quedó cargado.');

  -- Mantenimiento y canchas -------------------------------------------------
  when 'registrar_mantenimiento' then
    select * into c from padel_canchas where id = d->>'cancha_id' for update;
    if c.id is null then perform padel.rechazar('CANCHA_INEXISTENTE', 'Elegí una cancha.'); end if;
    perform padel.exigir_revision(c.revision, p_rev, c.nombre);
    perform padel.hacer_mantenimiento(c.id, d->>'tarea_id', d->>'personal_id', null);
    update padel_canchas set revision = revision + 1 where id = c.id and revision = p_rev;
    return jsonb_build_object('entidad','cancha','id',c.id,'mensaje', 'Mantenimiento registrado. ' || c.nombre || ' tiene ' || padel.num(padel.horas_uso(c.id)) || ' h de uso.');

  when 'guardar_cancha' then
    select * into c from padel_canchas where id = d->>'cancha_id' for update;
    if c.id is null then perform padel.rechazar('CANCHA_INEXISTENTE', 'Elegí una cancha.'); end if;
    perform padel.exigir_revision(c.revision, p_rev, c.nombre);
    v_num := (d->>'umbral_horas')::numeric; v_txt := d->>'estado';
    if v_num is null or v_num not between 1 and 1000 then perform padel.rechazar('DATOS_INVALIDOS', 'El umbral va de 1 a 1000 horas.'); end if;
    if v_txt not in ('Habilitada','Cerrada') then v_txt := c.estado; end if;
    if v_txt = 'Habilitada' and padel.horas_uso(c.id) >= v_num then
      perform padel.rechazar('MANTENIMIENTO_VENCIDO', c.nombre || ' lleva ' || padel.num(padel.horas_uso(c.id)) || ' h y el umbral es ' || padel.num(v_num) || ' h. Se habilita registrando el mantenimiento.'); end if;
    if v_txt = 'En mantenimiento' and padel.horas_uso(c.id) < v_num then v_txt := 'Habilitada'; end if; -- con el umbral nuevo ya no está vencida
    update padel_canchas set umbral_horas = v_num, estado = v_txt, revision = revision + 1 where id = c.id;
    perform padel.evento('cancha', c.id, 'ficha', jsonb_build_object('umbral',c.umbral_horas,'estado',c.estado), jsonb_build_object('umbral',v_num,'estado',v_txt), 'Ficha actualizada', d->>'motivo');
    if v_txt = 'Cerrada' and c.estado <> 'Cerrada' then
      select count(*) into v_int from padel_bloques where cancha_id = c.id and estado in ('Pendiente','Confirmada') and inicio > padel.ahora();
      for b in select * from padel_bloques where cancha_id = c.id and estado in ('Pendiente','Confirmada') and inicio > padel.ahora() order by inicio loop
        perform padel.abrir_excepcion('bloqueo', padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' ' || padel.tramo(b.inicio, b.fin) || ' quedó en ' || c.nombre || ', que está cerrada', b.id, null, null);
      end loop;
      return jsonb_build_object('entidad','cancha','id',c.id,'mensaje', c.nombre || ' cerrada. Hay ' || padel.bloques(v_int) || ' para revisar en Excepciones.');
    end if;
    if v_txt = 'Habilitada' then
      perform padel.cerrar_excepcion(id, 'El umbral pasó a ' || padel.num(v_num) || ' h', jsonb_build_object('umbral', v_num, 'horas', padel.horas_uso(c.id)))
        from padel_excepciones where causa = 'mantenimiento' and cancha_id = c.id and estado = 'Abierta';
    end if;
    if v_txt = 'Habilitada' and c.estado = 'Cerrada' then
      perform padel.cerrar_excepcion(q.id, c.nombre || ' volvió a abrir', jsonb_build_object('antes', padel.foto(z), 'despues', padel.foto(z)))
        from padel_excepciones q join padel_bloques z on z.id = q.bloque_id
       where q.causa = 'bloqueo' and q.estado = 'Abierta' and z.cancha_id = c.id and z.estado in ('Pendiente','Confirmada');
    end if;
    return jsonb_build_object('entidad','cancha','id',c.id,'mensaje','Ficha de ' || c.nombre || ' guardada.');

  -- Torneos y propuestas ------------------------------------------------------
  when 'crear_torneo' then
    v_cambios := '[]';
    if coalesce(jsonb_array_length(d->'canchas'), 0) = 0 then perform padel.rechazar('CANCHA_INEXISTENTE', 'Elegí al menos una cancha.'); end if;
    if coalesce(jsonb_array_length(d->'categorias'), 0) = 0 then perform padel.rechazar('FALTA_CATEGORIA', 'Elegí al menos una categoría.'); end if;
    if coalesce(jsonb_array_length(d->'ventanas'), 0) not between 1 and 7 then perform padel.rechazar('DATOS_INVALIDOS', 'Cargá entre 1 y 7 días de torneo.'); end if;
    if length(trim(coalesce(d->>'nombre',''))) < 3 then perform padel.rechazar('FALTA_NOMBRE', 'Poné un nombre al torneo.'); end if;
    insert into padel_torneos (nombre, canchas, ventanas, cupo_parejas, categorias, creado_por)
    values (trim(d->>'nombre'), array(select jsonb_array_elements_text(d->'canchas')), d->'ventanas', coalesce(padel.entero(d, 'cupo_parejas'), 12),
      array(select jsonb_array_elements_text(d->'categorias')), auth.uid()) returning * into t;
    for x in select * from jsonb_array_elements(d->'ventanas') loop
      v_ini := padel.momento(x, 'fecha', 'desde');
      v_fin := case when x->>'hasta' in ('24:00','00:00') then v_ini::date + 1 else padel.momento(x, 'fecha', 'hasta') end;
      if v_fin <= v_ini then perform padel.rechazar('DATOS_INVALIDOS', 'La hora de fin del torneo tiene que ser posterior al inicio.'); end if;
      foreach k in array t.canchas loop
        -- Turnos de hasta 3 horas, para que se pueda asignar un profesor distinto a cada uno.
        for s in select q as ini, least(q + interval '3 hours', v_fin) as fin from generate_series(v_ini, v_fin - interval '1 minute', interval '3 hours') q loop
          v_cambios := v_cambios || jsonb_build_object('operacion','crear','datos', jsonb_build_object('tipo','torneo','torneo_id',t.id,'cancha_id',k,
            'fecha', s.ini::date, 'hora', to_char(s.ini,'HH24:MI'), 'duracion', (extract(epoch from s.fin - s.ini) / 60)::int));
        end loop;
      end loop;
    end loop;
    pl := padel.crear_plan(jsonb_build_object('nombre', t.nombre, 'origen','torneo','motivo', coalesce(nullif(trim(d->>'motivo'),''), 'Torneo cargado'), 'cambios', v_cambios), t.id);
    return jsonb_build_object('entidad','plan','id',pl.id,'torneo_id',t.id,'mensaje','Torneo cargado como propuesta P-' || pl.codigo || '. La agenda no cambia hasta que dirección la aplique.');

  when 'inscribir_pareja' then
    select * into t from padel_torneos where id = (d->>'torneo_id')::uuid for update;
    if t.id is null or t.estado = 'Rechazado' then perform padel.rechazar('NO_EXISTE', 'Ese torneo no está activo.'); end if;
    perform padel.exigir_revision(t.revision, p_rev, 'El torneo');
    if not (d->>'categoria') = any(t.categorias) then perform padel.rechazar('FALTA_CATEGORIA', 'Ese torneo no tiene la categoría elegida.'); end if;
    if length(trim(coalesce(d->>'nombre',''))) < 3 then perform padel.rechazar('FALTA_NOMBRE', 'Escribí los alias de la pareja.'); end if;
    if exists (select 1 from padel_parejas where torneo_id = t.id and categoria = d->>'categoria' and estado = 'Inscripta' and lower(nombre) = lower(left(trim(d->>'nombre'), 80))) then
      perform padel.rechazar('NOMBRE_REPETIDO', 'Esa pareja ya está inscripta en ' || (d->>'categoria') || '.'); end if;
    select count(*) into v_int from padel_parejas where torneo_id = t.id and categoria = d->>'categoria' and estado = 'Inscripta';
    if v_int >= t.cupo_parejas then perform padel.rechazar('CUPO_COMPLETO', 'La categoría ' || (d->>'categoria') || ' ya tiene sus ' || t.cupo_parejas || ' parejas.'); end if;
    insert into padel_parejas (torneo_id, categoria, nombre) values (t.id, d->>'categoria', left(trim(d->>'nombre'), 80)) returning id into v_id;
    update padel_torneos set revision = revision + 1 where id = t.id;
    perform padel.evento('torneo', t.id::text, 'pareja inscripta', jsonb_build_object('parejas',v_int), jsonb_build_object('parejas',v_int + 1), (d->>'nombre') || ' en ' || (d->>'categoria'));
    return jsonb_build_object('entidad','torneo','id',t.id,'mensaje','Pareja inscripta. ' || padel.lugares(t.cupo_parejas - v_int - 1) || ' en ' || (d->>'categoria') || '.');

  when 'baja_pareja' then
    select q.* into t from padel_torneos q join padel_parejas z on z.torneo_id = q.id where z.id = (d->>'pareja_id')::uuid for update of q;
    if t.id is null then perform padel.rechazar('NO_EXISTE', 'Esa pareja no existe.'); end if;
    perform padel.exigir_revision(t.revision, p_rev, 'El torneo');
    update padel_parejas set estado = 'Baja' where id = (d->>'pareja_id')::uuid and estado = 'Inscripta' returning nombre into v_txt;
    if v_txt is null then perform padel.rechazar('TRANSICION_INVALIDA', 'Esa pareja ya estaba dada de baja.'); end if;
    update padel_torneos set revision = revision + 1 where id = t.id;
    perform padel.evento('torneo', t.id::text, 'pareja de baja', jsonb_build_object('estado','Inscripta'), jsonb_build_object('estado','Baja'), v_txt || ' liberó su lugar');
    return jsonb_build_object('entidad','torneo','id',t.id,'mensaje', v_txt || ' liberó su lugar.');

  when 'crear_plan' then
    if not d ? 'reemplaza' and d->>'origen' = 'torneo' then perform padel.rechazar('DATOS_INVALIDOS', 'Los torneos se cargan desde Torneos.'); end if;
    pl := padel.crear_plan(d, null);
    return jsonb_build_object('entidad','plan','id',pl.id,'mensaje','Propuesta P-' || pl.codigo || ' versión ' || pl.version || ' guardada. La agenda no cambió.');

  when 'aplicar_plan' then
    select * into pl from padel_planes where id = (d->>'plan_id')::uuid for update;
    if pl.id is null then perform padel.rechazar('NO_EXISTE', 'Esa propuesta no existe.'); end if;
    if pl.estado <> 'Pendiente' then perform padel.rechazar('PLAN_DECIDIDO', 'La propuesta ya está ' || pl.estado || '.'); end if;
    -- La revisión esperada es la de la agenda que se vio al simular.
    perform padel.exigir_revision((select revision from padel_agenda), p_rev, 'La agenda');
    v_txt := padel.exigir_motivo(d->>'motivo');
    v_res := padel.ejecutar_plan(pl, false);
    v_res := v_res || jsonb_build_object('desplazados', (select count(*) from padel_eventos where comando_id = current_setting('padel.comando')::uuid and tipo = 'desplazado'));
    update padel_planes set estado = 'Aplicada', decidido_por = auth.uid(), decidido_en = padel.ahora(), decision = v_txt, resultado = v_res, revision = revision + 1 where id = pl.id;
    update padel_torneos set estado = 'Programado', revision = revision + 1 where id = pl.torneo_id;
    perform padel.evento('plan', pl.id::text, 'aplicado', jsonb_build_object('estado','Pendiente'), jsonb_build_object('estado','Aplicada') || v_res, 'Todos los cambios se guardaron juntos', v_txt);
    return jsonb_build_object('entidad','plan','id',pl.id,'mensaje', 'Propuesta aplicada: ' || (v_res->>'aplicados') || case v_res->>'aplicados' when '1' then ' cambio y ' else ' cambios y ' end ||
      (v_res->>'desplazados') || case v_res->>'desplazados' when '1' then ' actividad desplazada con aviso.' else ' actividades desplazadas con aviso.' end);

  when 'rechazar_plan' then
    select * into pl from padel_planes where id = (d->>'plan_id')::uuid for update;
    if pl.id is null then perform padel.rechazar('NO_EXISTE', 'Esa propuesta no existe.'); end if;
    perform padel.exigir_revision(pl.revision, p_rev, 'La propuesta');
    if pl.estado <> 'Pendiente' then perform padel.rechazar('PLAN_DECIDIDO', 'La propuesta ya está ' || pl.estado || '.'); end if;
    v_txt := padel.exigir_motivo(d->>'motivo');
    update padel_planes set estado = 'Rechazada', decidido_por = auth.uid(), decidido_en = padel.ahora(), decision = v_txt, revision = revision + 1 where id = pl.id;
    update padel_torneos set estado = 'Rechazado', revision = revision + 1 where id = pl.torneo_id;
    perform padel.evento('plan', pl.id::text, 'rechazado', jsonb_build_object('estado','Pendiente'), jsonb_build_object('estado','Rechazada'), 'La agenda no cambió', v_txt);
    return jsonb_build_object('entidad','plan','id',pl.id,'mensaje','Propuesta rechazada. La agenda no cambió.');

  -- Excepciones -----------------------------------------------------------------
  when 'resolver_excepcion', 'descartar_excepcion' then
    select * into e from padel_excepciones where id = (d->>'excepcion_id')::uuid for update;
    if e.id is null then perform padel.rechazar('NO_EXISTE', 'Esa excepción no existe.'); end if;
    perform padel.exigir_revision(e.revision, p_rev, 'La excepción');
    if e.estado <> 'Abierta' then perform padel.rechazar('PLAN_DECIDIDO', 'La excepción ya está ' || e.estado || '.'); end if;
    v_txt := padel.exigir_motivo(d->>'motivo');
    if p_tipo = 'descartar_excepcion' then
      update padel_excepciones set estado = 'Descartada', resuelto_por = auth.uid(), resuelto_en = padel.ahora(), motivo = v_txt, revision = revision + 1 where id = e.id;
      perform padel.evento('excepcion', e.id::text, 'descartada', jsonb_build_object('estado','Abierta'), jsonb_build_object('estado','Descartada'), 'Sin cambios en la agenda', v_txt);
      return jsonb_build_object('entidad','excepcion','id',e.id,'mensaje','Excepción descartada.');
    end if;
    x := d->'alternativa'; k := x->>'tipo';
    if k = 'mover' and e.bloque_id is not null then
      select * into b from padel_bloques where id = e.bloque_id for update;
      if b.estado not in ('Desplazada','Confirmada','Pendiente') then perform padel.rechazar('TRANSICION_INVALIDA', 'El bloque ya está en ' || b.estado || '.'); end if;
      v_antes := to_jsonb(b); v_ini := padel.momento(x, 'fecha', 'hora');
      if padel.es_intocable(b) and (v_ini <> b.inicio or x->>'cancha_id' <> b.cancha_id) then
        perform padel.rechazar('ESCUELA_INTOCABLE', 'La escuela de menores del sábado a la mañana no se mueve. Podés cambiar el profesor.'); end if;
      if b.estado = 'Desplazada' then b.estado := coalesce(b.estado_previo, 'Confirmada'); end if;
      b.fin := v_ini + (b.fin - b.inicio); b.inicio := v_ini; b.cancha_id := x->>'cancha_id';
      b.personal_id := coalesce(nullif(x->>'personal_id',''), b.personal_id);
      r := padel.colocar_bloque(b, false, v_txt);
      b := jsonb_populate_record(null::padel_bloques, v_antes);
      perform padel.avisar_cambio(b, r);
      v_cambios := jsonb_build_object('antes', padel.foto(b), 'despues', padel.foto(r));
    elsif k = 'programar_mantenimiento' and e.cancha_id is not null then
      b := padel.armar_bloque(jsonb_build_object('tipo','mantenimiento','cancha_id',e.cancha_id,'tarea_id',x->>'tarea_id','personal_id',x->>'personal_id','fecha',x->>'fecha','hora',x->>'hora'));
      r := padel.colocar_bloque(b, false, v_txt); v_cambios := jsonb_build_object('despues', padel.foto(r));
    elsif k = 'registrar_mantenimiento' and e.cancha_id is not null then
      perform padel.hacer_mantenimiento(e.cancha_id, x->>'tarea_id', x->>'personal_id', null);
      v_cambios := jsonb_build_object('despues', jsonb_build_object('horas', 0));
    elsif k = 'ampliar_cupo' and e.grupo_id is not null then
      update padel_grupos set cupo = cupo + 1, revision = revision + 1 where id = e.grupo_id returning * into g;
      v_cambios := jsonb_build_object('antes', jsonb_build_object('cupo', g.cupo - 1), 'despues', jsonb_build_object('cupo', g.cupo, 'promovido', padel.promover_espera(g)));
    elsif k = 'cambiar_grupo' and e.grupo_id is not null then
      select * into g from padel_grupos where id = (x->>'grupo_id')::uuid and not archivado for update;
      select * into i from padel_inscripciones where grupo_id = e.grupo_id and estado = 'En espera' order by orden limit 1;
      if g.id is null or i.id is null or g.nivel_id <> (select nivel_id from padel_grupos where id = e.grupo_id) or
         (select count(*) from padel_inscripciones where grupo_id = g.id and estado = 'Inscripto') >= g.cupo or
         exists (select 1 from padel_inscripciones where grupo_id = g.id and jugador_id = i.jugador_id and estado <> 'Baja') then
        perform padel.rechazar('ALTERNATIVA_VENCIDA', 'Esa alternativa ya no es viable. Actualizá la bandeja.'); end if;
      update padel_inscripciones set estado = 'Baja' where id = i.id;
      insert into padel_inscripciones (grupo_id, jugador_id, estado, cuota, creado_en) values (g.id, i.jugador_id, 'Inscripto', i.cuota, padel.ahora());
      update padel_grupos set revision = revision + 1 where id in (g.id, e.grupo_id);
      v_cambios := jsonb_build_object('antes', jsonb_build_object('grupo', e.grupo_id), 'despues', jsonb_build_object('grupo', g.id));
    else perform padel.rechazar('ALTERNATIVA_VENCIDA', 'Elegí una de las alternativas de la lista.');
    end if;
    update padel_excepciones set estado = 'Resuelta', resuelto_por = auth.uid(), resuelto_en = padel.ahora(), motivo = v_txt, cambios = v_cambios, revision = e.revision + 1 where id = e.id;
    perform padel.evento('excepcion', e.id::text, 'resuelta', jsonb_build_object('estado','Abierta'), jsonb_build_object('estado','Resuelta') || v_cambios, coalesce(x->>'texto', k), v_txt);
    -- Se resolvió para una persona. Si queda gente en espera, el pedido sigue abierto en una excepción nueva.
    if e.grupo_id is not null and exists (select 1 from padel_inscripciones where grupo_id = e.grupo_id and estado = 'En espera') then
      perform padel.abrir_excepcion('demanda', (select nombre from padel_grupos where id = e.grupo_id) || ' tiene el cupo completo y alumnos en lista de espera', null, null, e.grupo_id);
    end if;
    return jsonb_build_object('entidad','excepcion','id',e.id,'mensaje','Excepción resuelta. Quedó registrada con tu motivo.');

  when 'marcar_avisado' then
    update padel_avisos set avisado_en = padel.ahora(), avisado_por = auth.uid() where id = (d->>'aviso_id')::uuid and avisado_en is null returning id into v_id;
    if v_id is null then perform padel.rechazar('TRANSICION_INVALIDA', 'Ese aviso ya estaba marcado.'); end if;
    perform padel.evento('aviso', v_id::text, 'avisado', null, null, 'Aviso enviado a mano');
    return jsonb_build_object('entidad','aviso','id',v_id,'mensaje','Marcado como avisado.');

  -- Personal ------------------------------------------------------------------------
  when 'guardar_personal' then
    select * into p from padel_personal where id = d->>'personal_id' for update;
    if p.id is not null then perform padel.exigir_revision(p.revision, p_rev, 'La ficha de ' || p.nombre); end if;
    v_num := (d->>'tarifa_hora')::numeric;
    if v_num is null or v_num <= 0 then perform padel.rechazar('DATOS_INVALIDOS', 'La tarifa por hora tiene que ser mayor que cero.'); end if;
    if length(trim(coalesce(d->>'nombre',''))) < 2 then perform padel.rechazar('FALTA_NOMBRE', 'Escribí el alias de la persona.'); end if;
    if (d->>'horas_max_dia')::numeric not between 1 and 16 or padel.entero(d,'descanso_min') not between 0 and 240 then
      perform padel.rechazar('DATOS_INVALIDOS', 'Las horas por día van de 1 a 16 y el descanso de 0 a 240 minutos.'); end if;
    if exists (select 1 from padel_personal where lower(nombre) = lower(trim(d->>'nombre')) and id is distinct from p.id) then
      perform padel.rechazar('NOMBRE_REPETIDO', 'Ya hay una persona con ese alias.'); end if;
    v_antes := case when p.id is null then null else to_jsonb(p) end;
    if p.id is null then
      insert into padel_personal (id, nombre, puesto, horas_max_dia, descanso_min)
      values (substr(gen_random_uuid()::text, 1, 8), trim(d->>'nombre'), d->>'puesto', (d->>'horas_max_dia')::numeric, padel.entero(d,'descanso_min')) returning * into p;
    else
      if coalesce((d->>'archivado')::boolean, false) and not p.archivado and exists (select 1 from padel_bloques where personal_id = p.id and estado = 'Confirmada' and inicio > padel.ahora()) then
        perform padel.rechazar('PERSONAL_CON_BLOQUES', p.nombre || ' tiene bloques agendados. Reasignalos antes de archivar la ficha.'); end if;
      update padel_personal set nombre = trim(d->>'nombre'), horas_max_dia = (d->>'horas_max_dia')::numeric, descanso_min = padel.entero(d,'descanso_min'),
        archivado = coalesce((d->>'archivado')::boolean, archivado), revision = revision + 1 where id = p.id returning * into p;
    end if;
    insert into padel_tarifas values (p.id, v_num) on conflict (personal_id) do update set tarifa_hora = excluded.tarifa_hora;
    delete from padel_personal_niveles where personal_id = p.id;
    insert into padel_personal_niveles select p.id, jsonb_array_elements_text(d->'niveles') where p.puesto = 'profesor';
    delete from padel_personal_sectores where personal_id = p.id;
    insert into padel_personal_sectores select p.id, jsonb_array_elements_text(d->'sectores');
    -- Quitar un nivel o un sector no puede dejar bloques futuros a cargo de quien ya no los tiene habilitados.
    for b in select * from padel_bloques where personal_id = p.id and estado = 'Confirmada' and inicio > padel.ahora() order by inicio loop
      if (b.nivel_id is not null and not exists (select 1 from padel_personal_niveles where personal_id = p.id and nivel_id = b.nivel_id))
        or not exists (select 1 from padel_personal_sectores q join padel_canchas z on z.sector_id = q.sector_id where q.personal_id = p.id and z.id = b.cancha_id) then
        perform padel.rechazar('PERSONAL_CON_BLOQUES', p.nombre || ' tiene ' || padel.nombre_bloque(b) || ' el ' || padel.dia(b.inicio) || ' ' ||
          padel.tramo(b.inicio, b.fin) || ' y necesita ese nivel y sector. Reasigná el bloque antes de quitarlos.', jsonb_build_object('bloque_id', b.id)); end if;
    end loop;
    perform padel.evento('personal', p.id, 'ficha', v_antes, to_jsonb(p) || jsonb_build_object('niveles', d->'niveles', 'sectores', d->'sectores'), 'Ficha guardada. No cambia lo ya dictado');
    return jsonb_build_object('entidad','personal','id',p.id,'mensaje','Ficha de ' || p.nombre || ' guardada.');

  when 'guardar_ausencia' then
    select * into p from padel_personal where id = d->>'personal_id' for update;
    if p.id is null then perform padel.rechazar('NO_EXISTE', 'Esa persona no existe.'); end if;
    perform padel.exigir_revision(p.revision, p_rev, 'La ficha de ' || p.nombre);
    if (d->>'hasta')::date < (d->>'desde')::date then perform padel.rechazar('DATOS_INVALIDOS', 'La fecha final es anterior a la inicial.'); end if;
    insert into padel_ausencias (personal_id, desde, hasta, motivo) values (p.id, (d->>'desde')::date, (d->>'hasta')::date, padel.exigir_motivo(d->>'motivo')) returning id into v_id;
    update padel_personal set revision = revision + 1 where id = p.id;
    perform padel.evento('personal', p.id, 'ausencia', null, d - 'personal_id', p.nombre || ' no está disponible', d->>'motivo');
    v_int := 0;
    for b in select * from padel_bloques where personal_id = p.id and estado = 'Confirmada' and inicio > padel.ahora() and inicio::date between (d->>'desde')::date and (d->>'hasta')::date loop
      perform padel.abrir_excepcion('ausencia', padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' ' || padel.tramo(b.inicio, b.fin) || ' quedó sin profesor: ' || p.nombre || ' no está', b.id, null, null);
      v_int := v_int + 1;
    end loop;
    return jsonb_build_object('entidad','personal','id',p.id,'mensaje','Ausencia cargada. ' || case when v_int = 0 then 'No tenía bloques esos días.' else 'Hay ' || padel.bloques(v_int) || ' para resolver en Excepciones.' end);

  when 'anular_ausencia' then
    update padel_ausencias set anulada = true where id = (d->>'ausencia_id')::uuid and not anulada returning personal_id into k;
    if k is null then perform padel.rechazar('NO_EXISTE', 'Esa ausencia ya no está activa.'); end if;
    update padel_personal set revision = revision + 1 where id = k returning * into p;
    perform padel.evento('personal', k, 'ausencia anulada', null, null, p.nombre || ' vuelve a estar disponible');
    perform padel.cerrar_excepcion(q.id, 'Se anuló la ausencia de ' || p.nombre, jsonb_build_object('antes', padel.foto(z), 'despues', padel.foto(z)))
      from padel_excepciones q join padel_bloques z on z.id = q.bloque_id
     where q.causa = 'ausencia' and q.estado = 'Abierta' and z.personal_id = k
       and not exists (select 1 from padel_ausencias w where w.personal_id = k and not w.anulada and z.inicio::date between w.desde and w.hasta);
    return jsonb_build_object('entidad','personal','id',k,'mensaje','Ausencia anulada.');

  -- Configuración --------------------------------------------------------------------
  when 'guardar_config' then
    select revision, valor into v_int, v_num from padel_config where clave = d->>'clave' for update;
    if v_int is null then perform padel.rechazar('NO_EXISTE', 'Ese parámetro no existe.'); end if;
    perform padel.exigir_revision(v_int, p_rev, 'El parámetro');
    if not exists (select 1 from padel_config where clave = d->>'clave' and (d->>'valor')::numeric between minimo and maximo) then
      perform padel.rechazar('DATOS_INVALIDOS', (select 'El valor va de ' || padel.num(minimo) || ' a ' || padel.num(maximo) || '.' from padel_config where clave = d->>'clave')); end if;
    if d->>'clave' <> 'horas_seguidas_max' and (d->>'valor')::numeric <> trunc((d->>'valor')::numeric) then
      perform padel.rechazar('DATOS_INVALIDOS', 'Ese valor va sin decimales.'); end if;
    update padel_config set valor = (d->>'valor')::numeric, revision = revision + 1 where clave = d->>'clave';
    if padel.cfg('apertura') >= padel.cfg('cierre') or padel.cfg('pico_desde') not between padel.cfg('apertura') and padel.cfg('cierre') then
      perform padel.rechazar('DATOS_INVALIDOS', 'La apertura va antes del cierre, y la franja pico empieza entre las dos.'); end if;
    perform padel.evento('config', d->>'clave', 'valor', to_jsonb(v_num), d->'valor', 'Rige para lo nuevo. Lo confirmado conserva sus valores');
    return jsonb_build_object('entidad','config','id',d->>'clave','mensaje','Guardado. Rige para lo nuevo; lo confirmado conserva sus valores.');

  when 'guardar_precio' then
    select revision, precio into v_int, v_monto from padel_precios where deporte = d->>'deporte' and duracion = padel.entero(d,'duracion') and franja = d->>'franja' for update;
    if v_int is null then perform padel.rechazar('NO_EXISTE', 'Ese precio no existe.'); end if;
    perform padel.exigir_revision(v_int, p_rev, 'El precio');
    if coalesce(padel.entero(d,'precio'), 0) not between 1 and 100000 then perform padel.rechazar('DATOS_INVALIDOS', 'El precio va de 1 a 100000 pesos.'); end if;
    update padel_precios set precio = padel.entero(d,'precio'), revision = revision + 1 where deporte = d->>'deporte' and duracion = padel.entero(d,'duracion') and franja = d->>'franja';
    perform padel.evento('config', 'precio ' || (d->>'deporte') || ' ' || (d->>'duracion') || ' ' || (d->>'franja'), 'precio', to_jsonb(v_monto), d->'precio', 'Rige para reservas nuevas');
    return jsonb_build_object('entidad','config','id','precio','mensaje','Precio guardado. Rige para reservas nuevas.');

  when 'guardar_nivel' then
    select * into n from padel_niveles where id = d->>'nivel_id' for update;
    if n.id is null then perform padel.rechazar('NO_EXISTE', 'Ese nivel no existe.'); end if;
    perform padel.exigir_revision(n.revision, p_rev, 'El nivel');
    if coalesce(padel.entero(d,'cuota'), 0) not between 1 and 100000 then perform padel.rechazar('DATOS_INVALIDOS', 'La cuota va de 1 a 100000 pesos.'); end if;
    update padel_niveles set cuota = padel.entero(d,'cuota'), revision = revision + 1 where id = n.id;
    perform padel.evento('config', 'cuota ' || n.id, 'cuota', to_jsonb(n.cuota), d->'cuota', 'Rige para inscripciones nuevas');
    return jsonb_build_object('entidad','config','id',n.id,'mensaje','Cuota guardada. Rige para inscripciones nuevas.');

  -- Liquidación -------------------------------------------------------------------------
  when 'cerrar_mes' then
    k := d->>'periodo';
    if k is null or k !~ '^\d{4}-(0[1-9]|1[0-2])$' then perform padel.rechazar('DATOS_INVALIDOS', 'Elegí el mes.'); end if;
    v_fecha := (k || '-01')::date;
    if exists (select 1 from padel_liquidaciones where periodo = k) then perform padel.rechazar('MES_CERRADO', 'Ese mes ya está liquidado.'); end if;
    if padel.ahora() < v_fecha + interval '1 month' then perform padel.rechazar('TODAVIA_NO', 'El mes todavía no terminó. Se puede cerrar desde el ' || to_char(v_fecha + interval '1 month', 'FMDD/FMMM') || '.'); end if;
    select count(*) into v_int from padel_bloques where estado in ('Pendiente','Confirmada','Desplazada') and inicio >= v_fecha and inicio < v_fecha + interval '1 month';
    if v_int > 0 then perform padel.rechazar('BLOQUES_SIN_CERRAR', case v_int when 1 then 'Queda 1 bloque' else 'Quedan ' || v_int || ' bloques' end || ' de ese mes sin cerrar. En la grilla, marcá cada uno como Jugada, Ausente, Dictada, Realizada o Cancelada.', jsonb_build_object('cantidad', v_int)); end if;
    if not exists (select 1 from padel_horas where periodo = k) then perform padel.rechazar('SIN_DATOS', 'Ese mes no tiene horas para liquidar.'); end if;
    insert into padel_liquidaciones select k, padel.ahora(), auth.uid(), sum(horas), sum(importe) from padel_horas where periodo = k returning importe into v_num;
    perform padel.evento('liquidacion', k, 'cerrada', null, jsonb_build_object('importe', v_num), 'El mes quedó en solo lectura');
    return jsonb_build_object('entidad','liquidacion','id',k,'mensaje','Mes cerrado por $' || padel.num(v_num) || '. Quedó en solo lectura.');

  when 'crear_ajuste' then
    if not exists (select 1 from padel_liquidaciones where periodo = d->>'periodo') then perform padel.rechazar('MES_ABIERTO', 'Los ajustes son para meses ya cerrados.'); end if;
    if length(trim(coalesce(d->>'motivo',''))) < 10 then perform padel.rechazar('FALTA_MOTIVO', 'Explicá el ajuste en al menos 10 caracteres.'); end if;
    if coalesce((d->>'importe')::numeric, 0) = 0 then perform padel.rechazar('DATOS_INVALIDOS', 'El importe del ajuste no puede ser cero.'); end if;
    if nullif(d->>'bloque_id','') is not null and not exists (select 1 from padel_horas where bloque_id = (d->>'bloque_id')::uuid and personal_id = d->>'personal_id' and periodo = d->>'periodo') then
      perform padel.rechazar('DATOS_INVALIDOS', 'Ese bloque no está en la liquidación de esa persona en ese mes.'); end if;
    insert into padel_ajustes (periodo, personal_id, bloque_id, horas, importe, motivo, creado_por, creado_en)
    values (d->>'periodo', d->>'personal_id', nullif(d->>'bloque_id','')::uuid, coalesce((d->>'horas')::numeric, 0), (d->>'importe')::numeric, trim(d->>'motivo'), auth.uid(), padel.ahora()) returning * into a;
    perform padel.evento('ajuste', a.id::text, 'propuesto', null, jsonb_build_object('periodo',a.periodo,'importe',a.importe), 'Todavía no cambia la liquidación', a.motivo);
    return jsonb_build_object('entidad','ajuste','id',a.id,'mensaje','Ajuste propuesto. Falta aplicarlo.');

  when 'decidir_ajuste' then
    select * into a from padel_ajustes where id = (d->>'ajuste_id')::uuid for update;
    if a.id is null then perform padel.rechazar('NO_EXISTE', 'Ese ajuste no existe.'); end if;
    perform padel.exigir_revision(a.revision, p_rev, 'El ajuste');
    if a.estado <> 'Pendiente' then perform padel.rechazar('PLAN_DECIDIDO', 'Ese ajuste ya está ' || a.estado || '.'); end if;
    v_txt := case when (d->>'aplicar')::boolean then 'Aplicado' else 'Rechazado' end;
    update padel_ajustes set estado = v_txt, decidido_por = auth.uid(), decidido_en = padel.ahora(), decision = padel.exigir_motivo(d->>'motivo'), revision = revision + 1 where id = a.id;
    perform padel.evento('ajuste', a.id::text, lower(v_txt), jsonb_build_object('estado','Pendiente'), jsonb_build_object('estado',v_txt,'importe',a.importe), 'El cierre original no se reescribe', d->>'motivo');
    return jsonb_build_object('entidad','ajuste','id',a.id,'mensaje','Ajuste ' || lower(v_txt) || '. El cierre original no cambió.');
  end case;
end $$;

-- ───────────── Puerta de entrada ─────────────

create function public.padel_comando(p_id uuid, p_tipo text, p_revision int, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, padel, pg_temp as $$
declare v_actor uuid := auth.uid(); v_huella text; v_prev padel_comandos; v_res jsonb; v_rev int; m text; det text; cons text; v_datos jsonb := coalesce(p_datos, '{}');
begin
  if v_actor is null or padel.rol() is null then
    raise exception using errcode = '42501', message = 'Tenés que ingresar con una cuenta del club.'; end if;
  if not exists (select 1 from padel_permisos where comando = p_tipo and rol = padel.rol()) then
    raise exception using errcode = '42501', message = 'Tu rol no tiene permiso para esta acción.'; end if;
  if p_id is null or length(v_datos::text) > 100000 then
    raise exception using errcode = '22023', message = 'Comando mal formado.'; end if;

  -- Un comando por vez: el segundo espera y valida sobre lo que dejó el primero.
  perform 1 from padel_agenda where id = 1 for update;

  v_huella := md5(p_tipo || '|' || coalesce(p_revision::text, '-') || '|' || v_datos::text);
  select * into v_prev from padel_comandos where id = p_id;
  if v_prev.id is not null then
    if v_prev.actor = v_actor and v_prev.huella = v_huella then return v_prev.resultado || '{"repetido":true}'; end if;
    return jsonb_build_object('ok', false, 'codigo', 'COMANDO_REUTILIZADO', 'mensaje', 'Ese id de comando ya se usó con otros datos. No se escribió nada.');
  end if;

  insert into padel_comandos (id, tipo, actor, instante, revision_esperada, datos, huella, estado)
  values (p_id, p_tipo, v_actor, padel.ahora(), p_revision, v_datos, v_huella, 'Aplicado');
  perform set_config('padel.comando', p_id::text, true);

  begin
    v_res := jsonb_build_object('ok', true) || padel.ejecutar(p_tipo, p_revision, v_datos);
    update padel_agenda set revision = revision + 1 where id = 1 returning revision into v_rev;
    v_res := v_res || jsonb_build_object('agenda_revision', v_rev);
    update padel_comandos set resultado = v_res, entidad = v_res->>'entidad', entidad_id = v_res->>'id', agenda_revision = v_rev where id = p_id;
    return v_res;
  exception
    -- Acá ya se deshizo todo lo escrito por el comando. Solo queda registrado el rechazo.
    when sqlstate 'PD001' then
      get stacked diagnostics m = message_text, det = pg_exception_detail;
      v_res := jsonb_build_object('ok', false, 'mensaje', m) || det::jsonb;
    when exclusion_violation then
      get stacked diagnostics cons = constraint_name;
      v_res := jsonb_build_object('ok', false, 'codigo', case when cons like 'cancha%' then 'SUPERPOSICION_CANCHA' else 'SUPERPOSICION_PROFESOR' end,
        'mensaje', case when cons like 'cancha%' then 'Esa cancha ya está tomada en ese horario.' else 'Esa persona ya tiene otro bloque en ese horario.' end);
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range
      or not_null_violation or foreign_key_violation or check_violation or invalid_parameter_value then
      v_res := jsonb_build_object('ok', false, 'codigo', 'DATOS_INVALIDOS', 'mensaje', 'Hay datos incompletos o con formato inválido. Revisá el formulario.');
  end;
  update padel_comandos set estado = 'Rechazado', resultado = v_res where id = p_id;
  return v_res;
end $$;
