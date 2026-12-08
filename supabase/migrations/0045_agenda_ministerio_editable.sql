-- =====================================================================
-- 0045_agenda_ministerio_editable.sql
-- El admin puede cambiar el ministerio de una actividad o un evento después
-- del alta (afloja el congelamiento de 0044, a pedido del producto). Para los
-- líderes sigue fijo: decisión de producto, no solo de seguridad — mover algo
-- de ministerio es reorganizar la agenda de la iglesia, y eso es del admin.
--
-- El trigger es el que corta (las policies de 0044 dejarían a un líder mover
-- entre ministerios que lidera: `using` mira la fila vieja y `with check` la
-- nueva). `es_admin()` dentro del trigger; con `auth.uid() is null` (SQL
-- Editor, service_role) se respeta lo que venga, como en 0044.
--
-- El flyer sigue acotado a la carpeta del alcance (`*_adjunto_propio`): al
-- cambiar de ministerio la app vuelve a subirlo a la carpeta nueva antes de
-- guardar (lib/storage.ts → moverAdjunto). Si alguien manda la URL vieja, el
-- check rechaza el update.
--
-- `creado_por` se sigue fijando igual que en 0044.
-- =====================================================================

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

  if auth.uid() is not null
     and new.ministerio_id is distinct from old.ministerio_id
     and not es_admin() then
    raise exception 'Solo la administración puede cambiar el ministerio de una publicación'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on column actividades.ministerio_id is
  'Alcance: null = de toda la iglesia (la escribe el admin); con uuid = de ese ministerio (la escribe cualquiera de sus líderes). Solo el admin la cambia después del alta (0045).';
comment on column eventos.ministerio_id is
  'Alcance: null = de toda la iglesia (lo escribe el admin); con uuid = de ese ministerio (lo escribe cualquiera de sus líderes). Solo el admin lo cambia después del alta (0045).';
