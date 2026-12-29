-- =====================================================================
-- 0061_nomina_por_fecha.sql — La lista usa la nómina de su fecha (UPA-31)
--
-- `zona_inscripciones` (0057) ya guarda ingreso, traslado, salida y reingreso.
-- Hasta acá la lista se armaba con los alumnos ACTUALES: corregir marzo le
-- cargaba una ausencia a quien entró en junio y perdía a quien se fue.
--   * `nomina_zona`: inscriptos en la zona el día de la reunión, más quien ya
--     figura en esa lista. El día de un traslado cuenta la zona nueva: la
--     anterior lo conserva solo si ya le había tomado lista.
--   * `registrar_lista_zona` valida contra esa nómina y rechaza TODO el guardado
--     si alguien no corresponde o ya figura en otra zona. Antes los descartaba
--     sin avisar.
-- Límite: los traslados anteriores a 0057 no quedaron registrados.
-- =====================================================================

-- Mismo permiso para ver la nómina y para guardar la lista (regla de 0056).
create function public.puede_tomar_lista(p_zona uuid, p_reunion uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from zonas z
    join reuniones_ministerio r on r.id = p_reunion and r.ministerio_id = z.ministerio_id
    where z.id = p_zona and z.activa
      and (dirige_junior(z.ministerio_id) or (r.fecha = hoy_junior()
        and (es_maestro_de_zona(p_zona) or cubre_zona(p_zona, p_reunion))))
  );
$$;

-- Interna, sin permisos: solo la llaman las dos RPC de abajo, que autorizan.
create function public.ids_nomina_zona(p_zona uuid, p_reunion uuid)
returns table (miembro_id uuid) language sql stable security definer set search_path = public as $$
  select i.miembro_id
  from zona_inscripciones i
  join reuniones_ministerio r on r.id = p_reunion and r.ministerio_id = i.ministerio_id
  where i.zona_id = p_zona and i.desde <= r.fecha and (i.hasta is null or i.hasta > r.fecha)
  union
  select ac.miembro_id from asistencias_clase ac
  where ac.reunion_id = p_reunion and ac.zona_id = p_zona;
$$;

-- `otra_zona`: dónde figura ya en esta reunión (una sola zona por domingo).
create function public.nomina_zona(p_zona uuid, p_reunion uuid)
returns table (miembro_id uuid, nombre text, apellido text, otra_zona text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_tomar_lista(p_zona, p_reunion) then
    raise exception 'No podés tomar esta lista.' using errcode = '42501';
  end if;
  return query
    select m.id, m.nombre, m.apellido, z.nombre
    from ids_nomina_zona(p_zona, p_reunion) n
    join miembros m on m.id = n.miembro_id
    left join asistencias_clase ac
      on ac.reunion_id = p_reunion and ac.miembro_id = m.id and ac.zona_id <> p_zona
    left join zonas z on z.id = ac.zona_id
    order by m.nombre, m.apellido;
end;
$$;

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
  v_nombres    text;
begin
  select z.ministerio_id into v_ministerio
  from zonas z where z.id = p_zona and z.activa;
  if v_ministerio is null then
    raise exception 'La zona no existe o está dada de baja';
  end if;
  if not puede_tomar_lista(p_zona, p_reunion) then
    raise exception 'Solo un líder puede corregir listas anteriores. Para hoy necesitás ser titular o tener un reemplazo vigente.' using errcode = '42501';
  end if;
  if p_ofrenda is not null and p_ofrenda < 0 then
    raise exception 'La ofrenda no puede ser negativa';
  end if;
  if jsonb_typeof(coalesce(p_asistencias, '[]'::jsonb)) <> 'array' then
    raise exception 'Asistencia inválida';
  end if;

  -- Quien no estaba en la zona ese día no se descarta en silencio.
  if exists (
    select 1 from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb)) as x(miembro_id uuid)
    where x.miembro_id is null
       or x.miembro_id not in (select n.miembro_id from ids_nomina_zona(p_zona, p_reunion) n)
  ) then
    raise exception 'La lista incluye alumnos que no estaban en esta zona ese día. Volvé a abrirla e intentá de nuevo.';
  end if;

  insert into clase_zonas (reunion_id, zona_id, tomada_por, ofrenda)
  values (p_reunion, p_zona, auth.uid(), p_ofrenda)
  on conflict (reunion_id, zona_id) do update
    set tomada_por = excluded.tomada_por, tomada_en = now(), ofrenda = excluded.ofrenda;

  insert into asistencias_clase (reunion_id, zona_id, miembro_id, presente)
  select distinct on (x.miembro_id) p_reunion, p_zona, x.miembro_id, coalesce(x.presente, false)
  from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb))
         as x(miembro_id uuid, presente boolean)
  on conflict (reunion_id, miembro_id) do update
    set presente = excluded.presente
    where asistencias_clase.zona_id = excluded.zona_id;

  -- Después del insert, para ver también a quien otra zona guardó a la vez.
  select string_agg(concat_ws(' ', m.nombre, m.apellido) || ' (' || z.nombre || ')', ', ' order by m.nombre)
    into v_nombres
  from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb)) as x(miembro_id uuid)
  join asistencias_clase ac on ac.reunion_id = p_reunion and ac.miembro_id = x.miembro_id
    and ac.zona_id <> p_zona
  join miembros m on m.id = ac.miembro_id
  join zonas z on z.id = ac.zona_id;
  if v_nombres is not null then
    raise exception 'No se guardó la lista. Ya figuran en otra zona en esta reunión: %.', v_nombres;
  end if;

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

revoke execute on function public.puede_tomar_lista(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.ids_nomina_zona(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.nomina_zona(uuid, uuid) from public, anon;
grant execute on function public.nomina_zona(uuid, uuid) to authenticated;
