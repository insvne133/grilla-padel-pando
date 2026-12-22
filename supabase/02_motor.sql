-- Pando Padel Club · 02 · Motor de reglas
-- Toda escritura entra por public.padel_comando(). Las tablas no aceptan INSERT, UPDATE ni DELETE directos.

-- ───────────── Utilidades ─────────────

-- Reloj del club. Las pruebas lo fijan con SET padel.reloj; la API no puede tocar esa variable.
create function padel.ahora() returns timestamp language sql stable as $$
  select coalesce(nullif(current_setting('padel.reloj', true), '')::timestamp,
                  now() at time zone 'America/Montevideo')
$$;

create function padel.rol() returns text language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select rol from padel_perfiles where user_id = auth.uid()
$$;
create function padel.mi_personal() returns text language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select id from padel_personal where user_id = auth.uid()
$$;
create function padel.mi_jugador() returns uuid language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select id from padel_jugadores where user_id = auth.uid()
$$;
create function padel.es_staff() returns boolean language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select coalesce(padel.rol() in ('direccion','recepcion'), false)
$$;

-- Rechazo de negocio: código estable, mensaje para la pantalla y detalle para resaltar el conflicto.
create function padel.rechazar(p_codigo text, p_mensaje text, p_detalle jsonb default '{}') returns void
language plpgsql as $$
begin
  raise exception using errcode = 'PD001', message = p_mensaje,
    detail = (jsonb_build_object('codigo', p_codigo) || coalesce(p_detalle, '{}'))::text;
end $$;

create function padel.cfg(p_clave text) returns numeric language sql stable
set search_path = pg_catalog, public as $$ select valor from padel_config where clave = p_clave $$;

create function padel.horas(p_inicio timestamp, p_fin timestamp) returns numeric language sql immutable as $$
  select round(extract(epoch from p_fin - p_inicio)::numeric / 3600, 2)
$$;

-- "21", "22:30" y "24" para la medianoche del cierre.
create function padel.hh(p timestamp, p_es_fin boolean default false) returns text language sql immutable as $$
  select case when p_es_fin and p::time = '00:00' then '24'
              when extract(minute from p) = 0 then to_char(p, 'FMHH24')
              else to_char(p, 'FMHH24:MI') end
$$;
create function padel.tramo(p_inicio timestamp, p_fin timestamp) returns text language sql immutable as $$
  select 'de ' || padel.hh(p_inicio) || ' a ' || padel.hh(p_fin, true)
$$;
create function padel.dia(p timestamp) returns text language sql immutable as $$
  select (array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'])[extract(isodow from p)::int]
         || ' ' || to_char(p, 'FMDD/FMMM')
$$;
create function padel.num(p numeric) returns text language sql immutable as $$
  select replace(trim_scale(p)::text, '.', ',')
$$;

create function padel.nombre_bloque(b public.padel_bloques) returns text language sql stable
set search_path = pg_catalog, public as $$
  select case b.tipo
    when 'torneo' then (select nombre from padel_torneos where id = b.torneo_id)
    when 'escuela' then (select nombre from padel_grupos where id = b.grupo_id)
    when 'clase' then (select nombre from padel_grupos where id = b.grupo_id)
    when 'particular' then 'Clase particular'
    when 'mantenimiento' then (select nombre from padel_tareas where id = b.tarea_id)
    else 'Alquiler' end
$$;

create function padel.evento(p_entidad text, p_id text, p_tipo text, p_antes jsonb, p_despues jsonb,
                             p_efecto text, p_motivo text default null) returns void
language sql set search_path = pg_catalog, public, padel as $$
  insert into padel_eventos (comando_id, entidad, entidad_id, tipo, antes, despues, efecto, motivo, actor, instante)
  values (current_setting('padel.comando')::uuid, p_entidad, p_id, p_tipo, p_antes, p_despues, p_efecto, p_motivo,
          auth.uid(), padel.ahora())
$$;

-- Lo que se guarda como estado anterior y nuevo de un bloque.
create function padel.foto(b public.padel_bloques) returns jsonb language sql stable as $$
  select jsonb_build_object('estado', b.estado, 'cancha', b.cancha_id, 'personal', b.personal_id,
    'inicio', b.inicio, 'fin', b.fin, 'precio', b.precio, 'revision', b.revision)
$$;

create function padel.exigir_revision(p_vigente int, p_esperada int, p_que text) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  if p_esperada is distinct from p_vigente then
    perform padel.rechazar('REVISION_DESACTUALIZADA',
      p_que || ' cambió mientras lo mirabas (tenías la revisión ' || coalesce(p_esperada::text, '—') ||
      ' y ahora está en la ' || p_vigente || '). Actualizá los datos y volvé a intentar.',
      jsonb_build_object('revision_vigente', p_vigente));
  end if;
end $$;

create function padel.exigir_mes_abierto(p timestamp) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  if exists (select 1 from padel_liquidaciones where periodo = to_char(p, 'YYYY-MM')) then
    perform padel.rechazar('MES_CERRADO', 'El mes ' || to_char(p, 'MM/YYYY') ||
      ' ya está liquidado y es de solo lectura. Para corregirlo, creá un ajuste vinculado en Liquidación.');
  end if;
end $$;

create function padel.exigir_transicion(b public.padel_bloques, p_hacia text) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  if not exists (select 1 from padel_transiciones where tipo = b.tipo and desde = b.estado and hacia = p_hacia) then
    perform padel.rechazar('TRANSICION_INVALIDA', padel.nombre_bloque(b) || ' está en ' || b.estado ||
      ' y desde ahí no puede pasar a ' || p_hacia || '.', jsonb_build_object('bloque_id', b.id));
  end if;
end $$;

-- ───────────── Cálculos ─────────────

-- La franja la define la hora de inicio.
create function padel.franja(p_inicio timestamp) returns text language sql stable as $$
  select case when extract(isodow from p_inicio) >= 6 or extract(hour from p_inicio) >= padel.cfg('pico_desde')
              then 'pico' else 'valle' end
$$;

create function padel.precio_alquiler(p_deporte text, p_inicio timestamp, p_duracion int, p_jugadores int)
returns jsonb language plpgsql stable set search_path = pg_catalog, public, padel as $$
declare v_franja text := padel.franja(p_inicio); v_precio int; v_red int := padel.cfg('redondeo'); v_por int;
begin
  select precio into v_precio from padel_precios
   where deporte = p_deporte and duracion = p_duracion and franja = v_franja;
  if v_precio is null then
    perform padel.rechazar('DURACION_INVALIDA', case when p_deporte = 'pickleball'
      then 'Pickleball se alquila solo por 60 minutos.' else 'Los alquileres son de 60 o 90 minutos.' end);
  end if;
  if p_jugadores is null or p_jugadores not between 2 and 4 then
    perform padel.rechazar('JUGADORES_INVALIDOS', 'El alquiler es para 2 a 4 jugadores.');
  end if;
  v_por := ceil(v_precio::numeric / p_jugadores / v_red) * v_red;
  return jsonb_build_object('franja', v_franja, 'precio', v_precio, 'por_jugador', v_por,
    'diferencia', v_por * p_jugadores - v_precio, 'sena', round(v_precio * padel.cfg('sena_pct') / 100));
end $$;

create function padel.horas_uso(p_cancha text) returns numeric language sql stable
set search_path = pg_catalog, public as $$
  select coalesce(sum(horas), 0) from padel_uso where cancha_id = p_cancha
$$;

-- Horas que va a tener la cancha cuando empiece un bloque: lo ya usado más lo agendado antes,
-- contando desde el último mantenimiento programado que reinicia el contador.
-- Uno que ya debería estar hecho y nadie registró no cuenta: el contador sigue vencido.
create function padel.uso_proyectado(p_cancha text, p_inicio timestamp, p_excluir uuid) returns numeric
language sql stable set search_path = pg_catalog, public, padel as $$
  with corte as (
    select max(b.fin) as fin from padel_bloques b join padel_tareas t on t.id = b.tarea_id
     where b.cancha_id = p_cancha and b.tipo = 'mantenimiento' and b.estado = 'Confirmada'
       and t.reinicia_uso and b.fin <= p_inicio and b.fin > padel.ahora() and b.id is distinct from p_excluir)
  select case when (select fin from corte) is null then padel.horas_uso(p_cancha) else 0 end
    + coalesce((select sum(padel.horas(b.inicio, b.fin)) from padel_bloques b
        where b.cancha_id = p_cancha and b.estado in ('Pendiente','Confirmada') and b.tipo <> 'mantenimiento'
          and b.fin <= p_inicio and b.id is distinct from p_excluir
          and b.inicio >= coalesce((select fin from corte), '-infinity')), 0)
$$;

-- ───────────── Reglas de un bloque ─────────────
-- Cada función devuelve la lista de problemas. El motor rechaza con el primero;
-- la pantalla los muestra todos mientras se completa el formulario.

create function padel.problema(p_codigo text, p_mensaje text, p_bloque uuid default null, p_desplazable boolean default false)
returns jsonb language sql immutable as $$
  select jsonb_build_object('codigo', p_codigo, 'mensaje', p_mensaje, 'bloque_id', p_bloque, 'desplazable', p_desplazable)
$$;

create function padel.es_intocable(b public.padel_bloques) returns boolean language sql immutable as $$
  select b.tipo = 'escuela' and extract(isodow from b.inicio) = 6
     and b.inicio::time < '12:00' and b.fin::time > '09:00'
$$;

create function padel.revisar_cancha(b public.padel_bloques) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, padel as $$
declare
  v jsonb := '[]'; c padel_canchas; o padel_bloques; v_dep text; v_dur int := extract(epoch from b.fin - b.inicio) / 60;
  v_prio int; v_prio_o int; v_uso numeric; v_dur_ok int; v_ult padel_bloques; v_antes boolean;
begin
  select * into c from padel_canchas where id = b.cancha_id;
  if c.id is null then return jsonb_build_array(padel.problema('CANCHA_INEXISTENTE', 'Elegí una cancha.')); end if;
  select prioridad into v_prio from padel_prioridades where tipo = b.tipo;

  if extract(minute from b.inicio) not in (0, 30) or extract(second from b.inicio) <> 0 then
    v := v || padel.problema('HORA_INVALIDA', 'La hora de inicio va en múltiplos de 30 minutos.');
  elsif extract(minute from b.fin) not in (0, 30) then
    v := v || padel.problema('HORA_INVALIDA', 'La hora de fin va en múltiplos de 30 minutos.');
  end if;
  if b.inicio < b.inicio::date + make_interval(hours => padel.cfg('apertura')::int)
     or b.fin > b.inicio::date + make_interval(hours => padel.cfg('cierre')::int) then
    v := v || padel.problema('FUERA_DE_HORARIO', 'El complejo abre de ' || padel.num(padel.cfg('apertura')) || ' a ' ||
      padel.num(padel.cfg('cierre')) || ' y el bloque va ' || padel.tramo(b.inicio, b.fin) || '.');
  end if;
  if b.inicio <= padel.ahora() then
    v := v || padel.problema('EN_EL_PASADO', 'Ese horario ya pasó. Elegí uno desde ahora en adelante.');
  end if;

  -- Deporte y duración según la actividad
  if b.nivel_id is not null then select deporte, duracion into v_dep, v_dur_ok from padel_niveles where id = b.nivel_id;
  elsif b.tipo = 'mantenimiento' then select deporte, duracion into v_dep, v_dur_ok from padel_tareas where id = b.tarea_id; end if;
  if b.tipo = 'particular' then v_dur_ok := 60; end if;
  -- Un alquiler conserva precio y duración al moverse: tiene que seguir en una cancha del mismo deporte.
  if b.tipo = 'alquiler' then
    select k.deporte into v_dep from padel_bloques x join padel_canchas k on k.id = x.cancha_id where x.id = b.id; end if;
  if v_dep is not null and v_dep <> c.deporte then
    v := v || padel.problema('DEPORTE_INCOMPATIBLE', c.nombre || ' es de ' || replace(c.deporte, 'padel', 'pádel') ||
      ' y esta actividad es de ' || replace(v_dep, 'padel', 'pádel') || '.');
  end if;
  if v_dur_ok is not null and v_dur <> v_dur_ok then
    v := v || padel.problema('DURACION_INVALIDA', padel.nombre_bloque(b) || ' dura ' || v_dur_ok || ' minutos, no ' || v_dur || '.');
  end if;

  -- Estado de la cancha y mantenimiento vencido
  if c.estado = 'Cerrada' then
    v := v || padel.problema('CANCHA_CERRADA', c.nombre || ' está cerrada y no acepta bloques.');
  elsif b.tipo <> 'mantenimiento' then
    v_uso := padel.horas_uso(c.id);
    if c.estado = 'En mantenimiento' then
      v := v || padel.problema('MANTENIMIENTO_VENCIDO', 'Mantenimiento vencido: ' || c.nombre || ' lleva ' || padel.num(v_uso) ||
        ' h de uso y su umbral es ' || padel.num(c.umbral_horas) || ' h. Registrá el mantenimiento para volver a habilitarla.');
    elsif padel.uso_proyectado(c.id, b.inicio, b.id) >= c.umbral_horas then
      select * into v_ult from padel_bloques x where x.cancha_id = c.id and x.estado in ('Pendiente','Confirmada')
         and x.tipo <> 'mantenimiento' and x.fin <= b.inicio and x.id is distinct from b.id order by x.fin desc limit 1;
      v := v || padel.problema('MANTENIMIENTO_VENCIDO', 'Mantenimiento vencido: ' || c.nombre || ' llega a ' ||
        padel.num(padel.uso_proyectado(c.id, b.inicio, b.id)) || ' h de uso antes de las ' || padel.hh(b.inicio) ||
        case when v_ult.id is not null then ', contando ' || padel.nombre_bloque(v_ult) || ' del ' || padel.dia(v_ult.inicio) ||
          ' ' || padel.tramo(v_ult.inicio, v_ult.fin) else '' end ||
        ', y su umbral es ' || padel.num(c.umbral_horas) || ' h. Hay que registrar el mantenimiento antes.', v_ult.id);
    end if;
  end if;

  -- El Sector A los sábados de 9 a 12 es de la escuela aunque todavía no haya grupos cargados
  if b.tipo <> 'escuela' and c.sector_id = 'A' and extract(isodow from b.inicio) = 6
     and b.inicio < b.inicio::date + time '12:00' and b.fin > b.inicio::date + time '09:00' then
    v := v || padel.problema('ESCUELA_INTOCABLE', c.nombre || ' es de la escuela de menores los sábados de 9 a 12. Ni un torneo la desplaza.');
  end if;

  -- Superposición en la cancha
  for o in select * from padel_bloques x where x.cancha_id = b.cancha_id and x.ocupa and x.rango && tsrange(b.inicio, b.fin)
           and x.id is distinct from b.id order by x.inicio loop
    select prioridad into v_prio_o from padel_prioridades where tipo = o.tipo;
    if padel.es_intocable(o) then
      if b.tipo = 'escuela' then
        v := v || padel.problema('SUPERPOSICION_CANCHA', c.nombre || ' ya está tomada por ' || padel.nombre_bloque(o) || ' ' || padel.tramo(o.inicio, o.fin) || '.', o.id);
      end if; -- para los demás tipos ya lo dijo ESCUELA_INTOCABLE
    elsif v_prio_o <= v_prio or o.estado in ('Jugada','Dictada','Realizada') then
      v := v || padel.problema('SUPERPOSICION_CANCHA', c.nombre || ' ya está tomada por ' || padel.nombre_bloque(o) || ' ' ||
        padel.tramo(o.inicio, o.fin) || ' (prioridad ' || v_prio_o || ', igual o mayor que la ' || v_prio || ' de este bloque).', o.id);
    else
      v := v || padel.problema('SUPERPOSICION_DESPLAZABLE', c.nombre || ' ya está tomada por ' || padel.nombre_bloque(o) || ' ' ||
        padel.tramo(o.inicio, o.fin) || '. Tiene menor prioridad: dirección puede desplazarlo aplicando una propuesta.', o.id, true);
    end if;
  end loop;
  return v;
end $$;

create function padel.revisar_personal(b public.padel_bloques) returns jsonb
language plpgsql stable set search_path = pg_catalog, public, padel as $$
declare
  v jsonb := '[]'; p padel_personal; c padel_canchas; o padel_bloques; a padel_ausencias;
  v_total numeric; v_seguidas numeric := 0; v_fin timestamp; v_max numeric := padel.cfg('horas_seguidas_max'); r record;
  v_nuevo boolean := false; v_falta boolean := false;
begin
  if b.personal_id is null then
    if b.tipo in ('clase','escuela','particular') then
      return jsonb_build_array(padel.problema('FALTA_PROFESOR', 'Una clase necesita cancha y profesor. Elegí un profesor.'));
    elsif b.tipo = 'mantenimiento' then
      return jsonb_build_array(padel.problema('FALTA_PERSONAL', 'Elegí quién hace el mantenimiento.'));
    end if;
    return v;
  end if;
  select * into p from padel_personal where id = b.personal_id;
  select * into c from padel_canchas where id = b.cancha_id;
  if p.id is null or p.archivado then
    return jsonb_build_array(padel.problema('PERSONAL_INACTIVO', 'Esa persona no está activa en el club.'));
  end if;
  if (b.tipo = 'mantenimiento') <> (p.puesto = 'cancha') then
    return jsonb_build_array(padel.problema('PUESTO_INCORRECTO', p.nombre || case when p.puesto = 'cancha'
      then ' es personal de cancha y no da clases.' else ' es profesor y no hace mantenimiento.' end));
  end if;
  if b.nivel_id is not null and not exists (select 1 from padel_personal_niveles where personal_id = p.id and nivel_id = b.nivel_id) then
    v := v || padel.problema('NIVEL_NO_HABILITADO', p.nombre || ' no tiene habilitado el nivel ' ||
      (select nombre from padel_niveles where id = b.nivel_id) || '.');
  end if;
  if not exists (select 1 from padel_personal_sectores where personal_id = p.id and sector_id = c.sector_id) then
    v := v || padel.problema('SECTOR_NO_HABILITADO', p.nombre || ' no trabaja en el Sector ' || c.sector_id || ' (' || c.nombre || ').');
  end if;
  select * into a from padel_ausencias where personal_id = p.id and not anulada and b.inicio::date between desde and hasta limit 1;
  if a.id is not null then
    v := v || padel.problema('PERSONAL_AUSENTE', p.nombre || ' no está disponible el ' || padel.dia(b.inicio) || ': ' || a.motivo || '.');
  end if;
  for o in select * from padel_bloques x where x.personal_id = p.id and x.ocupa and x.rango && tsrange(b.inicio, b.fin)
           and x.id is distinct from b.id order by x.inicio loop
    v := v || padel.problema('SUPERPOSICION_PROFESOR', p.nombre || ' ya tiene ' || padel.nombre_bloque(o) || ' en ' ||
      (select nombre from padel_canchas where id = o.cancha_id) || ' ' || padel.tramo(o.inicio, o.fin) || '.', o.id);
  end loop;
  select coalesce(sum(padel.horas(x.inicio, x.fin)), 0) into v_total from padel_bloques x
   where x.personal_id = p.id and x.ocupa and x.inicio::date = b.inicio::date and x.id is distinct from b.id;
  if v_total + padel.horas(b.inicio, b.fin) > p.horas_max_dia then
    v := v || padel.problema('HORAS_MAXIMAS', p.nombre || ' ya tiene ' || padel.num(v_total) || ' h el ' || padel.dia(b.inicio) ||
      '. Con este bloque llegaría a ' || padel.num(v_total + padel.horas(b.inicio, b.fin)) || ' h y su máximo es ' || padel.num(p.horas_max_dia) || ' h.');
  end if;
  -- Descanso: se arma el día completo con el bloque nuevo y se recorre en orden.
  for r in select inicio, fin from (
      select x.inicio, x.fin from padel_bloques x where x.personal_id = p.id and x.ocupa
         and x.inicio::date = b.inicio::date and x.id is distinct from b.id
         and not x.rango && tsrange(b.inicio, b.fin)
      union all select b.inicio, b.fin) d order by inicio loop
    if v_fin is null then v_seguidas := padel.horas(r.inicio, r.fin);
    elsif r.inicio - v_fin < make_interval(mins => p.descanso_min) then  -- la pausa no alcanza: cuentan como seguidos
      v_seguidas := v_seguidas + padel.horas(r.inicio, r.fin);
      v_falta := v_falta or v_seguidas > v_max;
    else
      v_seguidas := padel.horas(r.inicio, r.fin);
    end if;
    v_fin := r.fin;
  end loop;
  if v_falta then
    v := v || padel.problema('DESCANSO_MINIMO', p.nombre || ' pasaría de ' || padel.num(v_max) || ' h seguidas el ' ||
      padel.dia(b.inicio) || '. Necesita ' || p.descanso_min || ' minutos de descanso.');
  end if;
  return v;
end $$;

-- ───────────── Efectos ─────────────

create function padel.bloques(n bigint) returns text language sql immutable set search_path = pg_catalog as $$ select case n when 1 then '1 bloque' else n || ' bloques' end $$;

create function padel.lugares(n bigint) returns text language sql immutable set search_path = pg_catalog as $$ select case n when 1 then 'Queda 1 lugar' else 'Quedan ' || n || ' lugares' end $$;

create function padel.avisar(b public.padel_bloques, p_que text) returns int
language plpgsql set search_path = pg_catalog, public, padel as $$
declare v_txt text; n int := 0; k int;
begin
  v_txt := padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' ' || padel.tramo(b.inicio, b.fin) || ' en ' ||
    (select nombre from padel_canchas where id = b.cancha_id) || ' ' || p_que;
  insert into padel_avisos (jugador_id, bloque_id, texto, creado_en)
  select j.id, b.id, 'Hola, ' || j.nombre || '. Te escribimos de Pando Padel Club. ' || v_txt, padel.ahora()
    from padel_jugadores j where j.id = b.jugador_id
      or j.id in (select jugador_id from padel_inscripciones where grupo_id = b.grupo_id and estado = 'Inscripto');
  get diagnostics n = row_count;
  insert into padel_avisos (personal_id, bloque_id, texto, creado_en)
  select p.id, b.id, 'Hola, ' || p.nombre || '. ' || v_txt, padel.ahora() from padel_personal p where p.id = b.personal_id;
  get diagnostics k = row_count;
  return n + k;
end $$;

-- Aviso de un cambio ya guardado: nuevo horario, o solo quién queda a cargo.
create function padel.avisar_cambio(p_viejo public.padel_bloques, p_nuevo public.padel_bloques) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  if p_viejo.estado <> 'Desplazada' and p_viejo.inicio = p_nuevo.inicio and p_viejo.cancha_id = p_nuevo.cancha_id then
    if p_viejo.personal_id is not distinct from p_nuevo.personal_id then return; end if;
    perform padel.avisar(p_nuevo, 'queda a cargo de ' || coalesce((select nombre from padel_personal where id = p_nuevo.personal_id), 'la organización') || '.');
  else
    perform padel.avisar(p_nuevo, 'es tu nuevo horario. Si no te sirve, respondé este mensaje.');
  end if;
  if p_viejo.personal_id is distinct from p_nuevo.personal_id then
    insert into padel_avisos (personal_id, bloque_id, texto, creado_en)
    select p.id, p_nuevo.id, 'Hola, ' || p.nombre || '. ' || padel.nombre_bloque(p_viejo) || ' del ' || padel.dia(p_viejo.inicio) || ' ' ||
      padel.tramo(p_viejo.inicio, p_viejo.fin) || ' ya no está a tu cargo.', padel.ahora() from padel_personal p where p.id = p_viejo.personal_id;
  end if;
end $$;

create function padel.abrir_excepcion(p_causa text, p_desc text, p_bloque uuid, p_cancha text, p_grupo uuid) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
declare v uuid;
begin
  insert into padel_excepciones (causa, descripcion, bloque_id, cancha_id, grupo_id, creado_en)
  values (p_causa, p_desc, p_bloque, p_cancha, p_grupo, padel.ahora()) on conflict do nothing returning id into v;
  if v is not null then
    perform padel.evento('excepcion', v::text, 'abierta', null, jsonb_build_object('estado','Abierta','causa',p_causa), p_desc);
  end if;
end $$;

-- Cierra una excepción porque su causa desapareció, y lo deja escrito en el historial.
create function padel.cerrar_excepcion(p_id uuid, p_motivo text, p_cambios jsonb) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  update padel_excepciones set estado = 'Resuelta', resuelto_por = auth.uid(), resuelto_en = padel.ahora(),
    motivo = p_motivo, cambios = p_cambios, revision = revision + 1 where id = p_id and estado = 'Abierta';
  if found then
    perform padel.evento('excepcion', p_id::text, 'resuelta', jsonb_build_object('estado','Abierta'),
      jsonb_build_object('estado','Resuelta') || coalesce(p_cambios, '{}'), 'La causa dejó de existir', p_motivo);
  end if;
end $$;

create function padel.cerrar_excepciones(p_antes public.padel_bloques, p_despues public.padel_bloques, p_motivo text) returns void
language sql set search_path = pg_catalog, public, padel as $$
  select padel.cerrar_excepcion(id, p_motivo, jsonb_build_object('antes', padel.foto(p_antes), 'despues', padel.foto(p_despues)))
    from padel_excepciones where bloque_id = p_antes.id and estado = 'Abierta'
$$;

create function padel.desplazar(p_id uuid, p_por text) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
declare b padel_bloques; a jsonb;
begin
  select * into b from padel_bloques where id = p_id for update;
  a := padel.foto(b);
  update padel_bloques set estado_previo = estado, estado = 'Desplazada', revision = revision + 1 where id = p_id returning * into b;
  perform padel.evento('bloque', p_id::text, 'desplazado', a, padel.foto(b), 'Liberó la franja para ' || p_por, p_por);
  perform padel.avisar(b, 'quedó sin efecto porque ese horario lo ocupa ' || p_por || '. Respondé este mensaje y te buscamos otro lugar.');
  perform padel.abrir_excepcion('bloqueo', padel.nombre_bloque(b) || ' del ' || padel.dia(b.inicio) || ' ' ||
    padel.tramo(b.inicio, b.fin) || ' quedó desplazado por ' || p_por, p_id, null, null);
end $$;

-- OPERACIÓN INDIVISIBLE. Valida cancha y profesor sobre el mismo intervalo y guarda una sola fila con ambos.
-- Si algo falla, lanza PD001 y padel_comando revierte todo lo escrito desde que empezó el comando.
create function padel.colocar_bloque(b public.padel_bloques, p_desplazar boolean, p_motivo text default null)
returns public.padel_bloques language plpgsql set search_path = pg_catalog, public, padel as $$
declare v_p jsonb; v_viejo padel_bloques; r padel_bloques;
begin
  perform padel.exigir_mes_abierto(b.inicio);
  for v_p in select * from jsonb_array_elements(padel.revisar_cancha(b)) loop
    if (v_p->>'desplazable')::boolean and p_desplazar then
      perform padel.exigir_mes_abierto(b.inicio);
      perform padel.desplazar((v_p->>'bloque_id')::uuid, padel.nombre_bloque(b));
    else
      perform padel.rechazar(v_p->>'codigo', v_p->>'mensaje', v_p - 'mensaje');
    end if;
  end loop;
  for v_p in select * from jsonb_array_elements(padel.revisar_personal(b)) loop
    perform padel.rechazar(v_p->>'codigo', v_p->>'mensaje', v_p - 'mensaje');
  end loop;

  select * into v_viejo from padel_bloques where id = b.id;
  if v_viejo.id is null then
    insert into padel_bloques (id, tipo, cancha_id, personal_id, nivel_id, grupo_id, torneo_id, tarea_id, jugador_id, jugadores,
      inicio, fin, estado, franja, precio, precio_jugador, sena, nota, creado_por, creado_en)
    values (b.id, b.tipo, b.cancha_id, b.personal_id, b.nivel_id, b.grupo_id, b.torneo_id, b.tarea_id, b.jugador_id, b.jugadores,
      b.inicio, b.fin, b.estado, padel.franja(b.inicio), b.precio, b.precio_jugador, b.sena, coalesce(b.nota,''), auth.uid(), padel.ahora())
    returning * into r;
    -- Punto de falla que usan las pruebas de rollback: después de la primera escritura.
    if current_setting('padel.fallo', true) = 'despues_de_reservar' then raise exception 'Falla provocada por la prueba'; end if;
    perform padel.evento('bloque', r.id::text, 'creado', null, padel.foto(r),
      'Reservó ' || (select nombre from padel_canchas where id = r.cancha_id) ||
      coalesce(' y ' || (select nombre from padel_personal where id = r.personal_id), '') || ' ' || padel.tramo(r.inicio, r.fin), p_motivo);
  else
    update padel_bloques set cancha_id = b.cancha_id, personal_id = b.personal_id, inicio = b.inicio, fin = b.fin,
      estado = b.estado, estado_previo = null, revision = revision + 1 where id = b.id returning * into r;
    if current_setting('padel.fallo', true) = 'despues_de_reservar' then raise exception 'Falla provocada por la prueba'; end if;
    perform padel.evento('bloque', r.id::text, 'reprogramado', padel.foto(v_viejo), padel.foto(r),
      'Pasó al ' || padel.dia(r.inicio) || ' ' || padel.tramo(r.inicio, r.fin) || ' en ' ||
      (select nombre from padel_canchas where id = r.cancha_id) ||
      coalesce(' con ' || (select nombre from padel_personal where id = r.personal_id), ''), p_motivo);
    perform padel.cerrar_excepciones(v_viejo, r, coalesce(p_motivo, 'Reprogramado'));
  end if;
  return r;
end $$;

-- Una cancha pasa a En mantenimiento cuando llega al umbral y no tiene bloques en curso.
create function padel.revisar_umbral(p_cancha text) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
declare c padel_canchas; v_uso numeric := padel.horas_uso(p_cancha); n int;
begin
  select * into c from padel_canchas where id = p_cancha for update;
  if c.estado <> 'Habilitada' or v_uso < c.umbral_horas then return; end if;
  if exists (select 1 from padel_bloques where cancha_id = p_cancha and estado in ('Pendiente','Confirmada')
             and padel.ahora() >= inicio and padel.ahora() < fin) then return; end if;
  update padel_canchas set estado = 'En mantenimiento', revision = revision + 1 where id = p_cancha;
  perform padel.evento('cancha', p_cancha, 'umbral alcanzado', jsonb_build_object('estado','Habilitada'),
    jsonb_build_object('estado','En mantenimiento','horas',v_uso), c.nombre || ' llegó a ' || padel.num(v_uso) || ' h de uso');
  select count(*) into n from padel_bloques where cancha_id = p_cancha and estado in ('Pendiente','Confirmada')
     and tipo <> 'mantenimiento' and inicio > padel.ahora();
  perform padel.abrir_excepcion('mantenimiento', c.nombre || ' llegó a ' || padel.num(v_uso) || ' h de uso (umbral ' ||
    padel.num(c.umbral_horas) || ' h) y tiene ' || padel.bloques(n) || ' en la agenda', null, p_cancha, null);
end $$;

create function padel.sumar_uso(b public.padel_bloques) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
begin
  insert into padel_uso (cancha_id, tipo, horas, bloque_id, instante)
  values (b.cancha_id, 'uso', padel.horas(b.inicio, b.fin), b.id, padel.ahora());
  perform padel.revisar_umbral(b.cancha_id);
end $$;

create function padel.ingreso(b public.padel_bloques, p_concepto text, p_importe int) returns void
language sql set search_path = pg_catalog, public, padel as $$
  insert into padel_ingresos (fecha, tipo, concepto, importe, cancha_id, bloque_id, periodo)
  select b.inicio::date, b.tipo, p_concepto, p_importe, b.cancha_id, b.id, to_char(b.inicio, 'YYYY-MM') where p_importe <> 0
$$;

create function padel.hacer_mantenimiento(p_cancha text, p_tarea text, p_personal text, p_bloque uuid) returns void
language plpgsql set search_path = pg_catalog, public, padel as $$
declare c padel_canchas; t padel_tareas; p padel_personal; v_uso numeric := padel.horas_uso(p_cancha);
begin
  select * into c from padel_canchas where id = p_cancha for update;
  select * into t from padel_tareas where id = p_tarea;
  select * into p from padel_personal where id = p_personal;
  if c.id is null or t.id is null then perform padel.rechazar('DATOS_INVALIDOS', 'Elegí la cancha y la tarea.'); end if;
  if t.deporte is not null and t.deporte <> c.deporte then
    perform padel.rechazar('TAREA_INCOMPATIBLE', t.nombre || ' no corresponde a ' || c.nombre || '.');
  end if;
  if p.id is null or p.puesto <> 'cancha' or p.archivado then
    perform padel.rechazar('FALTA_PERSONAL', 'Indicá qué persona del personal de cancha hizo la tarea.');
  end if;
  insert into padel_mantenimientos (cancha_id, tarea_id, personal_id, bloque_id, hecho_en, horas_previas)
  values (p_cancha, p_tarea, p_personal, p_bloque, padel.ahora(), v_uso);
  if t.reinicia_uso then
    insert into padel_uso (cancha_id, tipo, horas, bloque_id, instante) values (p_cancha, 'mantenimiento', -v_uso, p_bloque, padel.ahora());
    if c.estado = 'En mantenimiento' then
      update padel_canchas set estado = 'Habilitada', revision = revision + 1 where id = p_cancha;
    end if;
    perform padel.cerrar_excepcion(id, t.nombre || ' registrado por ' || p.nombre, jsonb_build_object('horas_previas', v_uso, 'horas', 0))
      from padel_excepciones where causa = 'mantenimiento' and cancha_id = p_cancha and estado = 'Abierta';
  end if;
  perform padel.evento('cancha', p_cancha, 'mantenimiento', jsonb_build_object('estado', c.estado, 'horas', v_uso),
    jsonb_build_object('estado', case when t.reinicia_uso and c.estado = 'En mantenimiento' then 'Habilitada' else c.estado end,
      'horas', padel.horas_uso(p_cancha)), t.nombre || ' hecho por ' || p.nombre);
end $$;
