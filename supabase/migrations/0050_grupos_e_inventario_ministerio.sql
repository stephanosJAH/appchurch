-- =====================================================================
-- 0050_grupos_e_inventario_ministerio.sql — Grupos de trabajo e inventario
-- de un ministerio (UPA-5)
--
-- A. GRUPOS DE TRABAJO
-- --------------------
-- Una división interna del roster: en Alabanza, «Sonido», «Voces», «Banda»;
-- en Junior, las zonas (clases por edad, UPA-7). Es deliberadamente GENERAL y
-- no algo propio de junior: lo que UPA-7 necesita —maestros fijos por zona,
-- alumnos asignados— es exactamente un grupo con responsables. Lo que UPA-7
-- suma encima (asistencia por zona, reemplazos puntuales, premios) se cuelga
-- de `ministerio_grupos.id` sin cambiar esta forma.
--
--   * Integrantes y responsables van en UNA tabla con `responsable boolean`.
--     Un responsable también es parte del grupo: el maestro de una zona está
--     en la zona. Por ahora `responsable` es solo informativo —no da permisos
--     extra—; qué puede hacer un maestro es una pregunta abierta de UPA-7.
--   * Una persona puede estar en varios grupos (en Alabanza se canta y se toca).
--     Si junior necesita «una zona por alumno», es una regla de ese ministerio
--     y va en UPA-7, no un unique general acá.
--   * Solo entran integrantes del ministerio: la FK compuesta contra
--     `ministerio_miembros (ministerio_id, miembro_id)` lo garantiza en la base,
--     y la de `ministerio_grupos (id, ministerio_id)` impide mezclar el grupo
--     de un ministerio con el roster de otro.
--   * Quien sale del roster (`ministerio_miembros.activo = false`) sale de sus
--     grupos: trigger abajo. La fila del roster se conserva (0024), así que la
--     FK sola no lo resolvía.
--   * Borrar un grupo es delete real: hoy no tiene historial propio. Cuando
--     UPA-7 le cuelgue asistencias, pasa a baja lógica como todo lo demás.
--
-- B. INVENTARIO
-- -------------
-- Lista básica de los recursos del ministerio: nombre, cantidad, estado,
-- ubicación y notas. Sin préstamos ni fotos por ahora (decisión de producto).
-- `estado = 'baja'` conserva el ítem a la vista (se rompió, se donó) en vez de
-- borrarlo; borrar queda para lo que se cargó por error.
--
-- C. PERMISOS
-- -----------
-- Los mismos que el roster (`minmiem_all`, 0024): cualquier líder del
-- ministerio o el admin, para todo. Los integrantes no ven ni los grupos ni el
-- inventario — coherente con que hoy tampoco ven el roster (decisión diferida
-- #2 de docs/MINISTERIOS.md). Como `es_lider_de_ministerio` exige el
-- ministerio activo desde 0043, un ministerio dado de baja deja de dar acceso.
-- =====================================================================

-- ===== A. Grupos de trabajo =====

create table if not exists ministerio_grupos (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  nombre        text not null check (btrim(nombre) <> ''),
  descripcion   text,
  created_at    timestamptz not null default now(),
  -- Destino de la FK compuesta de `ministerio_grupo_integrantes`.
  unique (id, ministerio_id)
);

-- Un solo «Sonido» por ministerio.
create unique index if not exists ministerio_grupos_nombre_unico
  on ministerio_grupos (ministerio_id, lower(btrim(nombre)));

create table if not exists ministerio_grupo_integrantes (
  grupo_id      uuid not null,
  ministerio_id uuid not null,
  miembro_id    uuid not null,
  responsable   boolean not null default false,
  created_at    timestamptz not null default now(),
  primary key (grupo_id, miembro_id),
  foreign key (grupo_id, ministerio_id)
    references ministerio_grupos (id, ministerio_id) on delete cascade,
  foreign key (ministerio_id, miembro_id)
    references ministerio_miembros (ministerio_id, miembro_id) on delete cascade
);

create index if not exists idx_min_grupo_int_ministerio
  on ministerio_grupo_integrantes (ministerio_id);
create index if not exists idx_min_grupo_int_miembro
  on ministerio_grupo_integrantes (ministerio_id, miembro_id);

-- Quien sale del roster sale de sus grupos. Corre como quien hace el update
-- (invoker): el líder o el admin que lo dio de baja, a quienes la RLS de abajo
-- ya les deja borrar esas filas.
create or replace function public.quitar_de_grupos_al_salir()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.activo and not new.activo then
    delete from ministerio_grupo_integrantes
    where ministerio_id = new.ministerio_id and miembro_id = new.miembro_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_quitar_de_grupos_al_salir on ministerio_miembros;
create trigger trg_quitar_de_grupos_al_salir
  after update of activo on ministerio_miembros
  for each row execute function public.quitar_de_grupos_al_salir();

-- Alta o edición de un grupo con su lista completa, en una transacción: el
-- payload es el estado final (quien no viene, sale), igual que la asistencia
-- al editar una reunión. SECURITY INVOKER a propósito: la RLS de abajo es la
-- que autoriza, y el chequeo explícito solo está para dar un error legible.
--
-- p_integrantes: [{ "miembro_id": uuid, "responsable": bool }, ...]
create or replace function public.guardar_grupo_ministerio(
  p_ministerio_id uuid,
  p_grupo_id      uuid,
  p_nombre        text,
  p_descripcion   text,
  p_integrantes   jsonb
)
returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_grupo uuid := p_grupo_id;
begin
  if not (es_admin() or es_lider_de_ministerio(p_ministerio_id)) then
    raise exception 'Solo los líderes del ministerio pueden gestionar sus grupos';
  end if;
  if btrim(coalesce(p_nombre, '')) = '' then
    raise exception 'El grupo necesita un nombre';
  end if;

  if v_grupo is null then
    insert into ministerio_grupos (ministerio_id, nombre, descripcion)
    values (p_ministerio_id, btrim(p_nombre), nullif(btrim(coalesce(p_descripcion, '')), ''))
    returning id into v_grupo;
  else
    update ministerio_grupos
       set nombre = btrim(p_nombre),
           descripcion = nullif(btrim(coalesce(p_descripcion, '')), '')
     where id = v_grupo and ministerio_id = p_ministerio_id;
    if not found then
      raise exception 'No encontramos ese grupo en este ministerio';
    end if;
  end if;

  delete from ministerio_grupo_integrantes g
  where g.grupo_id = v_grupo
    and not exists (
      select 1
      from jsonb_array_elements(coalesce(p_integrantes, '[]'::jsonb)) x
      where (x->>'miembro_id')::uuid = g.miembro_id
    );

  -- La FK compuesta rechaza a quien no está en el roster de ESTE ministerio;
  -- el join con `activo` rechaza además a quien ya salió.
  insert into ministerio_grupo_integrantes (grupo_id, ministerio_id, miembro_id, responsable)
  select v_grupo, p_ministerio_id, mm.miembro_id, coalesce((x->>'responsable')::boolean, false)
  from jsonb_array_elements(coalesce(p_integrantes, '[]'::jsonb)) x
  join ministerio_miembros mm
    on mm.ministerio_id = p_ministerio_id
   and mm.miembro_id = (x->>'miembro_id')::uuid
   and mm.activo
  on conflict (grupo_id, miembro_id)
    do update set responsable = excluded.responsable;

  return v_grupo;
end;
$$;

grant execute on function public.guardar_grupo_ministerio(uuid, uuid, text, text, jsonb) to authenticated;

-- ===== B. Inventario =====

do $$ begin
  create type estado_inventario as enum ('bueno', 'a_reparar', 'baja');
exception when duplicate_object then null; end $$;

create table if not exists ministerio_inventario (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  nombre        text not null check (btrim(nombre) <> ''),
  cantidad      integer not null default 1 check (cantidad >= 0),
  estado        estado_inventario not null default 'bueno',
  ubicacion     text,
  notas         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists idx_ministerio_inventario_min
  on ministerio_inventario (ministerio_id);

create or replace function public.inventario_tocar_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  -- Un ítem no se muda de ministerio: la RLS lo autorizaría si el líder lidera
  -- los dos, pero el inventario de cada área es suyo.
  if new.ministerio_id is distinct from old.ministerio_id then
    raise exception 'Un ítem del inventario no puede pasar a otro ministerio';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inventario_updated_at on ministerio_inventario;
create trigger trg_inventario_updated_at
  before update on ministerio_inventario
  for each row execute function public.inventario_tocar_updated_at();

-- ===== C. RLS: líderes del ministerio y admin =====

alter table ministerio_grupos            enable row level security;
alter table ministerio_grupo_integrantes enable row level security;
alter table ministerio_inventario        enable row level security;

drop policy if exists mingrupo_all on ministerio_grupos;
create policy mingrupo_all on ministerio_grupos for all
  using (es_admin() or es_lider_de_ministerio(ministerio_id))
  with check (es_admin() or es_lider_de_ministerio(ministerio_id));

drop policy if exists mingrupoint_all on ministerio_grupo_integrantes;
create policy mingrupoint_all on ministerio_grupo_integrantes for all
  using (es_admin() or es_lider_de_ministerio(ministerio_id))
  with check (es_admin() or es_lider_de_ministerio(ministerio_id));

drop policy if exists mininv_all on ministerio_inventario;
create policy mininv_all on ministerio_inventario for all
  using (es_admin() or es_lider_de_ministerio(ministerio_id))
  with check (es_admin() or es_lider_de_ministerio(ministerio_id));
