-- =====================================================================
-- 0057_ficha_alumno.sql — Ficha individual del alumno de junior (UPA-36)
--
-- A. INSCRIPCIONES. `zona_alumnos` (0052) guarda solo la zona ACTUAL. Acá queda
--    el período en cada zona, mantenido por trigger: da la antigüedad, el
--    historial de zonas y qué clases cuentan para la asistencia.
-- B. DATOS RESERVADOS. Contactos (responsables, emergencia, autorizados a
--    retirar) y cuidados de salud, en tablas propias: ningún listado ni
--    `personas_de_zonas` los trae. No van en `miembros`, que tiene otros lectores.
-- C. QUIÉN. `puede_ver_ficha_alumno`: admin, líder o maestro TITULAR de la zona
--    actual del alumno. Un reemplazo (0056) no. Quien ve, edita.
--    Tras la baja nadie los lee: se conservan por si el alumno se reinscribe.
-- =====================================================================

-- ===== A. Períodos en cada zona =====

create table public.zona_inscripciones (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  miembro_id    uuid not null references miembros(id) on delete cascade,
  zona_id       uuid not null,
  desde         date not null default public.hoy_junior(),
  hasta         date check (hasta >= desde),  -- null = inscripción vigente
  foreign key (zona_id, ministerio_id) references zonas(id, ministerio_id) on delete cascade
);
create unique index zona_inscripciones_vigente
  on zona_inscripciones (ministerio_id, miembro_id) where hasta is null;
create index zona_inscripciones_alumno on zona_inscripciones (miembro_id, ministerio_id);
create index zona_inscripciones_zona on zona_inscripciones (zona_id);

-- Sin acceso por API: se lee por `ficha_alumno_zona`.
alter table zona_inscripciones enable row level security;
revoke all on zona_inscripciones from public, anon, authenticated;

create function public.registrar_inscripcion_zona() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' then
    -- Un paso corregido el mismo día y sin lista tomada no es historia.
    delete from zona_inscripciones i
    where i.ministerio_id = old.ministerio_id and i.miembro_id = old.miembro_id
      and i.hasta is null and i.desde = hoy_junior()
      and not exists (
        select 1 from asistencias_clase ac
        where ac.miembro_id = i.miembro_id and ac.zona_id = i.zona_id);
    update zona_inscripciones set hasta = greatest(desde, hoy_junior())
    where ministerio_id = old.ministerio_id and miembro_id = old.miembro_id and hasta is null;
  end if;
  if tg_op <> 'DELETE' then
    -- Volver a la misma zona el mismo día (baja por error) retoma el período.
    update zona_inscripciones set hasta = null
    where id = (
      select i.id from zona_inscripciones i
      where i.ministerio_id = new.ministerio_id and i.miembro_id = new.miembro_id
        and i.zona_id = new.zona_id and i.hasta = hoy_junior()
      order by i.desde limit 1);
    if not found then
      insert into zona_inscripciones (ministerio_id, miembro_id, zona_id)
      values (new.ministerio_id, new.miembro_id, new.zona_id);
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.registrar_inscripcion_zona() from public, anon, authenticated;

create trigger trg_inscripcion_alta_baja after insert or delete on zona_alumnos
  for each row execute function public.registrar_inscripcion_zona();
create trigger trg_inscripcion_traslado after update of zona_id on zona_alumnos
  for each row when (old.zona_id is distinct from new.zona_id)
  execute function public.registrar_inscripcion_zona();

-- Los actuales: desde su alta, o desde su primera asistencia si es anterior.
-- Los traslados previos a esta migración no quedaron registrados en ningún lado.
insert into zona_inscripciones (ministerio_id, miembro_id, zona_id, desde)
select a.ministerio_id, a.miembro_id, a.zona_id,
  least((a.created_at at time zone 'America/Argentina/Buenos_Aires')::date,
    (select min(r.fecha) from asistencias_clase ac
     join reuniones_ministerio r on r.id = ac.reunion_id
     where ac.miembro_id = a.miembro_id and ac.zona_id = a.zona_id and ac.presente))
from zona_alumnos a;


-- ===== B. Permiso y datos reservados =====

create function public.puede_ver_ficha_alumno(p_ministerio uuid, p_miembro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from zona_alumnos a
    where a.ministerio_id = p_ministerio and a.miembro_id = p_miembro
      and puede_gestionar_zona(a.zona_id)
  );
$$;
revoke execute on function public.puede_ver_ficha_alumno(uuid, uuid) from public, anon;
grant execute on function public.puede_ver_ficha_alumno(uuid, uuid) to authenticated;

create table public.alumno_contactos (
  id             uuid primary key default gen_random_uuid(),
  ministerio_id  uuid not null references ministerios(id) on delete cascade,
  miembro_id     uuid not null references miembros(id) on delete cascade,
  nombre         text not null check (length(btrim(nombre)) between 1 and 120),
  vinculo        text check (length(vinculo) <= 60),
  telefono       text check (length(telefono) <= 40),
  es_responsable boolean not null default false,
  es_emergencia  boolean not null default false,
  puede_retirar  boolean not null default false,
  actualizado_por uuid references profiles(id) on delete set null,
  updated_at     timestamptz not null default now(),
  check (es_responsable or es_emergencia or puede_retirar),
  check (not es_emergencia or length(btrim(coalesce(telefono, ''))) > 0)
);
create index alumno_contactos_alumno on alumno_contactos (miembro_id, ministerio_id);

-- Sin fila = nadie lo preguntó. Fila con textos null = informaron que no hay.
create table public.alumno_cuidados (
  ministerio_id  uuid not null references ministerios(id) on delete cascade,
  miembro_id     uuid not null references miembros(id) on delete cascade,
  alergias       text check (length(alergias) <= 1000),
  cuidados       text check (length(cuidados) <= 1000),
  actualizado_por uuid references profiles(id) on delete set null,
  updated_at     timestamptz not null default now(),
  primary key (ministerio_id, miembro_id)
);

create function public.sella_dato_alumno() returns trigger
language plpgsql set search_path = public as $$
begin
  new.actualizado_por := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;
create trigger trg_sella_contacto before insert or update on alumno_contactos
  for each row execute function public.sella_dato_alumno();
create trigger trg_sella_cuidados before insert or update on alumno_cuidados
  for each row execute function public.sella_dato_alumno();

alter table alumno_contactos enable row level security;
alter table alumno_cuidados  enable row level security;
revoke all on alumno_contactos, alumno_cuidados from public, anon, authenticated;
grant select, insert, update, delete on alumno_contactos to authenticated;
grant select, insert, update on alumno_cuidados to authenticated;

create policy alumno_contactos_ficha on alumno_contactos for all to authenticated
  using (puede_ver_ficha_alumno(ministerio_id, miembro_id))
  with check (puede_ver_ficha_alumno(ministerio_id, miembro_id));
create policy alumno_cuidados_ficha on alumno_cuidados for all to authenticated
  using (puede_ver_ficha_alumno(ministerio_id, miembro_id))
  with check (puede_ver_ficha_alumno(ministerio_id, miembro_id));


-- ===== C. Resumen de la ficha =====

-- Va por RPC porque el titular no lee las listas ni los premios de las zonas
-- anteriores del alumno: recibe los totales y los nombres de zona, no las listas.
-- Asistencia del ciclo: solo clases con lista donde figura, dentro de su
-- período en ESA zona. Una zona sin lista no es una ausencia.
create function public.ficha_alumno_zona(p_ministerio uuid, p_miembro uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_ver_ficha_alumno(p_ministerio, p_miembro) then
    raise exception 'La ficha es para el maestro titular y los líderes' using errcode = '42501';
  end if;
  return (
    with listas as (
      select r.fecha, ac.presente
      from asistencias_clase ac
      join reuniones_ministerio r on r.id = ac.reunion_id
      where r.ministerio_id = p_ministerio and ac.miembro_id = p_miembro
        and exists (
          select 1 from zona_inscripciones i
          where i.ministerio_id = p_ministerio and i.miembro_id = p_miembro
            and i.zona_id = ac.zona_id and r.fecha >= i.desde
            and (i.hasta is null or r.fecha <= i.hasta))
    )
    select jsonb_build_object(
      'desde', (select min(i.desde) from zona_inscripciones i
                where i.ministerio_id = p_ministerio and i.miembro_id = p_miembro),
      'ultima_asistencia', (select max(fecha) from listas where presente),
      'presentes', (select count(*) from listas where presente and ciclo_de(fecha) = ciclo_actual()),
      'ausentes', (select count(*) from listas where not presente and ciclo_de(fecha) = ciclo_actual()),
      'zonas', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', i.id, 'zona', z.nombre, 'desde', i.desde, 'hasta', i.hasta)
                  order by i.desde desc, i.hasta desc nulls first), '[]')
                from zona_inscripciones i join zonas z on z.id = i.zona_id
                where i.ministerio_id = p_ministerio and i.miembro_id = p_miembro),
      'premios', (select coalesce(jsonb_agg(jsonb_build_object(
                    'zona', z.nombre, 'anio', p.anio, 'tipo', p.tipo)
                    order by p.anio desc, p.tipo), '[]')
                  from premios_zona p join zonas z on z.id = p.zona_id
                  where p.ministerio_id = p_ministerio and p.miembro_id = p_miembro)
    )
  );
end;
$$;
revoke execute on function public.ficha_alumno_zona(uuid, uuid) from public, anon;
grant execute on function public.ficha_alumno_zona(uuid, uuid) to authenticated;
