-- Pando Padel Club · 04 · Consultas
-- Las públicas devuelven solo los campos autorizados. Las internas verifican el rol en el servidor.

create function padel.exigir_rol(variadic p_roles text[]) returns void language plpgsql stable
set search_path = pg_catalog, public, padel as $$
begin
  if padel.rol() is null or not padel.rol() = any(p_roles) then
    raise exception using errcode = '42501', message = 'Tu rol no tiene permiso para ver esto.'; end if;
end $$;

-- PÚBLICAS ---------------------------------------------------------------

-- Canchas y precios. Sin horas de uso ni datos internos.
create function public.padel_catalogo() returns jsonb language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select jsonb_build_object(
    'ahora', padel.ahora(),
    'apertura', padel.cfg('apertura'), 'cierre', padel.cfg('cierre'), 'pico_desde', padel.cfg('pico_desde'),
    'sena_pct', padel.cfg('sena_pct'), 'redondeo', padel.cfg('redondeo'), 'cancelacion_horas', padel.cfg('cancelacion_horas'),
    'precio_particular', padel.cfg('precio_particular'),
    'canchas', (select jsonb_agg(jsonb_build_object('id',id,'nombre',nombre,'deporte',deporte,'sector_id',sector_id,'estado',estado) order by orden) from padel_canchas),
    'precios', (select jsonb_agg(jsonb_build_object('deporte',deporte,'duracion',duracion,'franja',franja,'precio',precio)) from padel_precios),
    'niveles', (select jsonb_agg(jsonb_build_object('id',id,'nombre',nombre,'tipo',tipo,'deporte',deporte,'duracion',duracion,'cupo',cupo,'cuota',cuota) order by orden) from padel_niveles))
$$;

-- Grilla pública: qué está ocupado y por qué tipo de actividad. Nunca quién.
create function public.padel_disponibilidad(p_fecha date) returns table (cancha_id text, inicio timestamp, fin timestamp, actividad text)
language sql stable security definer set search_path = pg_catalog, public, padel, pg_temp as $$
  select b.cancha_id, b.inicio, b.fin,
    case b.tipo when 'alquiler' then 'Reservada' when 'torneo' then 'Torneo' when 'mantenimiento' then 'Mantenimiento'
                when 'escuela' then 'Escuela de menores' else 'Clase' end
    from padel_bloques b where b.ocupa and b.inicio >= p_fecha and b.inicio < p_fecha + 1 order by b.cancha_id, b.inicio
$$;

-- Horarios en los que un alquiler pasaría todas las reglas (incluye umbral de mantenimiento).
create function public.padel_huecos(p_fecha date, p_duracion int) returns table (cancha_id text, inicio timestamp)
language plpgsql stable security definer set search_path = pg_catalog, public, padel, pg_temp as $$
declare c record; b padel_bloques; t timestamp;
begin
  if p_duracion not in (60, 90) or p_fecha > padel.ahora()::date + 60 or p_fecha < padel.ahora()::date then return; end if;
  for c in select * from padel_canchas where estado = 'Habilitada' order by orden loop
    if c.deporte = 'pickleball' and p_duracion = 90 then continue; end if;
    for t in select generate_series(p_fecha + make_interval(hours => padel.cfg('apertura')::int),
        p_fecha + make_interval(hours => padel.cfg('cierre')::int) - make_interval(mins => p_duracion), interval '30 minutes') loop
      if t <= padel.ahora() then continue; end if;
      b := null; b.tipo := 'alquiler'; b.cancha_id := c.id; b.inicio := t; b.fin := t + make_interval(mins => p_duracion);
      if padel.revisar_cancha(b) = '[]' then cancha_id := c.id; inicio := t; return next; end if;
    end loop;
  end loop;
end $$;

-- Grupos con lugares libres, calculados desde las inscripciones.
create function public.padel_grupos_publicos() returns table (id uuid, nombre text, nivel_id text, tipo text, profesor text, cancha text,
  dias int[], hora time, duracion int, cuota int, cupo int, inscriptos int, en_espera int, revision int)
language sql stable security definer set search_path = pg_catalog, public, padel, pg_temp as $$
  select g.id, g.nombre, g.nivel_id, n.tipo, p.nombre, c.nombre, g.dias, g.hora, n.duracion, n.cuota, g.cupo,
    (select count(*) from padel_inscripciones i where i.grupo_id = g.id and i.estado = 'Inscripto')::int,
    (select count(*) from padel_inscripciones i where i.grupo_id = g.id and i.estado = 'En espera')::int, g.revision
    from padel_grupos g join padel_niveles n on n.id = g.nivel_id join padel_personal p on p.id = g.personal_id
    join padel_canchas c on c.id = g.cancha_id where not g.archivado order by n.orden, g.hora, c.orden
$$;

-- PERFIL -------------------------------------------------------------------

create function public.padel_mi_perfil() returns jsonb language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select jsonb_build_object('rol', rol, 'nombre', nombre, 'personal_id', padel.mi_personal(), 'jugador_id', padel.mi_jugador())
    from padel_perfiles where user_id = auth.uid()
$$;

-- La llama solo la función de registro (service_role). El rol queda fijo en jugador: no es un parámetro.
create function public.padel_alta_jugador(p_user uuid, p_nombre text) returns void language plpgsql security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  insert into padel_perfiles (user_id, rol, nombre) values (p_user, 'jugador', trim(p_nombre));
  insert into padel_jugadores (nombre, user_id) values (trim(p_nombre), p_user);
end $$;

-- Tope simple contra altas masivas en la demo pública.
create function public.padel_altas_recientes() returns int language sql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
  select count(*)::int from padel_perfiles where creado_en > now() - interval '1 hour' and rol = 'jugador'
$$;

-- RECEPCIÓN Y DIRECCIÓN -------------------------------------------------------

-- Bloques de un período con los nombres resueltos.
create function public.padel_agenda_rango(p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
declare v_rol text := padel.rol(); v_yo text := padel.mi_personal();
begin
  perform padel.exigir_rol('direccion','recepcion','profesor');
  if p_hasta - p_desde > 62 then raise exception using errcode = '22023', message = 'El período es demasiado largo.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'numero',b.numero,'tipo',b.tipo,'nombre',padel.nombre_bloque(b),'cancha_id',b.cancha_id,
      'personal_id',b.personal_id,'personal',p.nombre,'nivel_id',b.nivel_id,'grupo_id',b.grupo_id,'torneo_id',b.torneo_id,'tarea_id',b.tarea_id,
      'jugador_id',b.jugador_id,'jugador',j.nombre,'jugadores',b.jugadores,'inicio',b.inicio,'fin',b.fin,'estado',b.estado,'franja',b.franja,
      'precio',b.precio,'precio_jugador',b.precio_jugador,'sena',b.sena,'nota',b.nota,'revision',b.revision,'ocupa',b.ocupa) order by b.inicio, b.cancha_id)
    from padel_bloques b left join padel_personal p on p.id = b.personal_id left join padel_jugadores j on j.id = b.jugador_id
    where b.inicio >= p_desde and b.inicio < p_hasta + 1 and (v_rol <> 'profesor' or b.personal_id = v_yo)), '[]');
end $$;

-- Vista previa del formulario: precio, todos los problemas y qué profesores pueden. No escribe nada.
create function public.padel_previsualizar(p_datos jsonb) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
declare b padel_bloques; x padel_bloques; v_prof jsonb := '[]'; p record; pr jsonb; m text; det text;
begin
  perform padel.exigir_rol('direccion','recepcion');
  begin b := padel.armar_bloque(p_datos);
  exception when sqlstate 'PD001' then
    get stacked diagnostics m = message_text, det = pg_exception_detail;
    return jsonb_build_object('completo', false, 'problemas', jsonb_build_array(det::jsonb || jsonb_build_object('mensaje', m)), 'profesores', v_prof);
  when others then
    return jsonb_build_object('completo', false, 'problemas', '[]'::jsonb, 'profesores', v_prof);
  end;
  if b.tipo <> 'alquiler' then
    for p in select * from padel_personal where not archivado and (puesto = 'cancha') = (b.tipo = 'mantenimiento') order by nombre loop
      x := b; x.personal_id := p.id; pr := padel.revisar_personal(x);
      v_prof := v_prof || jsonb_build_object('id', p.id, 'nombre', p.nombre, 'libre', pr = '[]', 'motivo', pr->0->>'mensaje');
    end loop;
  end if;
  return jsonb_build_object('completo', true, 'inicio', b.inicio, 'fin', b.fin, 'profesores', v_prof,
    'precio', case when b.tipo = 'alquiler' then (select padel.precio_alquiler(c.deporte, b.inicio, (extract(epoch from b.fin - b.inicio)/60)::int, b.jugadores) from padel_canchas c where c.id = b.cancha_id)
                   when b.tipo = 'particular' then jsonb_build_object('precio', b.precio) end,
    'problemas', padel.revisar_cancha(b) || case when b.tipo = 'alquiler' then '[]'::jsonb else padel.revisar_personal(b) end);
end $$;

create function public.padel_canchas_estado() returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion','recepcion');
  return (select jsonb_agg(jsonb_build_object('id',c.id,'nombre',c.nombre,'deporte',c.deporte,'sector_id',c.sector_id,'estado',c.estado,
    'umbral_horas',c.umbral_horas,'horas_uso',padel.horas_uso(c.id),'revision',c.revision,
    'tareas', (select jsonb_agg(jsonb_build_object('id',t.id,'nombre',t.nombre,'frecuencia_horas',case when t.reinicia_uso then c.umbral_horas else t.frecuencia_horas end,'frecuencia_dias',t.frecuencia_dias,
        'reinicia_uso',t.reinicia_uso,'ultima',m.hecho_en,'por',m.quien,'horas_previas',m.horas_previas,
        'vence', case when t.frecuencia_dias is not null then m.hecho_en::date + t.frecuencia_dias end,
        'programada',(select min(b.inicio) from padel_bloques b where b.cancha_id = c.id and b.tarea_id = t.id and b.estado = 'Confirmada'),
        'vencida', case when t.reinicia_uso then padel.horas_uso(c.id) >= c.umbral_horas
                        else m.hecho_en is null or m.hecho_en::date + t.frecuencia_dias < padel.ahora()::date end) order by t.reinicia_uso desc, t.nombre)
      from padel_tareas t left join lateral (select m.hecho_en, m.horas_previas, p.nombre as quien from padel_mantenimientos m join padel_personal p on p.id = m.personal_id
        where m.cancha_id = c.id and m.tarea_id = t.id order by m.hecho_en desc limit 1) m on true
      where t.deporte is null or t.deporte = c.deporte)) order by c.orden) from padel_canchas c);
end $$;

-- Comparación: plan activo contra propuesta. Ejecuta el plan de verdad dentro de una subtransacción y la deshace,
-- así la simulación usa exactamente las mismas reglas que la aplicación y no puede dejar rastro.
create function public.padel_simular_plan(p_plan uuid) returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
declare pl padel_planes; v_dias date[]; v_res jsonb; v_base jsonb; v_prop jsonb; v_nuevos int; det text; v_desp jsonb; v_rev int; v_cmd uuid := gen_random_uuid(); v_cfg jsonb;
begin
  perform padel.exigir_rol('direccion','recepcion');
  select * into pl from padel_planes where id = p_plan;
  if pl.id is null then raise exception using errcode = '22023', message = 'Esa propuesta no existe.'; end if;
  perform 1 from padel_agenda where id = 1 for update;
  select revision into v_rev from padel_agenda;
  select array_agg(distinct f) into v_dias from (
    select (c.datos->>'fecha')::date f from padel_plan_cambios c where c.plan_id = p_plan
    union select b.inicio::date from padel_plan_cambios c join padel_bloques b on b.id = c.bloque_id where c.plan_id = p_plan) q;
  select count(*) filter (where operacion = 'crear') into v_nuevos from padel_plan_cambios where plan_id = p_plan;
  select jsonb_build_object('satisfecha', count(*) filter (where ocupa), 'pendientes', count(*) filter (where estado = 'Desplazada') + v_nuevos,
    'demanda', count(*) filter (where ocupa or estado = 'Desplazada') + v_nuevos, 'horas', coalesce(sum(padel.horas(inicio, fin)) filter (where ocupa), 0))
    into v_base from padel_bloques where inicio::date = any(v_dias);
  if pl.estado = 'Pendiente' then
    begin
      insert into padel_comandos (id, tipo, actor, instante, datos, huella, estado) values (v_cmd, 'simulacion', auth.uid(), padel.ahora(), '{}', '', 'Aplicado');
      perform set_config('padel.comando', v_cmd::text, true);
      v_res := padel.ejecutar_plan(pl, true);
      select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'tipo',b.tipo,'nombre',padel.nombre_bloque(b),'cancha_id',b.cancha_id,'inicio',b.inicio,'fin',b.fin,'jugador',j.nombre,'por',e.motivo)), '[]')
        into v_desp from padel_eventos e join padel_bloques b on b.id::text = e.entidad_id left join padel_jugadores j on j.id = b.jugador_id where e.comando_id = v_cmd and e.tipo = 'desplazado';
      select jsonb_build_object('satisfecha', count(*) filter (where ocupa),
          'pendientes', count(*) filter (where estado = 'Desplazada') + (select count(*) from jsonb_array_elements(v_res->'conflictos') k join padel_plan_cambios pc on pc.id = (k->>'cambio_id')::bigint and pc.operacion = 'crear'),
          'demanda', (v_base->>'demanda')::int, 'horas', coalesce(sum(padel.horas(inicio, fin)) filter (where ocupa), 0))
        into v_prop from padel_bloques where inicio::date = any(v_dias);
      raise exception using errcode = 'PD002', message = 'fin de la simulación',
        detail = (v_res || jsonb_build_object('propuesta', v_prop, 'desplazados', v_desp))::text;
    exception when sqlstate 'PD002' then get stacked diagnostics det = pg_exception_detail; v_res := det::jsonb;
    end;
  else v_res := jsonb_build_object('conflictos', '[]'::jsonb, 'desplazados', '[]'::jsonb);
  end if;
  return v_res || jsonb_build_object('base', v_base, 'agenda_revision', v_rev, 'dias', to_jsonb(v_dias));
end $$;

-- Alternativas viables para una excepción: cada una pasó por las mismas reglas que el alta.
create function public.padel_alternativas(p_excepcion uuid) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
declare e padel_excepciones; b padel_bloques; x padel_bloques; v jsonb := '[]'; r record; c padel_canchas; n int := 0; t record; q padel_personal;
begin
  perform padel.exigir_rol('direccion','recepcion');
  select * into e from padel_excepciones where id = p_excepcion;
  if e.id is null or e.estado <> 'Abierta' then return v; end if;
  if e.bloque_id is not null then
    select * into b from padel_bloques where id = e.bloque_id;
    if b.estado not in ('Desplazada','Confirmada','Pendiente') then return v; end if;
    x := b;
    if b.personal_id is not null then  -- mismo lugar y hora, otra persona
      for q in select * from padel_personal where not archivado and id <> b.personal_id order by nombre loop
        x := b; x.personal_id := q.id;
        if padel.revisar_cancha(x) = '[]' and padel.revisar_personal(x) = '[]' then
          v := v || jsonb_build_object('tipo','mover','cancha_id',x.cancha_id,'personal_id',q.id,'fecha',x.inicio::date,'hora',to_char(x.inicio,'HH24:MI'),
            'texto','Mismo lugar y hora, con ' || q.nombre);
        end if;
      end loop;
    end if;
    if padel.es_intocable(b) then return v; end if;
    -- mismo horario en otra cancha, después los huecos más cercanos en los próximos días
    for r in select k.id as cancha, h.ini from padel_canchas k cross join lateral (
        select d::date + make_interval(mins => m) as ini from generate_series(greatest(b.inicio::date, padel.ahora()::date), greatest(b.inicio::date, padel.ahora()::date) + 3, interval '1 day') d,
          generate_series((padel.cfg('apertura')*60)::int, (padel.cfg('cierre')*60)::int - (extract(epoch from b.fin-b.inicio)/60)::int, 30) m) h
        where k.estado = 'Habilitada' and k.deporte = (select deporte from padel_canchas where id = b.cancha_id) and h.ini > padel.ahora()
          and not exists (select 1 from padel_bloques o where o.cancha_id = k.id and o.ocupa and o.id <> b.id and o.rango && tsrange(h.ini, h.ini + (b.fin-b.inicio)))
        order by (h.ini <> b.inicio), abs(extract(epoch from h.ini - b.inicio)), k.orden limit 60 loop
      x := b; x.cancha_id := r.cancha; x.inicio := r.ini; x.fin := r.ini + (b.fin - b.inicio);
      if (x.cancha_id = b.cancha_id and x.inicio = b.inicio and e.causa <> 'bloqueo') then continue; end if;
      if padel.revisar_cancha(x) = '[]' and padel.revisar_personal(x) = '[]' then
        v := v || jsonb_build_object('tipo','mover','cancha_id',x.cancha_id,'personal_id',x.personal_id,'fecha',x.inicio::date,'hora',to_char(x.inicio,'HH24:MI'),
          'texto', initcap(padel.dia(x.inicio)) || ' ' || padel.tramo(x.inicio, x.fin) || ' en ' || (select nombre from padel_canchas where id = x.cancha_id));
        n := n + 1; exit when n >= 5;
      end if;
    end loop;
  elsif e.cancha_id is not null then
    select * into c from padel_canchas where id = e.cancha_id;
    select * into t from padel_tareas where deporte = c.deporte and reinicia_uso;
    for q in select p.* from padel_personal p join padel_personal_sectores s on s.personal_id = p.id and s.sector_id = c.sector_id where p.puesto = 'cancha' and not p.archivado loop
      v := v || jsonb_build_object('tipo','registrar_mantenimiento','tarea_id',t.id,'personal_id',q.id,'texto','Ya está hecho: registrar ' || lower(t.nombre) || ' por ' || q.nombre);
      n := 0;
      for r in select d::date + make_interval(mins => m) as ini from generate_series(padel.ahora()::date, padel.ahora()::date + 2, interval '1 day') d, generate_series((padel.cfg('apertura')*60)::int, (padel.cfg('cierre')*60)::int - 60, 30) m order by 1 loop
        x := null; x.id := gen_random_uuid(); x.tipo := 'mantenimiento'; x.tarea_id := t.id; x.cancha_id := c.id; x.personal_id := q.id; x.inicio := r.ini; x.fin := r.ini + interval '1 hour';
        if r.ini > padel.ahora() and padel.revisar_cancha(x) = '[]' and padel.revisar_personal(x) = '[]' then
          v := v || jsonb_build_object('tipo','programar_mantenimiento','tarea_id',t.id,'personal_id',q.id,'fecha',r.ini::date,'hora',to_char(r.ini,'HH24:MI'),
            'texto','Programar ' || lower(t.nombre) || ' el ' || padel.dia(r.ini) || ' ' || padel.tramo(r.ini, x.fin) || ' con ' || q.nombre);
          n := n + 1; exit when n >= 3;
        end if;
      end loop;
    end loop;
  elsif e.grupo_id is not null then
    for r in select g.id, g.nombre from padel_grupos g join padel_grupos o on o.id = e.grupo_id and o.nivel_id = g.nivel_id and o.id <> g.id
        where not g.archivado and (select count(*) from padel_inscripciones i where i.grupo_id = g.id and i.estado = 'Inscripto') < g.cupo loop
      v := v || jsonb_build_object('tipo','cambiar_grupo','grupo_id',r.id,'texto','Pasar al primero de la lista a ' || r.nombre);
    end loop;
    v := v || jsonb_build_object('tipo','ampliar_cupo','texto','Ampliar el cupo en un lugar y subir al primero de la lista');
  end if;
  return v;
end $$;

-- DIRECCIÓN -----------------------------------------------------------------

-- Sin JIT: con tan pocas filas, compilar la consulta tarda más que ejecutarla.
create function public.padel_metricas(p_lunes date) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp set jit = off as $$
declare v_fin date := p_lunes + 7; v_hay boolean;
  v_abre int := padel.cfg('apertura'); v_pico int := padel.cfg('pico_desde'); v_cierra int := padel.cfg('cierre');
begin
  perform padel.exigir_rol('direccion');
  if extract(isodow from p_lunes) <> 1 then raise exception using errcode = '22023', message = 'La semana empieza en lunes.'; end if;
  select exists (select 1 from padel_bloques where inicio >= p_lunes and inicio < v_fin) into v_hay;
  return jsonb_build_object('hay_datos', v_hay,
    'ocupacion', (with tramos as (
        select c.id, c.orden, t.franja, d::date + make_interval(hours => t.desde) as desde, d::date + make_interval(hours => t.hasta) as hasta
          from padel_canchas c cross join generate_series(p_lunes, v_fin - 1, interval '1 day') d
          cross join lateral (values ('valle', v_abre, v_pico, extract(isodow from d) < 6), ('pico', v_pico, v_cierra, extract(isodow from d) < 6), ('pico', v_abre, v_cierra, extract(isodow from d) >= 6))
            t(franja, desde, hasta, aplica)
          where t.aplica and t.hasta > t.desde and c.estado <> 'Cerrada'),
      uso as (select t.id, t.orden, t.franja, sum(padel.horas(t.desde, t.hasta)) as abiertas,
          sum((select coalesce(sum(padel.horas(greatest(b.inicio, t.desde), least(b.fin, t.hasta))), 0)
            from padel_bloques b where b.cancha_id = t.id and b.ocupa and b.rango && tsrange(t.desde, t.hasta))) as ocupadas
        from tramos t group by 1, 2, 3)
      select jsonb_agg(jsonb_build_object('cancha_id',id,'franja',franja,'abiertas',abiertas,'ocupadas',ocupadas,
        'pct', case when v_hay then round(ocupadas * 100 / abiertas, 1) end) order by orden, franja desc) from uso),
    'ingresos', (select jsonb_agg(jsonb_build_object('tipo',p.tipo,'nombre',p.nombre,'importe',s.importe,'movimientos',s.n) order by p.prioridad)
      from padel_prioridades p left join (select tipo, sum(importe) importe, count(*) n from padel_ingresos where fecha >= p_lunes and fecha < v_fin group by tipo) s on s.tipo = p.tipo where p.tipo <> 'mantenimiento'),
    'clases', (select coalesce(jsonb_agg(jsonb_build_object('personal',nombre,'clases',n,'horas',h) order by h desc, nombre), '[]') from (
      select p.nombre, count(*) n, sum(q.horas) h from padel_horas q join padel_bloques b on b.id = q.bloque_id join padel_personal p on p.id = q.personal_id
       where b.inicio >= p_lunes and b.inicio < v_fin and q.tipo <> 'torneo' group by p.nombre) z),
    'cancelaciones', (select jsonb_build_object('canceladas', count(*) filter (where estado = 'Cancelada'), 'ausentes', count(*) filter (where estado = 'Ausente'),
      'desplazadas', count(*) filter (where estado = 'Desplazada'), 'total', count(*)) from padel_bloques where inicio >= p_lunes and inicio < v_fin));
end $$;

create function public.padel_liquidacion(p_periodo text) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion');
  return jsonb_build_object('periodo', p_periodo,
    'cierre', (select to_jsonb(l) || jsonb_build_object('por', (select nombre from padel_perfiles where user_id = l.cerrado_por)) from padel_liquidaciones l where periodo = p_periodo),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('bloque_id',b.id,'numero',b.numero,'inicio',b.inicio,'fin',b.fin,'nombre',padel.nombre_bloque(b),'cancha_id',b.cancha_id,'personal_id',h.personal_id,'personal',p.nombre,
      'tipo',h.tipo,'horas',h.horas,'tarifa',h.tarifa,'adicional_pct',h.adicional_pct,'importe',h.importe) order by p.nombre, b.inicio), '[]')
      from padel_horas h join padel_bloques b on b.id = h.bloque_id join padel_personal p on p.id = h.personal_id where h.periodo = p_periodo),
    'ingresos', (select coalesce(jsonb_agg(jsonb_build_object('cancha_id',cancha_id,'concepto',concepto,'importe',importe,'movimientos',n) order by cancha_id, concepto), '[]')
      from (select cancha_id, concepto, sum(importe) importe, count(*) n from padel_ingresos where periodo = p_periodo group by 1, 2) q),
    'sin_cerrar', (select count(*) from padel_bloques where estado in ('Pendiente','Confirmada','Desplazada') and to_char(inicio, 'YYYY-MM') = p_periodo and inicio < padel.ahora()),
    'terminado', padel.ahora() >= (p_periodo || '-01')::date + interval '1 month',
    'ajustes', (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('personal', p.nombre, 'numero', b.numero, 'creado', c.nombre, 'decidio', d.nombre) order by a.creado_en), '[]')
      from padel_ajustes a join padel_personal p on p.id = a.personal_id left join padel_bloques b on b.id = a.bloque_id
      left join padel_perfiles c on c.user_id = a.creado_por left join padel_perfiles d on d.user_id = a.decidido_por where a.periodo = p_periodo));
end $$;

-- Quién hizo cada cosa, sin exponer la tabla de perfiles.
create function public.padel_historial(p_entidad text, p_id text) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion','recepcion');
  if padel.rol() = 'recepcion' and p_entidad not in ('bloque','grupo','cancha','torneo','plan','excepcion','inscripcion') then
    raise exception using errcode = '42501', message = 'Tu rol no tiene permiso para ver esto.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'tipo',e.tipo,'efecto',e.efecto,'motivo',e.motivo,'antes',e.antes,'despues',e.despues,'instante',e.instante,'actor',coalesce(p.nombre,'Cuenta eliminada'),'comando_id',e.comando_id) order by e.id), '[]')
    from padel_eventos e left join padel_perfiles p on p.user_id = e.actor where e.entidad = p_entidad and e.entidad_id = p_id);
end $$;

create function public.padel_bitacora(p_limite int default 100) returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion');
  return (select coalesce(jsonb_agg(q.x), '[]') from (select jsonb_build_object('id',c.id,'tipo',c.tipo,'actor',coalesce(p.nombre,'Cuenta eliminada'),'instante',c.instante,'estado',c.estado,'revision_esperada',c.revision_esperada,
      'agenda_revision',c.agenda_revision,'mensaje',c.resultado->>'mensaje','codigo',c.resultado->>'codigo',
      'eventos',(select coalesce(jsonb_agg(jsonb_build_object('entidad',e.entidad,'tipo',e.tipo,'efecto',e.efecto,'motivo',e.motivo) order by e.id), '[]') from padel_eventos e where e.comando_id = c.id)) x
    from padel_comandos c left join padel_perfiles p on p.user_id = c.actor order by c.instante desc, c.agenda_revision desc nulls last limit least(greatest(p_limite, 1), 500)) q);
end $$;
