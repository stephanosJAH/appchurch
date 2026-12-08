-- =====================================================================
-- 0044_agenda_por_ministerio.sql
-- Actividades y eventos pasan a ser de la iglesia o de un ministerio.
--
-- Cierra los diferidos #5 (audiencia) y #8 (quién gestiona) de
-- docs/ACTIVIDADES-Y-EVENTOS.md y el #1 de docs/MINISTERIOS.md. Calca el
-- precedente de `anuncios` (0026/0038) en vez de inventar otro.
--
-- QUÉ
-- ---
-- * `ministerio_id` (null = de toda la iglesia) en `actividades` y `eventos`.
--   Columna y no tabla puente: no hay caso real de co-organización entre
--   ministerios, y con una sola columna el permiso es un `case` de dos ramas.
--   Si aparece, la tabla puente se llena con un `insert … select` desde acá.
--   `on delete cascade`, nunca `set null`: un `set null` convertiría lo de un
--   ministerio en general —más gente lo vería y pasaría a ser del admin— sin
--   que nadie lo decida. La baja normal de un ministerio es lógica (`activo`).
-- * `audiencia`: quién lo ve.
--     'iglesia'      → toda la congregación (con la etiqueta del ministerio).
--     'integrantes'  → solo líderes y participantes del ministerio (ej. el
--                      ensayo de alabanza). Solo existe para lo de un
--                      ministerio: lo general es siempre de la iglesia.
--   El corte es de LECTURA (RLS), no de presentación. Ojo: el flyer vive en
--   el bucket público `adjuntos` (0007), así que una actividad "integrantes"
--   esconde la fila, no la imagen a quien tenga la URL.
--
-- QUIÉN
-- -----
-- * Escribe: lo general, el admin; lo de un ministerio, el admin o CUALQUIER
--   líder de ese ministerio — incluido editar lo que cargó otro (permiso por
--   pertenencia, `es_lider_de_ministerio`, nunca `creado_por = auth.uid()`).
-- * Borrar: un evento lo borra quien lo puede escribir; una actividad solo el
--   admin — el líder la da de baja con `activa = false`, igual que el admin
--   en la práctica.
-- * El ministerio queda fijo después del alta (trigger): simplifica el check
--   del flyer y evita que algo cambie de manos por una edición.
-- * Ministerio dado de baja: desde 0043 sus líderes ya no escriben (los
--   helpers exigen `m.activo`), y acá sus actividades/eventos dejan de verse.
--   No se desactivan en cascada: si el admin lo reactiva, vuelven como estaban.
--
-- FLYER
-- -----
-- Hasta ahora `adjunto_url` lo escribía solo el admin. Abierta a los líderes,
-- cualquiera podría apuntarla a un servidor ajeno (que vería la IP de cada uno
-- que abre el evento, o serviría un PDF malicioso que `abrirAdjunto()` deja
-- pasar porque solo mira `https://`). Mismo check que `ministerios.imagen_url`
-- (0033): lo de un ministerio, bajo `adjuntos/ministerios/<ministerio_id>/`;
-- lo general, en el bucket `adjuntos`. `not valid` para no frenar el deploy
-- por una fila vieja rara: se aplica a todo lo que se escriba desde ahora.
--
-- `eventos.tipo` y `eventos.discipulado_id` (0001) quedan como están: el
-- alcance sale de `ministerio_id`, no de `tipo = 'general'`. Limpiarlas es
-- otra tanda.
--
-- Depende de 0024/0043 (es_lider_de_ministerio / participo_del_ministerio),
-- 0033 (carpeta del ministerio en `adjuntos`) y 0037 (app.eliminando_cuenta).
-- =====================================================================

-- ===== Columnas =====
alter table actividades
  add column if not exists ministerio_id uuid references ministerios(id) on delete cascade,
  add column if not exists audiencia     text not null default 'iglesia';

alter table eventos
  add column if not exists ministerio_id uuid references ministerios(id) on delete cascade,
  add column if not exists audiencia     text not null default 'iglesia';

create index if not exists idx_actividades_ministerio on actividades (ministerio_id);
create index if not exists idx_eventos_ministerio     on eventos (ministerio_id);

alter table actividades drop constraint if exists actividades_audiencia_valida;
alter table actividades add constraint actividades_audiencia_valida check (
  audiencia = 'iglesia' or (audiencia = 'integrantes' and ministerio_id is not null)
);

alter table eventos drop constraint if exists eventos_audiencia_valida;
alter table eventos add constraint eventos_audiencia_valida check (
  audiencia = 'iglesia' or (audiencia = 'integrantes' and ministerio_id is not null)
);

comment on column actividades.ministerio_id is
  'Alcance: null = de toda la iglesia (la escribe el admin); con uuid = de ese ministerio (la escribe cualquiera de sus líderes). Fijo después del alta.';
comment on column eventos.ministerio_id is
  'Alcance: null = de toda la iglesia (lo escribe el admin); con uuid = de ese ministerio (lo escribe cualquiera de sus líderes). Fijo después del alta.';
comment on column actividades.audiencia is
  'Quién la ve: iglesia (toda la congregación) o integrantes (solo líderes y participantes del ministerio). Lo general es siempre iglesia.';
comment on column eventos.audiencia is
  'Quién lo ve: iglesia (toda la congregación) o integrantes (solo líderes y participantes del ministerio). Lo general es siempre iglesia.';

-- ===== Flyer acotado a la carpeta que corresponde =====
alter table actividades drop constraint if exists actividades_adjunto_propio;
alter table actividades add constraint actividades_adjunto_propio check (
  adjunto_url is null
  or adjunto_url ~ ('^https://[^/]+/storage/v1/object/public/adjuntos/'
                    || case when ministerio_id is null then '[^/]+$'
                            else 'ministerios/' || ministerio_id::text || '/[^/]+$' end)
) not valid;

alter table eventos drop constraint if exists eventos_adjunto_propio;
alter table eventos add constraint eventos_adjunto_propio check (
  adjunto_url is null
  or adjunto_url ~ ('^https://[^/]+/storage/v1/object/public/adjuntos/'
                    || case when ministerio_id is null then '[^/]+$'
                            else 'ministerios/' || ministerio_id::text || '/[^/]+$' end)
) not valid;

-- ===== Autor y alcance los fija la base =====
-- `creado_por` es un dato (quién lo cargó), no un candado: en el alta lo pone
-- la base —mismo motivo que `anuncios_fija_autor` (0039): si no, un líder
-- podría firmar con otra cuenta—, y en la edición se conserva. La excepción es
-- `eliminar_mi_cuenta` (0037), que lo pone en null con `app.eliminando_cuenta`.
--
-- `ministerio_id` no cambia después del alta. Con `auth.uid() is null` (SQL
-- Editor, service_role) se respeta lo que venga, como en 0010/0022/0039.
alter table actividades alter column creado_por set default auth.uid();
alter table eventos     alter column creado_por set default auth.uid();

create or replace function public.agenda_fija_autor_y_alcance()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.creado_por := auth.uid();
    end if;
    return new;
  end if;

  if current_setting('app.eliminando_cuenta', true) is distinct from 'on' then
    new.creado_por := old.creado_por;
  end if;

  if auth.uid() is not null and new.ministerio_id is distinct from old.ministerio_id then
    raise exception 'El ministerio no se puede cambiar después de crear la publicación'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_actividades_fija_autor_y_alcance on actividades;
create trigger trg_actividades_fija_autor_y_alcance
  before insert or update on actividades
  for each row execute function public.agenda_fija_autor_y_alcance();

drop trigger if exists trg_eventos_fija_autor_y_alcance on eventos;
create trigger trg_eventos_fija_autor_y_alcance
  before insert or update on eventos
  for each row execute function public.agenda_fija_autor_y_alcance();

-- ===== ¿Quién ve algo con este alcance? =====
-- General: cualquiera autenticado, como hasta ahora (el `pendiente` se frena
-- en la UI, no en RLS — docs/ROLES-Y-PERMISOS.md, nota ³). De un ministerio:
-- solo si el ministerio está activo y, si es "integrantes", solo su gente.
-- Definer porque lee `ministerios.activo` sin depender de `min_select`.
create or replace function public.ve_agenda_de(p_ministerio uuid, p_audiencia text)
returns boolean language sql security definer set search_path = public stable as $$
  select case
    when p_ministerio is null then true
    else exists (select 1 from ministerios m where m.id = p_ministerio and m.activo)
         and (p_audiencia = 'iglesia'
              or es_lider_de_ministerio(p_ministerio)
              or participo_del_ministerio(p_ministerio))
  end;
$$;

grant execute on function public.ve_agenda_de(uuid, text) to authenticated;

-- ¿Puede escribir algo con este alcance? Espejo de `anun_write` (0026).
create or replace function public.gestiona_agenda_de(p_ministerio uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select case
    when p_ministerio is null then es_admin()
    else es_admin() or es_lider_de_ministerio(p_ministerio)
  end;
$$;

grant execute on function public.gestiona_agenda_de(uuid) to authenticated;

-- =====================================================================
-- RLS
-- =====================================================================

-- ----- eventos -----
-- Lectura: el admin todo; los líderes, todo lo de su ministerio (también lo
-- vencido, para gestionarlo); el resto, lo vigente que su alcance le deja ver.
drop policy if exists ev_select on eventos;
create policy ev_select on eventos for select using (
  es_admin()
  or (ministerio_id is not null and es_lider_de_ministerio(ministerio_id))
  or (fecha_fin >= now() and ve_agenda_de(ministerio_id, audiencia))
);

-- El `with check` corre sobre la fila NUEVA: un líder no puede crear algo
-- general ni moverlo a un ministerio que no lidera.
drop policy if exists ev_write on eventos;
create policy ev_write on eventos for all
  using (gestiona_agenda_de(ministerio_id))
  with check (gestiona_agenda_de(ministerio_id));

-- ----- actividades -----
drop policy if exists act_select on actividades;
create policy act_select on actividades for select using (
  es_admin()
  or (ministerio_id is not null and es_lider_de_ministerio(ministerio_id))
  or (activa and ve_agenda_de(ministerio_id, audiencia))
);

-- Alta y edición como en eventos; el borrado físico queda para el admin.
drop policy if exists act_write on actividades;

drop policy if exists act_insert on actividades;
create policy act_insert on actividades for insert
  with check (gestiona_agenda_de(ministerio_id));

drop policy if exists act_update on actividades;
create policy act_update on actividades for update
  using (gestiona_agenda_de(ministerio_id))
  with check (gestiona_agenda_de(ministerio_id));

drop policy if exists act_delete on actividades;
create policy act_delete on actividades for delete
  using (es_admin());
