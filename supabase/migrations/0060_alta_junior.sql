-- El alta nueva usa crear_alumno_zona. Solo se reutilizan fichas de este Junior.
create function public.es_ficha_junior(p_min uuid, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not dirige_junior(p_min) then return false; end if;
  return exists (select 1 from zona_alumnos where ministerio_id=p_min and miembro_id=p_id)
      or exists (select 1 from zona_ultima_baja where ministerio_id=p_min and miembro_id=p_id)
      or exists (select 1 from zona_inscripciones where ministerio_id=p_min and miembro_id=p_id)
      or exists (select 1 from junior_sin_zona(p_min) s where s.miembro_id=p_id);
end;
$$;
revoke execute on function public.es_ficha_junior(uuid,uuid) from public,anon;
grant execute on function public.es_ficha_junior(uuid,uuid) to authenticated;

alter policy zonaalu_insert on zona_alumnos with check (
  puede_gestionar_zona(zona_id) and es_ficha_junior(ministerio_id,miembro_id)
);

create or replace function public.candidatos_para_zona(p_zona uuid, p_texto text)
returns table(id uuid,nombre text,apellido text,edad integer,zona_actual text,similitud real)
language sql stable security definer set search_path = public as $$
  with destino as (
    select z.ministerio_id as min_id from zonas z
    where z.id=p_zona and z.activa and dirige_junior(z.ministerio_id)
  ), fichas as (
    select a.miembro_id from destino d join zona_alumnos a on a.ministerio_id=d.min_id
    union select b.miembro_id from destino d join zona_ultima_baja b on b.ministerio_id=d.min_id
    union select i.miembro_id from destino d join zona_inscripciones i on i.ministerio_id=d.min_id
    union select s.miembro_id from destino d cross join lateral junior_sin_zona(d.min_id) s
  )
  select m.id,m.nombre,m.apellido,extract(year from age(hoy_junior(),m.fecha_nacimiento))::int,
         z.nombre,similarity(trim(p_texto),concat_ws(' ',m.nombre,m.apellido))
  from destino d cross join fichas f join miembros m on m.id=f.miembro_id
  left join zona_alumnos a on a.miembro_id=m.id and a.ministerio_id=d.min_id
  left join zonas z on z.id=a.zona_id
  where m.activo and a.zona_id is distinct from p_zona and length(trim(p_texto))>=2
    and strpos(lower(concat_ws(' ',m.nombre,m.apellido)),lower(trim(p_texto)))>0
  order by 6 desc,m.nombre,m.apellido limit 15;
$$;

-- Nunca borrar una ficha del padrón, una cuenta o datos relacionados.
create function public.eliminar_duplicado_junior(p_min uuid,p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ref record; vinculado boolean;
begin
  if not dirige_junior(p_min) then
    raise exception 'Solo los líderes de Junior pueden eliminar duplicados.' using errcode='42501';
  end if;
  perform 1 from miembros m where m.id=p_id and m.activo
    and not visible_en_padron(m.id,m.fecha_nacimiento) for update;
  if not found or not es_ficha_junior(p_min,p_id) then
    raise exception 'La ficha no pertenece exclusivamente a Junior.' using errcode='42501';
  end if;
  if exists(select 1 from profiles where miembro_id=p_id) then
    raise exception 'La ficha tiene una cuenta asociada.';
  end if;
  if exists(select 1 from zona_alumnos where miembro_id=p_id and ministerio_id<>p_min)
    or exists(select 1 from junior_pendientes where miembro_id=p_id and ministerio_id<>p_min)
    or exists(select 1 from zona_inscripciones where miembro_id=p_id and (ministerio_id<>p_min or hasta is not null))
  then raise exception 'La ficha tiene otras inscripciones.'; end if;

  -- Evitar cascadas fuera de la inscripción actual, incluso en tablas futuras.
  for ref in
    select n.nspname,c.relname,a.attname from pg_constraint fk
    join pg_class c on c.oid=fk.conrelid join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attnum=fk.conkey[1]
    where fk.contype='f' and fk.confrelid='public.miembros'::regclass
      and fk.conrelid not in ('public.zona_alumnos'::regclass,'public.zona_inscripciones'::regclass,
                              'public.junior_pendientes'::regclass)
  loop
    execute format('select exists(select 1 from %I.%I where %I=$1)',ref.nspname,ref.relname,ref.attname)
      into vinculado using p_id;
    if vinculado then raise exception 'La ficha tiene historial o datos vinculados. No se eliminó.'; end if;
  end loop;
  delete from miembros where id=p_id;
end;
$$;
revoke execute on function public.eliminar_duplicado_junior(uuid,uuid) from public,anon;
grant execute on function public.eliminar_duplicado_junior(uuid,uuid) to authenticated;
