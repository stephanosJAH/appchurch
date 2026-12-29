-- =====================================================================
-- 0053_maestros_por_ciclo.sql — Los maestros de una zona son por año (UPA-7)
--
-- Decisión de producto (2026-12-28): los maestros cambian cada año. En febrero
-- se eligen los de ese año. 0052 los tenía fijos sin fecha.
--
-- CICLO
-- -----
-- El año de junior va de FEBRERO a ENERO: enero todavía es del ciclo anterior,
-- así los maestros del año que termina siguen a cargo hasta que en febrero se
-- elige a los nuevos. `ciclo_de(fecha)` es la única definición; la usan los
-- permisos, los premios y la app (lib/queries/zonas.ts, `cicloDe`).
--
-- QUÉ CAMBIA
-- ----------
--   * `zona_maestros.anio`: una fila por zona, ciclo y maestro. Los de 0052 pasan
--     al ciclo en curso. La historia de años anteriores se conserva.
--   * Es maestro (y tiene los permisos de 0052) quien lo es en el ciclo EN
--     CURSO. Un líder puede cargar los del ciclo siguiente por adelantado (en
--     enero) sin darles permisos todavía.
--   * Quien sale del roster deja de ser maestro del ciclo en curso y de los
--     siguientes; los años pasados quedan como historia.
--   * Los premios se cuentan por ciclo: una clase de enero suma al año anterior.
--   * Quién dio cada clase sigue en `clase_zona_maestros` (0052): eso no cambia.
-- =====================================================================

-- ===== A. Ciclo =====

create or replace function public.ciclo_de(p_fecha date)
returns smallint language sql immutable as $$
  select extract(year from (p_fecha - interval '1 month'))::smallint;
$$;

-- `current_date` es UTC en Supabase: el cambio de ciclo puede correrse unas
-- horas el 1 de febrero. Irrelevante para algo que se decide en el mes.
create or replace function public.ciclo_actual()
returns smallint language sql stable as $$
  select ciclo_de(current_date);
$$;

grant execute on function public.ciclo_de(date) to authenticated;
grant execute on function public.ciclo_actual() to authenticated;

-- ===== B. Maestros por ciclo =====

alter table zona_maestros add column if not exists anio smallint;
update zona_maestros set anio = ciclo_actual() where anio is null;
alter table zona_maestros alter column anio set not null;
alter table zona_maestros
  add constraint zona_maestros_anio_check check (anio between 2020 and 2100);
alter table zona_maestros drop constraint zona_maestros_pkey;
alter table zona_maestros add primary key (zona_id, anio, miembro_id);
create index if not exists idx_zona_maestros_ciclo on zona_maestros (ministerio_id, anio);

-- ===== C. Permisos: solo el ciclo en curso =====

create or replace function public.es_maestro_en_ministerio(p_ministerio uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select ministerio_con_zonas(p_ministerio) and exists (
    select 1
    from zona_maestros zm
    join zonas z on z.id = zm.zona_id and z.activa
    join profiles p on p.miembro_id = zm.miembro_id
    where zm.ministerio_id = p_ministerio and zm.anio = ciclo_actual() and p.id = auth.uid()
  ) and es_miembro_activo();
$$;

create or replace function public.es_maestro_de_zona(p_zona uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1
    from zona_maestros zm
    join zonas z on z.id = zm.zona_id and z.activa
    join profiles p on p.miembro_id = zm.miembro_id
    where zm.zona_id = p_zona and zm.anio = ciclo_actual() and p.id = auth.uid()
      and ministerio_con_zonas(z.ministerio_id)
  ) and es_miembro_activo();
$$;

create or replace function public.mis_zonas()
returns table (
  zona_id         uuid,
  zona            text,
  ministerio_id   uuid,
  ministerio      text
)
language sql security definer set search_path = public stable as $$
  select z.id, z.nombre, m.id, m.nombre
  from zona_maestros zm
  join zonas z on z.id = zm.zona_id and z.activa
  join ministerios m on m.id = z.ministerio_id and m.activo and m.tiene_zonas
  join profiles p on p.miembro_id = zm.miembro_id
  where p.id = auth.uid() and zm.anio = ciclo_actual() and es_miembro_activo()
  order by m.nombre, z.nombre;
$$;

-- Salir del roster corta el ciclo en curso y los próximos, no la historia.
create or replace function public.quitar_de_zonas_al_salir()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.activo and not new.activo then
    delete from zona_maestros
    where ministerio_id = new.ministerio_id and miembro_id = new.miembro_id
      and anio >= ciclo_actual();
  end if;
  return new;
end;
$$;

-- ===== D. Premios por ciclo =====

create or replace function public.premios_zona_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
       select 1 from zona_alumnos a
       where a.zona_id = new.zona_id and a.miembro_id = new.miembro_id
     ) and not exists (
       select 1 from asistencias_clase ac
       join clases_ministerio c on c.id = ac.clase_id
       where ac.zona_id = new.zona_id and ac.miembro_id = new.miembro_id
         and ciclo_de(c.fecha) = new.anio
     ) then
    raise exception 'El premio es para un alumno de la zona';
  end if;
  new.elegido_por := auth.uid();
  return new;
end;
$$;

-- ===== E. Nombres: también los maestros de otros años =====
-- Mismo cuerpo que 0052, más `zona_maestros` de cualquier ciclo: quien fue
-- maestro y ya no es integrante sigue teniendo nombre en la historia.
create or replace function public.personas_de_zonas(p_ministerio uuid)
returns table (
  miembro_id       uuid,
  nombre           text,
  apellido         text,
  fecha_nacimiento date,
  zona_id          uuid,
  es_integrante    boolean
)
language plpgsql security definer set search_path = public stable as $$
begin
  if not puede_ver_zonas(p_ministerio) then
    raise exception 'No autorizado: no sos líder ni maestro de este ministerio';
  end if;

  return query
    with ids as (
      select a.miembro_id from zona_alumnos a where a.ministerio_id = p_ministerio
      union
      select mm.miembro_id from ministerio_miembros mm
        where mm.ministerio_id = p_ministerio and mm.activo
      union
      select zm.miembro_id from zona_maestros zm where zm.ministerio_id = p_ministerio
      union
      select ac.miembro_id from asistencias_clase ac
        join clases_ministerio c on c.id = ac.clase_id
        where c.ministerio_id = p_ministerio
      union
      select czm.miembro_id from clase_zona_maestros czm
        join clases_ministerio c on c.id = czm.clase_id
        where c.ministerio_id = p_ministerio
      union
      select pz.miembro_id from premios_zona pz where pz.ministerio_id = p_ministerio
    )
    select m.id, m.nombre, m.apellido,
           case when a.zona_id is not null then m.fecha_nacimiento end,
           a.zona_id,
           exists (
             select 1 from ministerio_miembros mm
             where mm.ministerio_id = p_ministerio and mm.miembro_id = m.id and mm.activo
           )
    from ids
    join miembros m on m.id = ids.miembro_id
    left join zona_alumnos a on a.ministerio_id = p_ministerio and a.miembro_id = m.id
    order by m.nombre, m.apellido;
end;
$$;
