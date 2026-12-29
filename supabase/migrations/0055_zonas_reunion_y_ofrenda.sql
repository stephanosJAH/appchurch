-- =====================================================================
-- 0055_zonas_reunion_y_ofrenda.sql — El domingo de junior es una reunión del
-- ministerio; la ofrenda de las zonas se suma a la de esa reunión (UPA-7)
--
-- Sobre 0052-0054 (ya aplicadas), por decisión de producto del 2026-12-28.
-- Los maestros por año (0053) no cambian.
--
-- EL DOMINGO ES UNA REUNIÓN DEL MINISTERIO
-- ----------------------------------------
-- Antes de la clase los maestros se juntan, tratan el tema y cómo lo da cada
-- zona, y se toma lista: eso es una reunión del ministerio como cualquier otra
-- (`reuniones_ministerio`, `registrar_reunion_ministerio`, la registra un
-- líder). Esa reunión ES el domingo de clases: su `tema` y sus `notas` son el
-- contenido que dan todas las zonas. Recién con la reunión creada, cada zona
-- toma su lista PARA ESA REUNIÓN.
--   * Se elimina `clases_ministerio` (0052): el contenido sale de la reunión.
--     Las tablas de lista se recrean colgando de `reuniones_ministerio(id)`. En
--     producción solo había 2 temas de prueba y ninguna lista.
--   * Cada zona junta su propia ofrenda (`clase_zonas.ofrenda`, 0054; null = no
--     se cargó) y, a diferencia de 0054, SE SUMA A LA OFRENDA DE LA REUNIÓN:
--     columna `reuniones_ministerio.ofrenda_zonas`, mantenida por trigger, y
--     `ofrenda_total = presencial + virtual + zonas`. Así junior aparece con su
--     total en el desglose de ofrendas, los resúmenes y el detalle de la
--     reunión sin tocar ningún lector.
--   * `registrar_reunion_ministerio` NO cambia (sigue siendo espejo de
--     `registrar_reunion`): lo que el líder carga es presencial + virtual, y el
--     trigger le suma las zonas. Lo que diverge entre los dos libros es la
--     TABLA (columna y check), no el RPC.
--   * Los maestros no leen `reuniones_ministerio` (RLS de 0032: solo líderes).
--     El tema y las notas les llegan por `reuniones_de_zonas`, sin la ofrenda.
-- =====================================================================

-- ===== B. Fuera el modelo de clases de 0052 =====

drop function if exists public.registrar_lista_zona(uuid, date, jsonb, uuid[], numeric);
drop table if exists clase_zona_maestros;
drop table if exists asistencias_clase;
drop table if exists clase_zonas;
drop table if exists clases_ministerio;
drop function if exists public.clases_ministerio_toca();


-- ===== C. La ofrenda de las zonas se suma a la de la reunión =====

alter table reuniones_ministerio
  add column if not exists ofrenda_zonas numeric(12,2) not null default 0
    check (ofrenda_zonas >= 0);

comment on column reuniones_ministerio.ofrenda_zonas is
  'Suma de la ofrenda de las zonas para esta reunión (0055). La mantiene un trigger; ofrenda_total ya la incluye.';
comment on column reuniones_ministerio.ofrenda_total is
  'Ofrenda de la reunión. Con desglose: ofrenda_presencial + ofrenda_virtual + ofrenda_zonas (0036, 0055).';

-- Sin desglose solo pueden quedar reuniones sin zonas (las viejas).
alter table reuniones_ministerio drop constraint if exists reuniones_ministerio_ofrenda_desglose;
alter table reuniones_ministerio add constraint reuniones_ministerio_ofrenda_desglose check (
  (ofrenda_presencial is null and ofrenda_virtual is null and ofrenda_zonas = 0)
  or (ofrenda_presencial >= 0 and ofrenda_virtual >= 0
      and ofrenda_total = ofrenda_presencial + ofrenda_virtual + ofrenda_zonas)
);


-- ===== D. Listas por zona, para una reunión =====

-- «En esta zona se tomó lista para esta reunión», con la ofrenda de la zona.
-- La zona no se borra si tiene historial (FK sin cascade): se da de baja.
create table clase_zonas (
  reunion_id uuid not null references reuniones_ministerio(id) on delete cascade,
  zona_id    uuid not null references zonas(id),
  ofrenda    numeric(12,2) check (ofrenda >= 0),
  tomada_por uuid references profiles(id) on delete set null,
  tomada_en  timestamptz not null default now(),
  primary key (reunion_id, zona_id)
);

create index idx_clase_zonas_zona on clase_zonas (zona_id);

comment on column clase_zonas.ofrenda is
  'Ofrenda de esa zona ese domingo (0054). Null = no se cargó. Se suma a reuniones_ministerio.ofrenda_zonas (0055).';

create table asistencias_clase (
  reunion_id uuid not null,
  zona_id    uuid not null,
  miembro_id uuid not null references miembros(id) on delete cascade,
  presente   boolean not null default true,
  -- Un chico en una sola zona por domingo.
  primary key (reunion_id, miembro_id),
  foreign key (reunion_id, zona_id) references clase_zonas (reunion_id, zona_id) on delete cascade
);

create index idx_asistencias_clase_zona on asistencias_clase (reunion_id, zona_id);
create index idx_asistencias_clase_miembro on asistencias_clase (miembro_id);

-- Quién dio la clase en esa zona: los maestros del año o quien los reemplazó.
create table clase_zona_maestros (
  reunion_id uuid not null,
  zona_id    uuid not null,
  miembro_id uuid not null references miembros(id) on delete cascade,
  primary key (reunion_id, zona_id, miembro_id),
  foreign key (reunion_id, zona_id) references clase_zonas (reunion_id, zona_id) on delete cascade
);

-- Lectura: líderes y maestros del ministerio de la reunión. Va por helper
-- security definer porque los maestros no leen `reuniones_ministerio`.
create or replace function public.puede_ver_reunion_de_zonas(p_reunion uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from reuniones_ministerio r
    where r.id = p_reunion and puede_ver_zonas(r.ministerio_id)
  );
$$;

revoke execute on function public.puede_ver_reunion_de_zonas(uuid) from public, anon;
grant execute on function public.puede_ver_reunion_de_zonas(uuid) to authenticated;

alter table clase_zonas         enable row level security;
alter table asistencias_clase   enable row level security;
alter table clase_zona_maestros enable row level security;

-- Solo lectura directa: se escriben por `registrar_lista_zona`.
create policy clasezona_select on clase_zonas for select
  using (puede_ver_reunion_de_zonas(reunion_id));
create policy asiscla_select on asistencias_clase for select
  using (puede_ver_reunion_de_zonas(reunion_id));
create policy clasezonamae_select on clase_zona_maestros for select
  using (puede_ver_reunion_de_zonas(reunion_id));


-- ===== E. Triggers de la ofrenda =====

-- En la reunión: `ofrenda_zonas` siempre es la suma real, y el total la incluye.
--   * Con desglose (lo normal desde 0036): total = presencial + virtual + zonas.
--   * Sin desglose y con zonas (una reunión vieja que recibe listas, o una app
--     vieja que manda solo el total): lo que cargó el líder pasa a
--     presencial. La app vieja manda el total que leyó, que ya traía las
--     zonas: por eso se resta lo que había de zonas antes.
create or replace function public.reunion_ministerio_suma_zonas()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.ofrenda_zonas := coalesce(
    (select sum(cz.ofrenda) from clase_zonas cz where cz.reunion_id = new.id), 0);

  if new.ofrenda_presencial is null and new.ofrenda_virtual is null then
    if new.ofrenda_zonas = 0 then
      return new;
    end if;
    new.ofrenda_presencial := greatest(
      coalesce(new.ofrenda_total, 0)
        - case when tg_op = 'UPDATE' then coalesce(old.ofrenda_zonas, 0) else 0 end,
      0);
    new.ofrenda_virtual := 0;
  end if;

  new.ofrenda_total := coalesce(new.ofrenda_presencial, 0) + coalesce(new.ofrenda_virtual, 0)
                       + new.ofrenda_zonas;
  return new;
end;
$$;

drop trigger if exists trg_reunion_ministerio_suma_zonas on reuniones_ministerio;
create trigger trg_reunion_ministerio_suma_zonas
  before insert or update on reuniones_ministerio
  for each row execute function public.reunion_ministerio_suma_zonas();

-- En las zonas: cualquier cambio de ofrenda recalcula la reunión (el update
-- vacío dispara el trigger de arriba).
create or replace function public.clase_zonas_actualiza_reunion()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_reunion uuid := case when tg_op = 'DELETE' then old.reunion_id else new.reunion_id end;
begin
  if tg_op = 'UPDATE' and new.ofrenda is not distinct from old.ofrenda then
    return null;
  end if;
  update reuniones_ministerio set ofrenda_zonas = ofrenda_zonas where id = v_reunion;
  return null;
end;
$$;

create trigger trg_clase_zonas_actualiza_reunion
  after insert or update or delete on clase_zonas
  for each row execute function public.clase_zonas_actualiza_reunion();


-- ===== F. Premios y nombres =====

create or replace function public.premios_zona_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
       select 1 from zona_alumnos a
       where a.zona_id = new.zona_id and a.miembro_id = new.miembro_id
     ) and not exists (
       select 1 from asistencias_clase ac
       join reuniones_ministerio r on r.id = ac.reunion_id
       where ac.zona_id = new.zona_id and ac.miembro_id = new.miembro_id
         and ciclo_de(r.fecha) = new.anio
     ) then
    raise exception 'El premio es para un alumno de la zona';
  end if;
  new.elegido_por := auth.uid();
  return new;
end;
$$;

-- Mismo corte que 0053, con las listas colgadas de la reunión.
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
        join reuniones_ministerio r on r.id = ac.reunion_id
        where r.ministerio_id = p_ministerio
      union
      select czm.miembro_id from clase_zona_maestros czm
        join reuniones_ministerio r on r.id = czm.reunion_id
        where r.ministerio_id = p_ministerio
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


-- ===== G. RPCs de los domingos =====

-- Las reuniones del ministerio vistas desde las zonas: fecha, tema y notas (el
-- contenido que dan las zonas) para líderes y maestros. La ofrenda, solo para
-- quien la ve también en el libro (líder o admin).
create or replace function public.reuniones_de_zonas(p_ministerio uuid)
returns table (
  id            uuid,
  fecha         date,
  tema          text,
  notas         text,
  ofrenda_total numeric,
  ofrenda_zonas numeric
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_lider boolean := es_admin() or es_lider_de_ministerio(p_ministerio);
begin
  if not puede_ver_zonas(p_ministerio) then
    raise exception 'No autorizado: no sos líder ni maestro de este ministerio';
  end if;

  return query
    select r.id, r.fecha, r.tema, r.notas,
           case when v_lider then r.ofrenda_total end,
           case when v_lider then r.ofrenda_zonas end
    from reuniones_ministerio r
    where r.ministerio_id = p_ministerio
    order by r.fecha desc
    limit 100;
end;
$$;

-- Tomar (o corregir) la lista de una zona para una reunión.
--   * La reunión tiene que existir y ser del ministerio de la zona: primero se
--     registra la reunión del domingo, después las zonas toman lista.
--   * Autoriza: admin, líder, o CUALQUIER maestro del ciclo (reemplazos).
--   * `p_asistencias` = [{miembro_id, presente}] es el estado final de la zona.
--     Se aceptan alumnos actuales de la zona o quienes ya figuraban en esa
--     lista. Un chico que esa reunión figura en OTRA zona se ignora.
--   * `p_maestros`: quién dio la clase (integrantes activos, o quien ya figuraba).
--   * `p_ofrenda`: la de la zona; null = no se cargó. El trigger la suma a la
--     reunión.
-- Mismas mecánicas de "payload final" que la edición de reuniones (0023). No es
-- espejo de `registrar_reunion*`.
create or replace function public.registrar_lista_zona(
  p_zona        uuid,
  p_reunion     uuid,
  p_asistencias jsonb,
  p_maestros    uuid[],
  p_ofrenda     numeric default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ministerio uuid;
begin
  select z.ministerio_id into v_ministerio
  from zonas z where z.id = p_zona and z.activa;
  if v_ministerio is null then
    raise exception 'La zona no existe o está dada de baja';
  end if;
  if not (es_admin()
          or (ministerio_con_zonas(v_ministerio)
              and (es_lider_de_ministerio(v_ministerio) or es_maestro_en_ministerio(v_ministerio)))) then
    raise exception 'No autorizado: no sos líder ni maestro de este ministerio';
  end if;
  if not exists (
    select 1 from reuniones_ministerio r where r.id = p_reunion and r.ministerio_id = v_ministerio
  ) then
    raise exception 'La reunión no existe o no es de este ministerio';
  end if;
  if p_ofrenda is not null and p_ofrenda < 0 then
    raise exception 'La ofrenda no puede ser negativa';
  end if;
  if jsonb_typeof(coalesce(p_asistencias, '[]'::jsonb)) <> 'array' then
    raise exception 'Asistencia inválida';
  end if;

  insert into clase_zonas (reunion_id, zona_id, tomada_por, ofrenda)
  values (p_reunion, p_zona, auth.uid(), p_ofrenda)
  on conflict (reunion_id, zona_id) do update
    set tomada_por = excluded.tomada_por, tomada_en = now(), ofrenda = excluded.ofrenda;

  -- Primero el upsert (la validación ve la lista anterior: así se acepta a
  -- quien ya figuraba), después se borra a quien no vino en el payload.
  insert into asistencias_clase (reunion_id, zona_id, miembro_id, presente)
  select distinct on (x.miembro_id) p_reunion, p_zona, x.miembro_id, coalesce(x.presente, false)
  from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb))
         as x(miembro_id uuid, presente boolean)
  where x.miembro_id is not null
    and (exists (select 1 from zona_alumnos a
                 where a.zona_id = p_zona and a.miembro_id = x.miembro_id)
         or exists (select 1 from asistencias_clase ac
                    where ac.reunion_id = p_reunion and ac.zona_id = p_zona
                      and ac.miembro_id = x.miembro_id))
  on conflict (reunion_id, miembro_id) do update
    set presente = excluded.presente
    where asistencias_clase.zona_id = excluded.zona_id;

  delete from asistencias_clase ac
  where ac.reunion_id = p_reunion and ac.zona_id = p_zona
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb))
                      as x(miembro_id uuid, presente boolean)
      where x.miembro_id = ac.miembro_id
    );

  delete from clase_zona_maestros czm
  where czm.reunion_id = p_reunion and czm.zona_id = p_zona
    and not (czm.miembro_id = any (coalesce(p_maestros, '{}')));

  insert into clase_zona_maestros (reunion_id, zona_id, miembro_id)
  select p_reunion, p_zona, mid
  from unnest(coalesce(p_maestros, '{}')) as mid
  where exists (select 1 from ministerio_miembros mm
                where mm.ministerio_id = v_ministerio and mm.miembro_id = mid and mm.activo)
  on conflict do nothing;

  return p_reunion;
end;
$$;

revoke execute on function public.reuniones_de_zonas(uuid) from public, anon;
revoke execute on function public.registrar_lista_zona(uuid, uuid, jsonb, uuid[], numeric) from public, anon;
grant execute on function public.reuniones_de_zonas(uuid) to authenticated;
grant execute on function public.registrar_lista_zona(uuid, uuid, jsonb, uuid[], numeric) to authenticated;
