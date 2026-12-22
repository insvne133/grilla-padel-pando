-- Pando Padel Club · 05 · RLS y permisos
-- Lectura: por fila, según el rol guardado en padel_perfiles. Escritura directa: nadie. Se escribe por padel_comando().

do $$
declare t text; f record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'padel\_%' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  -- Ninguna función queda ejecutable por omisión.
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'padel' or (n.nspname = 'public' and p.proname like 'padel\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
  end loop;
end $$;

revoke all on schema padel from public;
grant usage on schema padel to authenticated;  -- solo para evaluar las políticas
grant execute on function padel.rol(), padel.mi_personal(), padel.mi_jugador(), padel.es_staff() to authenticated;

grant execute on function public.padel_catalogo(), public.padel_disponibilidad(date), public.padel_huecos(date, int), public.padel_grupos_publicos() to anon, authenticated;
grant execute on function public.padel_mi_perfil(), public.padel_comando(uuid, text, int, jsonb), public.padel_agenda_rango(date, date),
  public.padel_previsualizar(jsonb), public.padel_canchas_estado(), public.padel_simular_plan(uuid), public.padel_alternativas(uuid),
  public.padel_metricas(date), public.padel_liquidacion(text), public.padel_historial(text, text), public.padel_bitacora(int) to authenticated;
grant execute on function public.padel_alta_jugador(uuid, text), public.padel_altas_recientes() to service_role;

-- Catálogos sin datos sensibles: cualquier cuenta del club
create policy leer on public.padel_prioridades for select to authenticated using ((select padel.rol()) is not null);
create policy leer on public.padel_precios for select to authenticated using ((select padel.rol()) is not null);
create policy leer on public.padel_niveles for select to authenticated using ((select padel.rol()) is not null);
create policy leer on public.padel_sectores for select to authenticated using ((select padel.rol()) is not null);
create policy leer on public.padel_tareas for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_transiciones for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_canchas for select to authenticated using ((select padel.rol()) in ('direccion','recepcion','profesor'));

-- Personas
create policy leer on public.padel_perfiles for select to authenticated using (user_id = (select auth.uid()) or (select padel.rol()) = 'direccion');
create policy leer on public.padel_personal for select to authenticated using ((select padel.es_staff()) or user_id = (select auth.uid()));
create policy leer on public.padel_personal_niveles for select to authenticated using ((select padel.es_staff()) or personal_id = (select padel.mi_personal()));
create policy leer on public.padel_personal_sectores for select to authenticated using ((select padel.es_staff()) or personal_id = (select padel.mi_personal()));
create policy leer on public.padel_ausencias for select to authenticated using ((select padel.es_staff()) or personal_id = (select padel.mi_personal()));

-- Agenda
create policy leer on public.padel_bloques for select to authenticated using (
  (select padel.es_staff())
  or personal_id = (select padel.mi_personal())
  or jugador_id = (select padel.mi_jugador()));
create policy leer on public.padel_grupos for select to authenticated using ((select padel.es_staff()) or personal_id = (select padel.mi_personal()));
create policy leer on public.padel_inscripciones for select to authenticated using (
  (select padel.es_staff())
  or jugador_id = (select padel.mi_jugador())
  or grupo_id in (select id from public.padel_grupos where personal_id = (select padel.mi_personal()))
  or grupo_id in (select b.grupo_id from public.padel_bloques b where b.personal_id = (select padel.mi_personal())));  -- quien cubre una clase pasa lista
create policy leer on public.padel_jugadores for select to authenticated using (
  (select padel.es_staff())
  or user_id = (select auth.uid())
  or ((select padel.rol()) = 'profesor' and (
    id in (select jugador_id from public.padel_inscripciones) or id in (select jugador_id from public.padel_bloques where jugador_id is not null))));
create policy leer on public.padel_asistencias for select to authenticated using (
  (select padel.es_staff())
  or jugador_id = (select padel.mi_jugador())
  or bloque_id in (select id from public.padel_bloques where personal_id = (select padel.mi_personal())));
create policy leer on public.padel_avisos for select to authenticated using (
  (select padel.es_staff()) or jugador_id = (select padel.mi_jugador()) or personal_id = (select padel.mi_personal()));
create policy leer on public.padel_torneos for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_parejas for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_planes for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_plan_cambios for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_excepciones for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_mantenimientos for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_uso for select to authenticated using ((select padel.es_staff()));
create policy leer on public.padel_agenda for select to authenticated using ((select padel.es_staff()));

-- Dinero, configuración y auditoría: solo dirección
create policy leer on public.padel_config for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_tarifas for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_horas for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_ingresos for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_liquidaciones for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_ajustes for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_permisos for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_eventos for select to authenticated using ((select padel.rol()) = 'direccion');
create policy leer on public.padel_comandos for select to authenticated using ((select padel.rol()) = 'direccion' or actor = (select auth.uid()));

-- Toda función interna que no lo declaró queda con búsqueda de esquema explícita.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'padel' and p.proconfig is null loop
    execute format('alter function %s set search_path = pg_catalog, public, padel', f.firma);
  end loop;
end $$;
