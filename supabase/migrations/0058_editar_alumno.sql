-- Junior edita la ficha existente del padrón, sin abrir SELECT/UPDATE en miembros.
-- 0021 reserva las fichas con cuenta a su titular y a administración.
create function public.datos_alumno_edicion(p_ministerio uuid, p_zona uuid, p_miembro uuid)
returns table(nombre text, apellido text, sexo public.sexo, fecha_nacimiento date)
language sql stable security definer set search_path = public as $$
  select m.nombre, m.apellido, m.sexo, m.fecha_nacimiento
  from zona_alumnos a
  join miembros m on m.id = a.miembro_id and m.activo
  where a.ministerio_id = p_ministerio and a.zona_id = p_zona and a.miembro_id = p_miembro
    and dirige_junior(a.ministerio_id)
    and (es_admin() or (
      not miembro_tiene_cuenta(m.id)
      and (m.fecha_nacimiento is null or m.fecha_nacimiento > (hoy_junior() - interval '18 years')::date)
    ));
$$;

create function public.editar_alumno_zona(
  p_ministerio uuid, p_zona uuid, p_miembro uuid,
  p_nombre text, p_apellido text, p_sexo public.sexo, p_nacimiento date
) returns void language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(p_nombre), '') is null or p_sexo is null then
    raise exception 'Completá el nombre y el sexo.';
  end if;
  if p_nacimiento > hoy_junior() or p_nacimiento <= (hoy_junior() - interval '18 years')::date then
    raise exception 'La fecha de nacimiento debe corresponder a un menor.';
  end if;

  -- Revalidar la inscripción al guardar, incluso si el formulario quedó abierto.
  update miembros m
  set nombre = btrim(p_nombre), apellido = nullif(btrim(p_apellido), ''),
      sexo = p_sexo, fecha_nacimiento = p_nacimiento
  where m.id = p_miembro
    and exists (select 1 from datos_alumno_edicion(p_ministerio, p_zona, p_miembro));
  if not found then
    raise exception 'No podés editar esta ficha. Revisá la zona y los permisos con administración.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.datos_alumno_edicion(uuid,uuid,uuid) from public, anon;
revoke execute on function public.editar_alumno_zona(uuid,uuid,uuid,text,text,public.sexo,date) from public, anon;
grant execute on function public.datos_alumno_edicion(uuid,uuid,uuid) to authenticated;
grant execute on function public.editar_alumno_zona(uuid,uuid,uuid,text,text,public.sexo,date) to authenticated;
