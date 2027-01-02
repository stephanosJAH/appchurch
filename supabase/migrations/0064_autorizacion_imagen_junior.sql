-- =====================================================================
-- 0064_autorizacion_imagen_junior.sql — Uso de imagen de un alumno de junior
--
-- Registra si la familia autoriza a sacarle fotos y videos al alumno y a
-- publicarlos (redes, videos de la iglesia). La app no guarda ni publica esas
-- fotos: solo deja asentado el permiso.
--
-- SIN FILA = NO AUTORIZADO. Nadie queda autorizado por omisión, tampoco los
-- alumnos ya cargados.
--
-- Mismo permiso que contactos y cuidados (0057, `puede_ver_ficha_alumno`):
-- líderes de Junior y el maestro TITULAR de la zona actual. Tabla propia y no
-- una columna de `alumno_cuidados`: ahí la sola existencia de la fila significa
-- que se preguntó por alergias. Queda quién lo cambió por última vez y cuándo.
-- =====================================================================

create table public.alumno_imagen (
  ministerio_id   uuid not null references ministerios(id) on delete cascade,
  miembro_id      uuid not null references miembros(id) on delete cascade,
  autorizado      boolean not null,
  actualizado_por uuid references profiles(id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (ministerio_id, miembro_id)
);

comment on table public.alumno_imagen is
  'Autorización de la familia para sacar y publicar fotos y videos del alumno. Sin fila = no autorizado.';

create trigger trg_sella_imagen before insert or update on alumno_imagen
  for each row execute function public.sella_dato_alumno();

alter table alumno_imagen enable row level security;
revoke all on alumno_imagen from public, anon, authenticated;
grant select, insert, update on alumno_imagen to authenticated;

create policy alumno_imagen_ficha on alumno_imagen for all to authenticated
  using (puede_ver_ficha_alumno(ministerio_id, miembro_id))
  with check (puede_ver_ficha_alumno(ministerio_id, miembro_id));
