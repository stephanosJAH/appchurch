-- =====================================================================
-- 0046_predicas.sql
-- Prédica de la reunión general: video, resumen y PDF publicados para la
-- iglesia, más las notas privadas de cada persona.
--
-- QUÉ ES
-- ------
-- Decisión de producto (2026-12-11): "la reunión contiene la prédica". La
-- reunión general (0041) sigue siendo lo que era —asistencia + acta interna,
-- solo admin, sin ofrenda— y la prédica es su CARA PÚBLICA: lo que ven los
-- miembros (título, predicador, cita, resumen, link de YouTube, PDF) y sobre lo
-- que cada uno toma notas.
--
-- POR QUÉ TABLA PROPIA Y NO COLUMNAS EN `reuniones_generales`
-- -----------------------------------------------------------
-- La RLS decide por fila, no por columna. Con el acta y el material publicado
-- en la misma fila, abrirle la lectura a los miembros les abría también el
-- acta y la lista de asistentes, y un `select *` descuidado alcanzaba para
-- mostrarlos. Separadas, cada una tiene su audiencia y sus autores: el acta la
-- escribe el admin, la prédica también el equipo de medios.
--
-- Se vinculan por FECHA, no por FK: las dos son "una por día" (`unique`), y
-- medios carga la prédica sin poder ver `reuniones_generales` (es admin-only),
-- así que no podría elegir a qué fila colgarla. Que la prédica exista aunque el
-- admin todavía no registró la asistencia es lo esperado: el video sale el
-- mismo día, la asistencia se carga cuando se puede.
--
-- NO HAY OFRENDA. La ofrenda del culto sigue diferida (docs/REUNION-OBREROS.md,
-- diferido #3): necesita tesorería asignada y correcciones con rastro.
--
-- QUIÉN PUBLICA: `puede_publicar_predicas()` = admin, o líder de un ministerio
-- marcado con `publica_predicas` (el equipo de medios). El poder sale de la
-- asignación, como en el resto de la app: marcar el ministerio es cosa del
-- admin (trigger abajo), y quién lo lidera también (`minlid_admin`, 0024).
-- Todos los que pueden publicar pueden todo —incluido editar lo que cargó
-- otro—: `creado_por` es auditoría, nunca un candado.
--
-- NOTAS PRIVADAS: solo su dueño las lee y escribe. Sin excepción para el admin,
-- a propósito: son notas de un sermón (oración, vida personal), la app no tiene
-- ningún caso para leerlas, y si un admin pudiera, mucha gente no escribiría.
-- La promesa honesta es "nadie las ve desde la app"; el acceso directo a la
-- base (dashboard de Supabase) sigue existiendo. Abrirlas después rompería una
-- garantía ya dada sobre datos ya escritos: no se hace sin decisión explícita.
--
-- BORRAR: una prédica con notas no se puede borrar (`on delete restrict`
-- desde `notas_predica`: la FK se verifica sin RLS, así que cuenta las notas de
-- todos). Para sacarla de la vista se despublica. Una cargada por error, sin
-- notas, sí se borra.
--
-- Depende de 0002 (es_admin), 0013 (es_miembro_activo), 0024/0043
-- (ministerios, ministerio_lideres), 0033/0039 (bucket `adjuntos`) y 0037
-- (app.eliminando_cuenta).
-- =====================================================================


-- ===== A. Qué ministerio es el equipo de medios =====
-- Columna y no un "ministerio especial" por nombre: renombrarlo no tiene que
-- quitarle el permiso, y si algún día son dos equipos, se marcan los dos.
alter table ministerios
  add column if not exists publica_predicas boolean not null default false;

comment on column ministerios.publica_predicas is
  'Sus líderes cargan y publican prédicas (0046). Solo lo cambia un admin.';

-- `min_lider_update` (0024) deja al líder editar SU ministerio, y la RLS no
-- distingue columnas: sin esto, un líder se daba a sí mismo el permiso de
-- publicar para toda la iglesia. Mismo patrón que `solo_admin_baja_ministerio`.
create or replace function public.solo_admin_marca_publica_predicas()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or es_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.publica_predicas := false;
  elsif new.publica_predicas is distinct from old.publica_predicas then
    raise exception 'Solo un administrador puede habilitar a un ministerio para publicar prédicas';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_solo_admin_marca_publica_predicas on ministerios;
create trigger trg_solo_admin_marca_publica_predicas
  before insert or update on ministerios
  for each row execute function public.solo_admin_marca_publica_predicas();


-- ===== B. Helper de permiso =====
-- La única definición de "puede publicar". Si mañana el criterio cambia, cambia
-- acá y en ningún otro lado (tabla, storage y la UI la consultan a ella).
create or replace function public.puede_publicar_predicas()
returns boolean language sql security definer set search_path = public stable as $$
  select es_admin() or exists (
    select 1
    from ministerio_lideres l
    join ministerios m on m.id = l.ministerio_id
    where l.profile_id = auth.uid() and m.activo and m.publica_predicas
  );
$$;

grant execute on function public.puede_publicar_predicas() to authenticated;


-- ===== C. Prédicas =====
create table predicas (
  id           uuid primary key default gen_random_uuid(),
  -- Una por fecha, como la reunión general a la que corresponde.
  fecha        date not null unique,
  titulo       text not null check (length(btrim(titulo)) between 1 and 200),
  predicador   text check (length(predicador) <= 120),   -- texto libre: puede ser invitado
  cita_biblica text check (length(cita_biblica) <= 200),
  resumen      text check (length(resumen) <= 50000),     -- marcas de lib/richText.ts
  -- Solo el ID: la URL se reconstruye en el cliente (lib/youtube.ts), nunca se
  -- abre una cadena guardada. Null = el video todavía no está subido.
  video_id     text check (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  -- Path dentro de `adjuntos`, no URL (mismo criterio que profiles.foto_path,
  -- 0040): no puede apuntar a otro servidor.
  pdf_path     text check (pdf_path ~ '^predicas/[0-9a-fA-F-]{36}\.pdf$'),
  publicada    boolean not null default false,
  publicada_en timestamptz,
  creado_por   uuid references profiles(id) on delete set null,
  editado_por  uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index idx_predicas_fecha on predicas (fecha desc);

comment on table predicas is
  'Cara pública de la reunión general (misma fecha): resumen, video y PDF. Ver la cabecera de 0046.';
comment on column predicas.creado_por is
  'Auditoría, no candado: cualquiera que pueda publicar edita cualquier prédica.';

create or replace function public.predicas_auditoria()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.creado_por := auth.uid();
    new.editado_por := null;
    new.created_at := now();
  else
    -- `eliminar_mi_cuenta` (0037) pone estas columnas en null por la FK.
    if current_setting('app.eliminando_cuenta', true) is distinct from 'on' then
      new.creado_por := old.creado_por;
      new.created_at := old.created_at;
      new.editado_por := coalesce(auth.uid(), old.editado_por);
    end if;
  end if;
  new.updated_at := now();
  if new.publicada and (tg_op = 'INSERT' or not old.publicada) then
    new.publicada_en := now();
  elsif not new.publicada then
    new.publicada_en := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_predicas_auditoria on predicas;
create trigger trg_predicas_auditoria
  before insert or update on predicas
  for each row execute function public.predicas_auditoria();

alter table predicas enable row level security;

-- Miembros activos ven las publicadas; quien publica ve también los borradores.
create policy pred_select on predicas for select
  using ((publicada and es_miembro_activo()) or puede_publicar_predicas());

create policy pred_insert on predicas for insert
  with check (puede_publicar_predicas());

create policy pred_update on predicas for update
  using (puede_publicar_predicas()) with check (puede_publicar_predicas());

-- Con notas, la FK lo impide (ver cabecera).
create policy pred_delete on predicas for delete
  using (puede_publicar_predicas());


-- ===== D. Notas personales =====
create table notas_predica (
  profile_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  predica_id uuid not null references predicas(id) on delete restrict,
  texto      text not null check (length(texto) <= 20000),
  updated_at timestamptz not null default now(),
  primary key (profile_id, predica_id)
);

comment on table notas_predica is
  'Notas privadas de cada persona sobre una prédica. Solo las lee su dueño, ni siquiera un admin (0046).';

create or replace function public.notas_predica_toca()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_notas_predica_toca on notas_predica;
create trigger trg_notas_predica_toca
  before insert or update on notas_predica
  for each row execute function public.notas_predica_toca();

alter table notas_predica enable row level security;

create policy notas_select on notas_predica for select
  using (profile_id = auth.uid());

-- Solo sobre una prédica que la persona puede ver: el `exists` corre con la
-- RLS de `predicas`, así que un borrador no admite notas de un miembro.
create policy notas_insert on notas_predica for insert
  with check (
    profile_id = auth.uid()
    and es_miembro_activo()
    and exists (select 1 from predicas p where p.id = predica_id)
  );

create policy notas_update on notas_predica for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

create policy notas_delete on notas_predica for delete
  using (profile_id = auth.uid());


-- ===== E. PDF en el bucket público `adjuntos`, carpeta `predicas/` =====
-- Público como los flyers: es el resumen de un sermón que ya está en YouTube.
-- El bucket ya limita tamaño (10 MB) y tipos (0039); el admin ya escribía en
-- todo el bucket (0007), esto suma al equipo de medios solo en su carpeta.
create or replace function public.publica_en_carpeta_predicas(p_name text)
returns boolean language sql stable set search_path = public as $$
  select (storage.foldername(p_name))[1] = 'predicas'
     and array_length(storage.foldername(p_name), 1) = 1
     and public.puede_publicar_predicas();
$$;

grant execute on function public.publica_en_carpeta_predicas(text) to authenticated;

drop policy if exists "adjuntos_predicas_insert" on storage.objects;
create policy "adjuntos_predicas_insert" on storage.objects for insert
  to authenticated
  with check (bucket_id = 'adjuntos' and public.publica_en_carpeta_predicas(name));

drop policy if exists "adjuntos_predicas_delete" on storage.objects;
create policy "adjuntos_predicas_delete" on storage.objects for delete
  to authenticated
  using (bucket_id = 'adjuntos' and public.publica_en_carpeta_predicas(name));
