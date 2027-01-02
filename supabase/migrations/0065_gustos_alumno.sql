-- =====================================================================
-- 0065_gustos_alumno.sql — Hobbies y actividades que le gustan al alumno
--
-- Texto libre de la ficha de junior, para que el maestro lo conozca y prepare
-- la clase. Mismo permiso que el resto de la ficha (0057,
-- `puede_ver_ficha_alumno`): líderes de Junior y maestro TITULAR de la zona
-- actual. No va en `miembros`, que tiene otros lectores.
-- Sin fila o con `gustos` null = sin cargar.
-- =====================================================================

create table public.alumno_gustos (
  ministerio_id   uuid not null references ministerios(id) on delete cascade,
  miembro_id      uuid not null references miembros(id) on delete cascade,
  gustos          text check (length(gustos) <= 500),
  actualizado_por uuid references profiles(id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (ministerio_id, miembro_id)
);

create trigger trg_sella_gustos before insert or update on alumno_gustos
  for each row execute function public.sella_dato_alumno();

alter table alumno_gustos enable row level security;
revoke all on alumno_gustos from public, anon, authenticated;
grant select, insert, update on alumno_gustos to authenticated;

create policy alumno_gustos_ficha on alumno_gustos for all to authenticated
  using (puede_ver_ficha_alumno(ministerio_id, miembro_id))
  with check (puede_ver_ficha_alumno(ministerio_id, miembro_id));
