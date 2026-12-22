-- Pando Padel Club · 07 · Datos sintéticos
-- padel.sembrar(hoy) deja siempre los mismos datos, con fechas relativas al día que recibe.
-- Las personas son alias. No hay teléfonos ni correos reales.

-- Programa un cepillado en el primer hueco que cumple todas las reglas a partir de una hora.
create function padel.sembrar_cepillado(p_cancha text, p_desde timestamp, p_quien uuid) returns void language plpgsql
set search_path = pg_catalog, public, padel, pg_temp as $$
declare b padel_bloques; i int;
begin
  for i in 0..60 loop
    b.id := gen_random_uuid(); b.tipo := 'mantenimiento'; b.cancha_id := p_cancha; b.personal_id := 'E'; b.tarea_id := 'cepillado';
    b.inicio := p_desde + i * interval '30 minutes'; b.fin := b.inicio + interval '1 hour';
    if padel.revisar_cancha(b) = '[]' and padel.revisar_personal(b) = '[]' then
      insert into padel_bloques (tipo, cancha_id, personal_id, tarea_id, inicio, fin, estado, franja, creado_por, creado_en)
      values ('mantenimiento', p_cancha, 'E', 'cepillado', b.inicio, b.fin, 'Confirmada', padel.franja(b.inicio), p_quien, padel.ahora() - interval '1 day');
      return;
    end if;
  end loop;
end $$;

create function padel.sembrar(p_hoy date) returns void language plpgsql
set search_path = pg_catalog, public, padel, pg_temp as $$
#variable_conflict use_column
declare
  v_ahora timestamp := padel.ahora();
  v_dir uuid := (select id from auth.users where email = 'direccion@demo.pandopadel.uy');
  v_coo uuid := (select id from auth.users where email = 'coordinacion@demo.pandopadel.uy');
  v_rec uuid := (select id from auth.users where email = 'recepcion@demo.pandopadel.uy');
  m2 date := date_trunc('month', p_hoy) - interval '2 months';  -- mes ya liquidado
  m1 date := date_trunc('month', p_hoy) - interval '1 month';   -- mes terminado, listo para cerrar
  v_vie date := p_hoy + 1 + (5 - extract(isodow from p_hoy + 1)::int + 7) % 7;  -- viernes de prueba
  v_tor date; v_rel date; v_sab date; d date; s record; g record; b padel_bloques; r padel_bloques; v_t uuid; v_p uuid; v_pl uuid;
  j uuid[]; n int := 0; k int; q numeric; v_dur int; pr jsonb; v_est text; v_control uuid; v_alq int; c record; v_cmd uuid; i int; t timestamp; v_dep text; v_num int; v_mt timestamp;
  v_grupo_b uuid; v_cla padel_bloques; v_cat text;
begin
  -- TRUNCATE porque la base real rechaza DELETE sin WHERE. Se conservan los perfiles y los jugadores con cuenta propia.
  create temp table tmp_cuentas on commit drop as select nombre, user_id from padel_jugadores
    where user_id is not null and user_id not in (select id from auth.users where email like 'jugador_@demo.pandopadel.uy');
  truncate padel_eventos, padel_comandos, padel_avisos, padel_excepciones, padel_plan_cambios, padel_planes, padel_ajustes, padel_horas,
    padel_liquidaciones, padel_ingresos, padel_mantenimientos, padel_uso, padel_asistencias, padel_inscripciones, padel_bloques,
    padel_parejas, padel_torneos, padel_grupos, padel_canchas, padel_jugadores, padel_ausencias, padel_personal_niveles,
    padel_personal_sectores, padel_tarifas, padel_personal restart identity;
  update padel_agenda set revision = 0, sembrada_el = p_hoy where id = 1;
  -- Precios, cuotas y reglas también vuelven a los valores del encargo (los mismos que carga 01_esquema.sql).
  update padel_config c set valor = v.valor, revision = revision + 1 from (values ('apertura',8),('cierre',24),('pico_desde',17),('sena_pct',30),
    ('redondeo',10),('cancelacion_horas',12),('adicional_torneo_pct',20),('horas_seguidas_max',3),('precio_particular',1200),('ausente_suma_uso',1)) v(clave, valor)
   where c.clave = v.clave and c.valor <> v.valor;
  update padel_precios p set precio = v.precio, revision = revision + 1 from (values ('padel',90,'valle',1600),('padel',90,'pico',2200),('padel',60,'valle',1100),
    ('padel',60,'pico',1500),('pickleball',60,'valle',800),('pickleball',60,'pico',1100)) v(deporte, duracion, franja, precio)
   where p.deporte = v.deporte and p.duracion = v.duracion and p.franja = v.franja and p.precio <> v.precio;
  update padel_niveles n set cuota = v.cuota, revision = revision + 1 from (values ('iniciacion',1900),('intermedio',2100),('avanzado',2600),('menores',1500),('pickleball',1400)) v(id, cuota)
   where n.id = v.id and n.cuota <> v.cuota;

  insert into padel_canchas (id, nombre, deporte, sector_id, umbral_horas, orden) values
    ('C1','Cancha 1','padel','A',60,1), ('C2','Cancha 2','padel','A',60,2), ('C3','Cancha 3','padel','B',60,3),
    ('C4','Cancha 4','padel','B',60,4), ('P1','Pickleball 1','pickleball','C',80,5), ('P2','Pickleball 2','pickleball','C',80,6);
  insert into padel_personal (id, nombre, puesto) values ('A','Profesor A','profesor'), ('B','Profesor B','profesor'),
    ('C','Profesor C','profesor'), ('D','Profesor D','profesor'), ('E','Personal de cancha E','cancha');
  update padel_personal set user_id = (select id from auth.users where email = 'profesor.a@demo.pandopadel.uy') where id = 'A';
  update padel_personal set user_id = (select id from auth.users where email = 'profesor.b@demo.pandopadel.uy') where id = 'B';
  insert into padel_tarifas values ('A',550), ('B',650), ('C',450), ('D',500), ('E',450);
  insert into padel_personal_niveles values ('A','iniciacion'),('A','intermedio'),('A','menores'),('B','intermedio'),('B','avanzado'),
    ('C','iniciacion'),('C','menores'),('D','pickleball'),('D','iniciacion');
  insert into padel_personal_sectores values ('A','A'),('A','B'),('B','A'),('B','B'),('C','A'),('D','B'),('D','C'),('E','A'),('E','B'),('E','C');

  insert into padel_jugadores (nombre, user_id) values
    ('Jugador 1', (select id from auth.users where email = 'jugador1@demo.pandopadel.uy')),
    ('Jugador 2', (select id from auth.users where email = 'jugador2@demo.pandopadel.uy'));
  insert into padel_jugadores (nombre) select 'Jugador ' || x from generate_series(3, 26) x;
  insert into padel_jugadores (nombre) select 'Menor ' || x from generate_series(1, 28) x;
  insert into padel_jugadores (nombre, user_id) select nombre, user_id from tmp_cuentas;
  select array_agg(z.id order by z.o) into j from (select id, substr(nombre, 9)::int o from padel_jugadores where nombre ~ '^Jugador \d+$' and id not in (select jj.id from padel_jugadores jj join tmp_cuentas tc on tc.user_id = jj.user_id)) z;

  -- Grupos del catálogo
  insert into padel_grupos (nombre, nivel_id, personal_id, cancha_id, dias, hora, cupo) values
    ('Iniciación adultos','iniciacion','C','C1','{1,3}','19:00',4),
    ('Intermedio','intermedio','A','C3','{2,4}','20:00',4),
    ('Avanzado','avanzado','B','C2','{2,4}','21:00',4),
    ('Pickleball iniciación','pickleball','D','P1','{3}','18:00',6),
    ('Escuela 8 a 10 · Cancha 1','menores','A','C1','{6}','09:00',6), ('Escuela 8 a 10 · Cancha 2','menores','C','C2','{6}','09:00',6),
    ('Escuela 10 a 12 · Cancha 1','menores','A','C1','{6}','10:00',6), ('Escuela 10 a 12 · Cancha 2','menores','C','C2','{6}','10:00',6),
    ('Escuela 12 a 14 · Cancha 1','menores','A','C1','{6}','11:00',6), ('Escuela 12 a 14 · Cancha 2','menores','C','C2','{6}','11:00',6);
  -- Iniciación: completo y con dos en espera. Intermedio 3 de 4, Avanzado 4 de 4, Pickleball 4 de 6. Escuela 28 alumnos.
  insert into padel_inscripciones (grupo_id, jugador_id, estado, cuota, creado_en)
  select gr.id, j[x.k], x.e, ni.cuota, m2 + time '10:00' + make_interval(mins => x.k) from (values
    ('Iniciación adultos',3,'Inscripto'),('Iniciación adultos',4,'Inscripto'),('Iniciación adultos',5,'Inscripto'),('Iniciación adultos',6,'Inscripto'),
    ('Iniciación adultos',7,'En espera'),('Iniciación adultos',8,'En espera'),
    ('Intermedio',1,'Inscripto'),('Intermedio',9,'Inscripto'),('Intermedio',10,'Inscripto'),
    ('Avanzado',11,'Inscripto'),('Avanzado',12,'Inscripto'),('Avanzado',13,'Inscripto'),('Avanzado',14,'Inscripto'),
    ('Pickleball iniciación',2,'Inscripto'),('Pickleball iniciación',15,'Inscripto'),('Pickleball iniciación',16,'Inscripto'),('Pickleball iniciación',17,'Inscripto')) x(g,k,e)
    join padel_grupos gr on gr.nombre = x.g join padel_niveles ni on ni.id = gr.nivel_id order by x.k;
  insert into padel_inscripciones (grupo_id, jugador_id, estado, cuota, creado_en)
  select gr.id, jj.id, 'Inscripto', 1500, m2 + time '11:00' from (select id, row_number() over (order by nombre) - 1 as f from padel_grupos where nivel_id = 'menores') gr
    join (select id, substr(nombre, 7)::int - 1 as o from padel_jugadores where nombre ~ '^Menor \d+$') jj on jj.o % 6 = gr.f;

  -- Torneo mensual: segundo fin de semana. Los dos meses pasados ya se jugaron; el próximo está programado.
  v_tor := null;
  for i in 0..4 loop
    d := date_trunc('month', m2) + make_interval(months => i);
    v_sab := d + (6 - extract(isodow from d)::int + 7) % 7 + 7;
    exit when v_tor is not null;
    if v_sab + 1 < p_hoy - 1 or v_sab > p_hoy + 1 then
      insert into padel_torneos (nombre, estado, canchas, ventanas, cupo_parejas, categorias, creado_por, revision)
      values ('Torneo de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'])[extract(month from d)::int],
        'Programado', '{C1,C2,C3,C4}', jsonb_build_array(jsonb_build_object('fecha',v_sab,'desde','14:00','hasta','23:00'), jsonb_build_object('fecha',v_sab+1,'desde','09:00','hasta','20:00')),
        12, '{Mixta,Femenina,Masculina,Menores}', v_dir, 2) returning id into v_t;
      if v_sab > p_hoy then v_tor := v_sab; end if;
      foreach v_cat in array array['Mixta','Femenina','Masculina','Menores'] loop
        insert into padel_parejas (torneo_id, categoria, nombre) select v_t, v_cat, 'Pareja ' || left(v_cat, 3) || ' ' || x
          from generate_series(1, case v_cat when 'Mixta' then 12 when 'Femenina' then 8 when 'Masculina' then 11 else 6 end) x;
      end loop;
      insert into padel_bloques (tipo, cancha_id, torneo_id, personal_id, inicio, fin, estado, franja, creado_por, creado_en)
      select 'torneo', ca.id, v_t,
        case when x.ini::time = '14:00' and ca.id = 'C1' then 'A' when x.ini::time in ('14:00','20:00') and ca.id = 'C3' and x.dia = 1 then 'B' when x.ini::time = '12:00' and ca.id = 'C2' then 'B' when x.ini::time = '09:00' and ca.id = 'C1' then 'A' end,
        x.ini, least(x.ini + interval '3 hours', x.fin), 'Confirmada', 'pico', v_dir, least(d + time '10:00', v_ahora)
        from (select 1 dia, q ini, v_sab + time '23:00' fin from generate_series(v_sab + time '14:00', v_sab + time '22:00', interval '3 hours') q
              union all select 2, q, v_sab + 1 + time '20:00' from generate_series(v_sab + 1 + time '09:00', v_sab + 1 + time '19:00', interval '3 hours') q) x,
          padel_canchas ca where ca.deporte = 'padel';
    end if;
  end loop;

  -- Clases y escuela: desde el primer día del mes liquidado hasta cinco semanas adelante
  insert into padel_bloques (tipo, cancha_id, personal_id, nivel_id, grupo_id, inicio, fin, estado, franja, creado_por, creado_en)
  select ni.tipo, gr.cancha_id, gr.personal_id, gr.nivel_id, gr.id, f + gr.hora, f + gr.hora + make_interval(mins => ni.duracion), 'Confirmada', padel.franja(f + gr.hora), v_rec, m2
    from padel_grupos gr join padel_niveles ni on ni.id = gr.nivel_id, generate_series(m2::timestamp, p_hoy + 35, interval '1 day') f where extract(isodow from f)::int = any(gr.dias);

  -- Viernes de prueba: Profesor B dicta Avanzado en Cancha 2 de 21 a 22:30
  select * into g from padel_grupos where nombre = 'Avanzado';
  insert into padel_bloques (tipo, cancha_id, personal_id, nivel_id, grupo_id, inicio, fin, estado, franja, nota, creado_por, creado_en)
  values ('clase','C2','B','avanzado',g.id, v_vie + time '21:00', v_vie + time '22:30','Confirmada','pico','Clase de recuperación', v_rec, v_ahora - interval '2 days');

  -- Sábado del torneo relámpago (propuesta pendiente): el primero libre después del viernes de prueba
  v_rel := v_vie + 1; if v_rel = v_tor then v_rel := v_rel + 7; end if;

  -- 40 alquileres en dos semanas. Primero los que tienen un papel en los casos de prueba.
  create temp table tmp_alq (o serial, cancha text, ini timestamp, dur int, jug int, per int, est text) on commit drop;
  insert into tmp_alq (cancha, ini, dur, jug, per, est) values
    ('C1', v_vie + time '17:30', 90, 4, 9, 'Confirmada'),          -- los 90 minutos previos del caso de aceptación
    ('C3', v_rel + time '15:00', 90, 4, 1, 'Confirmada'),          -- los dos que desplazaría el torneo relámpago
    ('C4', v_rel + time '16:30', 90, 3, 12, 'Confirmada'),
    ('C3', v_tor + time '18:00', 90, 4, 2, 'Desplazada');          -- desplazado por el torneo mensual ya aplicado
  -- Tres alquileres de control (ver README): pasados y de lunes a viernes
  d := p_hoy - 1; while extract(isodow from d) > 5 or d = v_vie loop d := d - 1; end loop;
  insert into tmp_alq (cancha, ini, dur, jug, per, est) values
    ('C4', d + time '18:00', 90, 4, 1, 'Jugada'), ('C2', d + time '10:00', 90, 3, 2, 'Jugada'), ('P2', d + time '19:00', 60, 4, 18, 'Jugada');
  n := 7;
  i := 0;
  while n < 40 loop
    i := i + 1; exit when i > 2000;
    d := p_hoy - 7 + (i * 5) % 14;
    select id, deporte into c from padel_canchas order by orden offset (i * 7 + i / 14) % 6 limit 1;
    v_dur := case when c.deporte = 'pickleball' or i % 3 = 0 then 60 else 90 end;
    t := d + (array[time '18:30', time '20:00', time '10:00', time '17:00', time '21:30', time '16:00', time '12:30', time '19:00', time '9:00'])[1 + (i + i / 9) % 9];
    -- Reservados para los casos de prueba
    if d = v_vie and (c.id = 'C1' or (c.id in ('C2','C4') and t::time >= '17:00')) then continue; end if;
    if t between v_ahora - interval '100 minutes' and v_ahora + interval '30 minutes' then continue; end if;
    if d = v_rel and c.id in ('C3','C4') and t::time between '12:30' and '18:00' then continue; end if;
    if c.id in ('C1','C2') and extract(isodow from d) = 6 and t::time < '12:00' then continue; end if;
    if t::time in ('08:00') or exists (select 1 from padel_bloques x where x.cancha_id = c.id and x.rango && tsrange(t, t + make_interval(mins => v_dur)))
       or exists (select 1 from tmp_alq x where x.cancha = c.id and tsrange(x.ini, x.ini + make_interval(mins => x.dur)) && tsrange(t, t + make_interval(mins => v_dur))) then continue; end if;
    n := n + 1;
    v_est := case when t < v_ahora then case when n % 9 = 0 then 'Ausente' when n % 11 = 0 then 'Cancelada' when t > v_ahora - interval '20 hours' then 'Confirmada' else 'Jugada' end
                  else case when n % 13 = 0 then 'Cancelada' when n % 2 = 0 then 'Pendiente' else 'Confirmada' end end;
    insert into tmp_alq (cancha, ini, dur, jug, per, est) values (c.id, t, v_dur, 2 + (n * 7) % 3, 1 + (n * 5) % 24, v_est);
  end loop;
  for s in select * from tmp_alq order by ini, cancha loop
    select deporte into v_dep from padel_canchas where id = s.cancha;
    pr := padel.precio_alquiler(v_dep, s.ini, s.dur, s.jug);
    insert into padel_bloques (tipo, cancha_id, jugador_id, jugadores, inicio, fin, estado, estado_previo, franja, precio, precio_jugador, sena, nota, creado_por, creado_en)
    values ('alquiler', s.cancha, j[s.per], s.jug, s.ini, s.ini + make_interval(mins => s.dur), s.est, case when s.est = 'Desplazada' then 'Confirmada' end,
      pr->>'franja', (pr->>'precio')::int, (pr->>'por_jugador')::int, (pr->>'sena')::int, case when s.o between 5 and 7 then 'Alquiler de control ' || s.o - 4 else '' end, v_rec, least(s.ini - interval '3 days', v_ahora - interval '1 day'))
    returning * into r;
    if s.o = 5 then v_control := r.id; end if;
    if r.estado in ('Confirmada','Jugada','Ausente','Desplazada') or (r.estado = 'Cancelada' and r.numero % 2 = 0) then perform padel.ingreso(r, 'seña', r.sena); end if;
    if r.estado = 'Jugada' then perform padel.ingreso(r, 'saldo', r.precio - r.sena); perform padel.ingreso(r, 'redondeo', r.precio_jugador * r.jugadores - r.precio); end if;
    if r.estado = 'Cancelada' and r.numero % 2 = 0 then perform padel.ingreso(r, 'devolución de seña', -r.sena); end if;
  end loop;

  -- Una clase particular pasada y otra futura
  d := p_hoy + 3; if extract(isodow from d) >= 5 then d := d + 3; end if;
  t := d + time '11:00';
  while exists (select 1 from padel_bloques where cancha_id = 'C4' and rango && tsrange(t, t + interval '1 hour')) loop t := t + interval '30 minutes'; end loop;
  insert into padel_bloques (tipo, cancha_id, personal_id, nivel_id, jugador_id, jugadores, precio, inicio, fin, estado, franja, creado_por, creado_en)
  values ('particular','C4','B','intermedio', j[2], 1, 1200, t, t + interval '1 hour', 'Confirmada', 'valle', v_rec, v_ahora - interval '1 day');

  -- Lo que terminó hace más de 20 horas queda dictado o jugado, con horas al profesor
  update padel_bloques set estado = case tipo when 'torneo' then 'Jugada' else 'Dictada' end, revision = 2
   where tipo in ('clase','escuela','particular','torneo') and fin < v_ahora - interval '20 hours';
  insert into padel_horas select b2.id, b2.personal_id, b2.tipo, to_char(b2.inicio,'YYYY-MM'), padel.horas(b2.inicio,b2.fin), ta.tarifa_hora, x.a, round(padel.horas(b2.inicio,b2.fin) * ta.tarifa_hora * (1 + x.a / 100), 2)
    from padel_bloques b2 join padel_tarifas ta on ta.personal_id = b2.personal_id, lateral (select case when b2.tipo = 'torneo' then 20 else 0 end::numeric a) x where b2.estado in ('Dictada','Jugada');
  insert into padel_ingresos (fecha, tipo, concepto, importe, cancha_id, bloque_id, inscripcion_id, periodo)
  select distinct on (ins.id, to_char(b2.inicio,'YYYY-MM')) b2.inicio::date, b2.tipo, 'cuota mensual', ins.cuota, b2.cancha_id, b2.id, ins.id, to_char(b2.inicio,'YYYY-MM')
    from padel_bloques b2 join padel_inscripciones ins on ins.grupo_id = b2.grupo_id and ins.estado = 'Inscripto' where b2.estado = 'Dictada' order by ins.id, to_char(b2.inicio,'YYYY-MM'), b2.inicio;
  insert into padel_asistencias select b2.id, ins.jugador_id, abs(hashtext(b2.id::text || ins.jugador_id::text)) % 7 <> 0
    from padel_bloques b2 join padel_inscripciones ins on ins.grupo_id = b2.grupo_id and ins.estado = 'Inscripto' where b2.estado = 'Dictada';

  -- Uso de canchas. El último reinicio fue hace 9 días; desde ahí se suma cada bloque jugado.
  v_mt := p_hoy - 9 + time '08:00';
  for c in select * from padel_canchas order by orden loop
    insert into padel_mantenimientos (cancha_id, tarea_id, personal_id, hecho_en, horas_previas)
    values (c.id, case c.deporte when 'padel' then 'cepillado' else 'superficie' end, 'E', v_mt, c.umbral_horas - 2);
    insert into padel_mantenimientos (cancha_id, tarea_id, personal_id, hecho_en, horas_previas)
    values (c.id, 'luminarias', 'E', p_hoy - 12 - c.orden + time '08:00', 0);
    if c.deporte = 'padel' then insert into padel_mantenimientos (cancha_id, tarea_id, personal_id, hecho_en, horas_previas)
      values (c.id, 'vidrios', 'E', p_hoy - case when c.id = 'C4' then 32 else 15 + c.orden end + time '08:00', 0); end if;
    insert into padel_uso (cancha_id, tipo, horas, bloque_id, instante)
    select c.id, 'uso', padel.horas(x.inicio, x.fin), x.id, x.fin from padel_bloques x
     where x.cancha_id = c.id and x.estado in ('Jugada','Dictada','Ausente') and x.fin > v_mt order by x.fin;
    -- Objetivo de horas al día de hoy: C1 a 1 h del umbral cuando empiece el alquiler del viernes, C3 a 3 h, P2 vencida.
    q := case c.id when 'C1' then 59 - (select coalesce(sum(padel.horas(inicio,fin)),0) from padel_bloques where cancha_id = 'C1' and estado in ('Pendiente','Confirmada') and fin <= v_vie + time '17:30')
      when 'C2' then 20 when 'C3' then 57 when 'C4' then 31 when 'P1' then 38 else 80 end;
    q := q - (select coalesce(sum(horas),0) from padel_uso where cancha_id = c.id);
    insert into padel_uso (cancha_id, tipo, horas, instante) values (c.id, 'inicial', q, v_mt);
  end loop;
  update padel_canchas set estado = 'En mantenimiento', revision = 2 where id = 'P2';

  -- Mantenimientos programados. C1: el sábado después del viernes de prueba. C3: mañana.
  -- Las cuatro de pádel: el día antes del torneo, para llegar con el contador en cero, y el lunes siguiente.
  perform padel.sembrar_cepillado('C1', v_vie + 1 + time '08:00', v_rec);
  perform padel.sembrar_cepillado('C3', p_hoy + 1 + time '08:00', v_rec);
  for c in select * from padel_canchas where deporte = 'padel' order by orden loop
    if v_tor - 1 > p_hoy + 1 and not (c.id = 'C1' and v_tor - 1 <= v_vie) then
      perform padel.sembrar_cepillado(c.id, v_tor - 1 + make_interval(hours => 7 + c.orden), v_rec); end if;
    perform padel.sembrar_cepillado(c.id, v_tor + 2 + make_interval(hours => 7 + c.orden), v_rec);
  end loop;

  -- Mes liquidado con una propuesta de ajuste todavía sin aplicar
  insert into padel_liquidaciones select to_char(m2,'YYYY-MM'), m1 + 1 + time '10:00', v_dir, sum(horas), sum(importe) from padel_horas where periodo = to_char(m2,'YYYY-MM');
  insert into padel_ajustes (periodo, personal_id, bloque_id, horas, importe, motivo, creado_por, creado_en)
  select h.periodo, 'B', h.bloque_id, 0.5, 325, 'La clase se extendió media hora por pedido del grupo', v_coo, m1 + 5 + time '11:00'
    from padel_horas h join padel_bloques x on x.id = h.bloque_id where h.periodo = to_char(m2,'YYYY-MM') and h.personal_id = 'B' and h.tipo = 'clase' order by x.inicio limit 1;

  -- Dos propuestas: una pendiente y otra rechazada. Ninguna toca la agenda.
  insert into padel_torneos (nombre, estado, canchas, ventanas, cupo_parejas, categorias, creado_por)
  values ('Relámpago mixto','Propuesto','{C3,C4}', jsonb_build_array(jsonb_build_object('fecha',v_rel,'desde','14:00','hasta','18:00')), 12, '{Mixta}', v_rec) returning id into v_t;
  insert into padel_parejas (torneo_id, categoria, nombre) select v_t, 'Mixta', 'Pareja Mix ' || x from generate_series(1, 5) x;
  insert into padel_planes (codigo, nombre, origen, torneo_id, fecha_base, agenda_base, motivo, creado_por, creado_en)
  values (1,'Relámpago mixto','torneo', v_t, p_hoy, 3, 'Abrir un torneo corto con las parejas en espera', v_rec, v_ahora - interval '3 hours') returning id into v_pl;
  insert into padel_plan_cambios (plan_id, operacion, datos) select v_pl, 'crear', jsonb_build_object('tipo','torneo','torneo_id',v_t,'cancha_id',ca,'fecha',v_rel,'hora',h.h,'duracion',h.du)
    from unnest(array['C3','C4']) ca, (values ('14:00',180),('17:00',60)) h(h,du);
  select * into v_cla from padel_bloques where grupo_id = (select id from padel_grupos where nombre = 'Intermedio') and inicio > v_ahora + interval '1 day' order by inicio limit 1;
  insert into padel_planes (codigo, nombre, origen, estado, fecha_base, agenda_base, motivo, creado_por, creado_en, decidido_por, decidido_en, decision, revision)
  values (2,'Pasar Intermedio a las 18','reprogramacion','Rechazada', p_hoy, 3, 'Dos alumnos pidieron entrar más temprano', v_rec, v_ahora - interval '2 hours', v_dir, v_ahora - interval '1 hour', 'El resto del grupo no puede llegar a las 18', 2) returning id into v_p;
  insert into padel_plan_cambios (plan_id, operacion, bloque_id, bloque_revision, datos) values (v_p,'mover', v_cla.id, 1, jsonb_build_object('fecha',v_cla.inicio::date,'hora','18:00','cancha_id','C3','personal_id','A'));

  -- Excepciones abiertas, una por causa
  select * into r from padel_bloques where estado = 'Desplazada' limit 1;
  insert into padel_excepciones (causa, descripcion, bloque_id, creado_en) values ('bloqueo', 'Alquiler del ' || padel.dia(r.inicio) || ' ' || padel.tramo(r.inicio,r.fin) || ' quedó desplazado por ' || (select nombre from padel_torneos where ventanas->0->>'fecha' = v_tor::text), r.id, v_ahora - interval '1 day');
  insert into padel_avisos (jugador_id, bloque_id, texto, creado_en) select r.jugador_id, r.id, 'Hola, ' || jj.nombre || '. Te escribimos de Pando Padel Club. Tu alquiler del ' || padel.dia(r.inicio) || ' ' || padel.tramo(r.inicio,r.fin) || ' en Cancha 3 quedó sin efecto porque ese horario lo ocupa el torneo mensual. Respondé este mensaje y te buscamos otro lugar.', v_ahora - interval '1 day' from padel_jugadores jj where jj.id = r.jugador_id;
  select * into r from padel_bloques where personal_id = 'D' and estado = 'Confirmada' and inicio > v_ahora + interval '2 days' order by inicio limit 1;
  insert into padel_ausencias (personal_id, desde, hasta, motivo) values ('D', r.inicio::date, r.inicio::date, 'Licencia por un día');
  insert into padel_excepciones (causa, descripcion, bloque_id, creado_en) values ('ausencia', 'Pickleball iniciación del ' || padel.dia(r.inicio) || ' ' || padel.tramo(r.inicio,r.fin) || ' quedó sin profesor: Profesor D no está', r.id, v_ahora - interval '5 hours');
  insert into padel_excepciones (causa, descripcion, cancha_id, creado_en) values ('mantenimiento', 'Pickleball 2 llegó a 80 h de uso (umbral 80 h) y tiene ' || padel.bloques((select count(*) from padel_bloques where cancha_id = 'P2' and estado in ('Pendiente','Confirmada') and inicio > v_ahora)) || ' en la agenda', 'P2', v_ahora - interval '12 hours');
  insert into padel_excepciones (causa, descripcion, grupo_id, creado_en) values ('demanda', 'Iniciación adultos tiene el cupo completo y alumnos en lista de espera', (select id from padel_grupos where nombre = 'Iniciación adultos'), v_ahora - interval '2 days');

  -- Seis comandos: cinco aplicados con revisiones de agenda consecutivas y uno rechazado sin evento.
  -- Explican cómo se llegó al estado inicial. No se vuelven a ejecutar.
  select * into r from padel_bloques where id = v_control;
  update padel_bloques set revision = 3 where id = v_control;
  for s in select * from (values
    (1,'crear_alquiler', v_rec, r.inicio - interval '3 days', null::int, 'bloque', v_control::text, 'creado', null::jsonb, '{"estado":"Pendiente","revision":1}'::jsonb, 'Reservó Cancha 4 de 18 a 19:30', null::text),
    (2,'registrar_sena', v_rec, r.inicio - interval '2 days', 1, 'bloque', v_control::text, 'confirmada', '{"estado":"Pendiente","revision":1}', '{"estado":"Confirmada","revision":2}', 'Seña de $' || r.sena || ' recibida', null),
    (3,'marcar_jugada', v_rec, r.fin + interval '5 minutes', 2, 'bloque', v_control::text, 'jugada', '{"estado":"Confirmada","revision":2}', '{"estado":"Jugada","revision":3}', 'Sumó 1,5 h de uso y cobró el saldo', null),
    (4,'crear_plan', v_rec, v_ahora - interval '2 hours', null, 'plan', v_p::text, 'propuesto', null, '{"estado":"Pendiente"}', 'Propuesta creada. La agenda no cambió', 'Dos alumnos pidieron entrar más temprano'),
    (5,'rechazar_plan', v_dir, v_ahora - interval '1 hour', 1, 'plan', v_p::text, 'rechazado', '{"estado":"Pendiente"}', '{"estado":"Rechazada"}', 'La agenda no cambió', 'El resto del grupo no puede llegar a las 18')
  ) z(o,tipo,actor,cuando,rev,ent,eid,ev,antes,despues,efecto,motivo) loop
    v_cmd := ('00000000-0000-4000-8000-00000000000' || s.o)::uuid;
    insert into padel_comandos values (v_cmd, s.tipo, s.actor, s.cuando, s.rev, jsonb_build_object('semilla', true), 'semilla-' || s.o, 'Aplicado', jsonb_build_object('ok',true,'mensaje',s.efecto), s.ent, s.eid, s.o);
    insert into padel_eventos (comando_id, entidad, entidad_id, tipo, antes, despues, efecto, motivo, actor, instante) values (v_cmd, s.ent, s.eid, s.ev, s.antes, s.despues, s.efecto, s.motivo, s.actor, s.cuando);
  end loop;
  insert into padel_comandos values ('00000000-0000-4000-8000-000000000006','crear_bloque', v_rec, v_ahora - interval '30 minutes', null, '{"semilla":true}', 'semilla-6','Rechazado',
    jsonb_build_object('ok',false,'codigo','SUPERPOSICION_PROFESOR','mensaje','Profesor B ya tiene Avanzado en Cancha 2 de 21 a 22:30.'), null, null, null);
  update padel_agenda set revision = 5 where id = 1;
  drop table tmp_alq; drop table tmp_cuentas;
end $$;
revoke all on function padel.sembrar(date), padel.sembrar_cepillado(text, timestamp, uuid) from public, anon, authenticated;

-- Botón «Restaurar datos de ejemplo» de Ajustes. Solo dirección.
create function public.padel_restaurar_demo() returns void language plpgsql security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion');
  perform 1 from padel_agenda where id = 1 for update;
  perform padel.sembrar(padel.ahora()::date);
end $$;
revoke all on function public.padel_restaurar_demo() from public, anon, authenticated;
grant execute on function public.padel_restaurar_demo() to authenticated;

-- Fechas útiles para recorrer la demo.
create function public.padel_guia_demo() returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public, padel, pg_temp as $$
begin
  perform padel.exigir_rol('direccion','recepcion');
  return jsonb_build_object('sembrada_el', (select sembrada_el from padel_agenda),
    'viernes', (select inicio::date from padel_bloques where nota = 'Clase de recuperación' limit 1),
    'control', (select jsonb_agg(jsonb_build_object('numero',numero,'nota',nota,'inicio',inicio,'precio',precio,'jugadores',jugadores,'por_jugador',precio_jugador,'sena',sena) order by nota) from padel_bloques where nota like 'Alquiler de control%'));
end $$;
revoke all on function public.padel_guia_demo() from public, anon, authenticated;
grant execute on function public.padel_guia_demo() to authenticated;

select padel.sembrar(padel.ahora()::date);
