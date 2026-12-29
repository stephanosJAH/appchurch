-- UPA-30. Autorizar una cobertura es independiente de registrar quién dio clase.
-- La jornada coincide con el día de la reunión hasta incorporar el cierre (UPA-35).
create function public.hoy_junior() returns date language sql stable as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;
create or replace function public.ciclo_actual() returns smallint language sql stable as $$
  select public.ciclo_de(public.hoy_junior());
$$;

create table public.zona_reemplazos (
  reunion_id uuid not null references reuniones_ministerio(id) on delete cascade,
  zona_id uuid not null,
  ministerio_id uuid not null,
  miembro_id uuid not null,
  fecha date not null default public.hoy_junior(),
  primary key (reunion_id, zona_id, miembro_id),
  foreign key (zona_id, ministerio_id) references zonas(id, ministerio_id) on delete cascade,
  foreign key (ministerio_id, miembro_id) references ministerio_miembros(ministerio_id, miembro_id) on delete cascade
);
create index zona_reemplazos_miembro on zona_reemplazos(miembro_id, fecha);
alter table zona_reemplazos enable row level security;
revoke all on zona_reemplazos from public, anon, authenticated;
grant select, insert, delete on zona_reemplazos to authenticated;

create function public.dirige_junior(p_min uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select ministerio_con_zonas(p_min) and (es_admin() or es_lider_de_ministerio(p_min));
$$;

create policy reemplazos_leer on zona_reemplazos for select to authenticated
  using (dirige_junior(ministerio_id));
create policy reemplazos_revocar on zona_reemplazos for delete to authenticated
  using (dirige_junior(ministerio_id));

-- Verificar el vínculo sin dar al líder acceso directo a profiles.
create function public.reemplazo_valido(p_min uuid,p_zona uuid,p_reunion uuid,p_miembro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select dirige_junior(p_min) and exists (
    select 1 from reuniones_ministerio r
    join zonas z on z.ministerio_id = r.ministerio_id and z.activa
    join ministerio_miembros mm on mm.ministerio_id = r.ministerio_id and mm.activo
    join profiles p on p.miembro_id = mm.miembro_id
    where r.id = p_reunion and r.fecha = hoy_junior() and r.ministerio_id = p_min
      and z.id = p_zona and mm.miembro_id = p_miembro
      and not exists (select 1 from zona_maestros t where t.zona_id = z.id
        and t.miembro_id = mm.miembro_id and t.anio = ciclo_actual())
  );
$$;
create policy reemplazos_autorizar on zona_reemplazos for insert to authenticated
  with check (fecha = hoy_junior() and reemplazo_valido(ministerio_id,zona_id,reunion_id,miembro_id));

create function public.cubre_zona(p_zona uuid, p_reunion uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select es_miembro_activo() and exists (
    select 1 from zona_reemplazos k
    join profiles p on p.miembro_id = k.miembro_id and p.id = auth.uid()
    join ministerio_miembros mm on mm.ministerio_id = k.ministerio_id and mm.miembro_id = k.miembro_id and mm.activo
    join zonas z on z.id = k.zona_id and z.activa
    join reuniones_ministerio r on r.id = k.reunion_id and r.ministerio_id = k.ministerio_id and r.fecha = k.fecha
    where k.zona_id = p_zona and k.fecha = hoy_junior() and ministerio_con_zonas(k.ministerio_id)
      and (p_reunion is null or k.reunion_id = p_reunion)
  );
$$;

create function public.accesos_zonas()
returns table(zona_id uuid, zona text, ministerio_id uuid, ministerio text, reunion_id uuid)
language sql stable security definer set search_path = public as $$
  select mz.*, null::uuid from mis_zonas() mz
  union all
  select z.id, z.nombre, m.id, m.nombre, k.reunion_id
  from zona_reemplazos k join zonas z on z.id = k.zona_id
  join ministerios m on m.id = k.ministerio_id
  join profiles p on p.miembro_id = k.miembro_id and p.id = auth.uid()
  where k.fecha = hoy_junior() and cubre_zona(z.id, k.reunion_id)
    and not es_maestro_de_zona(z.id)
  order by 4, 2, 1;
$$;

create or replace function public.puede_ver_zonas(p_ministerio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select dirige_junior(p_ministerio) or exists (
    select 1 from accesos_zonas() a where a.ministerio_id = p_ministerio);
$$;

create function public.lee_lista_zona(p_zona uuid, p_reunion uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select puede_gestionar_zona(p_zona) or cubre_zona(p_zona,p_reunion);
$$;

alter policy zonas_select on zonas using (puede_gestionar_zona(id) or cubre_zona(id));
alter policy zonamae_select on zona_maestros using (puede_gestionar_zona(zona_id)
  or (anio = ciclo_actual() and cubre_zona(zona_id)));
alter policy zonaalu_select on zona_alumnos using (puede_gestionar_zona(zona_id) or cubre_zona(zona_id));
alter policy zonaalu_update on zona_alumnos using (dirige_junior(ministerio_id))
  with check (dirige_junior(ministerio_id));
-- Evitar que una baja seguida de un alta en otra zona eluda el traslado.
-- Recordar solo la última baja hasta la reinscripción. Sin lectura por API.
create table public.zona_ultima_baja (
  ministerio_id uuid references ministerios(id) on delete cascade,
  miembro_id uuid references miembros(id) on delete cascade,
  zona_id uuid not null,
  primary key (ministerio_id, miembro_id)
);
alter table zona_ultima_baja enable row level security;
revoke all on zona_ultima_baja from public, anon, authenticated;

create function public.validar_reingreso_zona() returns trigger
language plpgsql security definer set search_path = public as $$
declare anterior uuid;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from miembros where id = old.miembro_id)
       and exists (select 1 from ministerios where id = old.ministerio_id) then
      insert into zona_ultima_baja values (old.ministerio_id,old.miembro_id,old.zona_id)
        on conflict (ministerio_id,miembro_id) do update set zona_id = excluded.zona_id;
    end if;
    return old;
  end if;
  delete from zona_ultima_baja where ministerio_id = new.ministerio_id and miembro_id = new.miembro_id
    returning zona_id into anterior;
  if anterior <> new.zona_id and auth.uid() is not null and not dirige_junior(new.ministerio_id) then
    raise exception 'Pedile a un líder que lo pase de zona.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger validar_reingreso_zona after insert or delete on zona_alumnos
  for each row execute function public.validar_reingreso_zona();

alter policy premios_write on premios_zona
  using (dirige_junior(ministerio_id) or (es_maestro_de_zona(zona_id) and anio = ciclo_actual()))
  with check (dirige_junior(ministerio_id) or (es_maestro_de_zona(zona_id) and anio = ciclo_actual()));
alter policy premios_select on premios_zona using (puede_gestionar_zona(zona_id));
alter policy clasezona_select on clase_zonas using (lee_lista_zona(zona_id,reunion_id));
alter policy asiscla_select on asistencias_clase using (lee_lista_zona(zona_id,reunion_id));
alter policy clasezonamae_select on clase_zona_maestros using (lee_lista_zona(zona_id,reunion_id));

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
  if not exists (
    select 1 from reuniones_ministerio r
    where r.id = p_reunion and r.ministerio_id = v_ministerio
      and (dirige_junior(v_ministerio) or (r.fecha = hoy_junior()
        and (es_maestro_de_zona(p_zona) or cubre_zona(p_zona,p_reunion))))
  ) then
    raise exception 'Solo un líder puede corregir listas anteriores. Para hoy necesitás ser titular o tener un reemplazo vigente.' using errcode = '42501';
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
      select a.miembro_id from zona_alumnos a where a.ministerio_id = p_ministerio and (puede_gestionar_zona(a.zona_id) or cubre_zona(a.zona_id))
      union
      select mm.miembro_id from ministerio_miembros mm
        where mm.ministerio_id = p_ministerio and mm.activo
      union
      select zm.miembro_id from zona_maestros zm where zm.ministerio_id = p_ministerio and puede_gestionar_zona(zm.zona_id)
      union
      select ac.miembro_id from asistencias_clase ac
        join reuniones_ministerio r on r.id = ac.reunion_id
        where r.ministerio_id = p_ministerio and lee_lista_zona(ac.zona_id,ac.reunion_id)
      union
      select czm.miembro_id from clase_zona_maestros czm
        join reuniones_ministerio r on r.id = czm.reunion_id
        where r.ministerio_id = p_ministerio and lee_lista_zona(czm.zona_id,czm.reunion_id)
      union
      select pz.miembro_id from premios_zona pz where pz.ministerio_id = p_ministerio and puede_gestionar_zona(pz.zona_id)
    )
    select m.id, m.nombre, m.apellido,
           case when a.zona_id is not null and puede_gestionar_zona(a.zona_id) then m.fecha_nacimiento end,
           a.zona_id,
           exists (
             select 1 from ministerio_miembros mm
             where mm.ministerio_id = p_ministerio and mm.miembro_id = m.id and mm.activo
           )
    from ids
    join miembros m on m.id = ids.miembro_id
    left join zona_alumnos a on a.ministerio_id = p_ministerio and a.miembro_id = m.id
      and (puede_gestionar_zona(a.zona_id) or cubre_zona(a.zona_id))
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
      and (v_lider or es_maestro_en_ministerio(p_ministerio) or exists (
        select 1 from accesos_zonas() a where a.reunion_id = r.id))
    order by r.fecha desc
    limit 100;
end;
$$;

revoke execute on function public.dirige_junior(uuid) from public, anon;
grant execute on function public.dirige_junior(uuid) to authenticated;
revoke execute on function public.reemplazo_valido(uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.reemplazo_valido(uuid,uuid,uuid,uuid) to authenticated;
revoke execute on function public.cubre_zona(uuid,uuid) from public, anon;
grant execute on function public.cubre_zona(uuid,uuid) to authenticated;
revoke execute on function public.accesos_zonas() from public, anon;
grant execute on function public.accesos_zonas() to authenticated;
revoke execute on function public.lee_lista_zona(uuid,uuid) from public, anon;
grant execute on function public.lee_lista_zona(uuid,uuid) to authenticated;
