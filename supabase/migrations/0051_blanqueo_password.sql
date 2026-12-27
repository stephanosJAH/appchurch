-- =====================================================================
-- 0051_blanqueo_password.sql
-- Hallazgo #8 Parte C: "me olvidé la contraseña".
--
-- Sin email real no hay link de recuperación: el blanqueo lo hace un admin.
-- El plan original (PLAN-RED-IGLESIA, Fase 5) era una Edge Function con
-- `service_role`; se hace como RPC security definer porque así vive toda la
-- autorización del proyecto (RLS + RPC), queda en las migraciones y no suma
-- un deploy aparte. GoTrue guarda bcrypt en `auth.users.encrypted_password`,
-- que es lo que produce `crypt(..., gen_salt('bf'))`.
--
-- Flujo:
--   1. Admin -> `admin_blanquear_password(uid)`: genera una temporal, la
--      devuelve UNA vez (no se guarda en claro), corta las sesiones abiertas
--      de esa cuenta y marca `profiles.debe_cambiar_password`.
--   2. El admin se la dicta a la persona; entra con ella.
--   3. Con la marca puesta la app no deja pasar de la pantalla de cambio
--      (`app/cambiar-password.tsx`). Al cambiarla con `updateUser`, el
--      trigger de abajo baja la marca: se baja porque la contraseña cambió
--      de verdad, no porque el cliente lo diga.
--
-- Solo admin (decisión de producto, 2026-12-27). Nadie se blanquea a sí
-- mismo: quien sabe la suya la cambia en Mis datos.
--
-- No resuelve las cuentas viejas con email real (anteriores al identificador
-- sintético): el login normaliza lo tipeado a `...@u.appchurch.app` y esas
-- cuentas no matchean, tengan la contraseña que tengan.
-- =====================================================================

alter table public.profiles
  add column if not exists debe_cambiar_password boolean not null default false;
-- Sin grant de UPDATE (0029): solo la escriben la RPC y el trigger.

-- ===== Blanqueo (admin) =====
create or replace function public.admin_blanquear_password(p_user_id uuid)
returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  -- Sin caracteres que se confunden al dictarlos (0/o, 1/l/i).
  alfabeto constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea;
  pw text;
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede blanquear contraseñas' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No podés blanquear tu propia contraseña: cambiala desde Mis datos' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;

  -- 8 caracteres en dos bloques ("k7mq-x2pt"). Cumple `passwordProblem`
  -- (≥8, no solo números): se repite hasta que haya al menos una letra.
  loop
    bytes := gen_random_bytes(8);
    pw := '';
    for i in 0..7 loop
      pw := pw || substr(alfabeto, (get_byte(bytes, i) % length(alfabeto)) + 1, 1);
      if i = 3 then pw := pw || '-'; end if;
    end loop;
    exit when pw ~ '[a-z]';
  end loop;

  -- Avisa al trigger que este cambio NO es la persona eligiendo la suya.
  perform set_config('app.blanqueo_password', 'on', true);
  update auth.users
     set encrypted_password = crypt(pw, gen_salt('bf')),
         updated_at = now()
   where id = p_user_id;
  perform set_config('app.blanqueo_password', 'off', true);

  -- Quien tenga la sesión abierta en otro teléfono queda afuera al vencer su
  -- access token (≤1 h): sin refresh token no la renueva.
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  delete from auth.sessions where user_id = p_user_id;

  update profiles set debe_cambiar_password = true where id = p_user_id;
  return pw;
end;
$$;

revoke all on function public.admin_blanquear_password(uuid) from public, anon;
grant execute on function public.admin_blanquear_password(uuid) to authenticated;

-- ===== La marca baja cuando la contraseña cambia de verdad =====
create or replace function public.tg_password_cambiada()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     and coalesce(current_setting('app.blanqueo_password', true), 'off') <> 'on' then
    update profiles set debe_cambiar_password = false
     where id = new.id and debe_cambiar_password;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_password_cambiada on auth.users;
create trigger trg_password_cambiada
  after update of encrypted_password on auth.users
  for each row execute function public.tg_password_cambiada();
