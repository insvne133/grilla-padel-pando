-- Pando Padel Club · 06 · Cuentas de prueba
-- Datos sintéticos. Contraseña de todas: PandoDemo2026  (cambiala abajo antes de usar esto fuera de la demo).
-- Se crean ya confirmadas: no se envía ningún correo.

do $$
declare c record; v_id uuid; v_clave text := 'PandoDemo2026';
begin
  for c in select * from (values
    ('direccion@demo.pandopadel.uy',   'direccion', 'Dirección'),
    ('coordinacion@demo.pandopadel.uy','direccion', 'Coordinación'),
    ('recepcion@demo.pandopadel.uy',   'recepcion', 'Recepción'),
    ('profesor.a@demo.pandopadel.uy',  'profesor',  'Profesor A'),
    ('profesor.b@demo.pandopadel.uy',  'profesor',  'Profesor B'),
    ('jugador1@demo.pandopadel.uy',    'jugador',   'Jugador 1'),
    ('jugador2@demo.pandopadel.uy',    'jugador',   'Jugador 2')) t(email, rol, nombre) loop
    select id into v_id from auth.users where email = c.email;
    if v_id is null then
      v_id := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', c.email,
        extensions.crypt(v_clave, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
      insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (v_id, v_id::text, 'email', jsonb_build_object('sub', v_id::text, 'email', c.email, 'email_verified', true), now(), now(), now());
    end if;
    insert into public.padel_perfiles (user_id, rol, nombre) values (v_id, c.rol, c.nombre)
    on conflict (user_id) do update set rol = excluded.rol, nombre = excluded.nombre;
  end loop;
end $$;
