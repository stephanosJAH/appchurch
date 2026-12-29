-- =====================================================================
-- 0054_ofrenda_por_zona.sql — Cada zona levanta su propia ofrenda (UPA-7)
--
-- Decisión de producto (2026-12-28): en junior cada zona junta su ofrenda el
-- domingo, aparte de las demás. Va en `clase_zonas` (zona + domingo), al lado
-- de la lista: la carga quien la toma, en el mismo guardado.
--
--   * Un solo monto, sin el desglose presencial/virtual de 0036: es la plata
--     que juntan los chicos en la clase.
--   * Null = "no se cargó" (no es lo mismo que cero), igual que el criterio de
--     0036 para no inventar contabilidad.
--   * Es un libro aparte: no entra en `reuniones_ministerio` ni en el desglose
--     de ofrendas de discipulados y ministerios.
--   * `registrar_lista_zona` suma `p_ofrenda` (default null). Se recrea con la
--     firma nueva: la app que la llama sale junto con esta migración.
-- =====================================================================

alter table clase_zonas
  add column if not exists ofrenda numeric(12,2) check (ofrenda >= 0);

comment on column clase_zonas.ofrenda is
  'Ofrenda de esa zona ese domingo (0054). Null = no se cargó.';

drop function if exists public.registrar_lista_zona(uuid, date, jsonb, uuid[]);

create or replace function public.registrar_lista_zona(
  p_zona        uuid,
  p_fecha       date,
  p_asistencias jsonb,
  p_maestros    uuid[],
  p_ofrenda     numeric default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ministerio uuid;
  v_clase      uuid;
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
  if p_fecha is null or p_fecha > current_date + 1 then
    -- Misma tolerancia de un día que 0042.
    raise exception 'La fecha de la clase no puede ser futura';
  end if;
  if p_ofrenda is not null and p_ofrenda < 0 then
    raise exception 'La ofrenda no puede ser negativa';
  end if;
  if jsonb_typeof(coalesce(p_asistencias, '[]'::jsonb)) <> 'array' then
    raise exception 'Asistencia inválida';
  end if;

  insert into clases_ministerio (ministerio_id, fecha, registrado_por)
  values (v_ministerio, p_fecha, auth.uid())
  on conflict (ministerio_id, fecha) do nothing;
  select c.id into v_clase from clases_ministerio c
  where c.ministerio_id = v_ministerio and c.fecha = p_fecha;

  -- La ofrenda es parte del estado final de la zona: null = no se cargó.
  insert into clase_zonas (clase_id, zona_id, tomada_por, ofrenda)
  values (v_clase, p_zona, auth.uid(), p_ofrenda)
  on conflict (clase_id, zona_id) do update
    set tomada_por = excluded.tomada_por, tomada_en = now(), ofrenda = excluded.ofrenda;

  -- Primero el upsert (la validación ve la lista anterior: así se acepta a
  -- quien ya figuraba), después se borra a quien no vino en el payload.
  insert into asistencias_clase (clase_id, zona_id, miembro_id, presente)
  select distinct on (x.miembro_id) v_clase, p_zona, x.miembro_id, coalesce(x.presente, false)
  from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb))
         as x(miembro_id uuid, presente boolean)
  where x.miembro_id is not null
    and (exists (select 1 from zona_alumnos a
                 where a.zona_id = p_zona and a.miembro_id = x.miembro_id)
         or exists (select 1 from asistencias_clase ac
                    where ac.clase_id = v_clase and ac.zona_id = p_zona
                      and ac.miembro_id = x.miembro_id))
  on conflict (clase_id, miembro_id) do update
    set presente = excluded.presente
    where asistencias_clase.zona_id = excluded.zona_id;

  delete from asistencias_clase ac
  where ac.clase_id = v_clase and ac.zona_id = p_zona
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(p_asistencias, '[]'::jsonb))
                      as x(miembro_id uuid, presente boolean)
      where x.miembro_id = ac.miembro_id
    );

  delete from clase_zona_maestros czm
  where czm.clase_id = v_clase and czm.zona_id = p_zona
    and not (czm.miembro_id = any (coalesce(p_maestros, '{}')));

  insert into clase_zona_maestros (clase_id, zona_id, miembro_id)
  select v_clase, p_zona, mid
  from unnest(coalesce(p_maestros, '{}')) as mid
  where exists (select 1 from ministerio_miembros mm
                where mm.ministerio_id = v_ministerio and mm.miembro_id = mid and mm.activo)
  on conflict do nothing;

  return v_clase;
end;
$$;

revoke execute on function public.registrar_lista_zona(uuid, date, jsonb, uuid[], numeric) from public, anon;
grant execute on function public.registrar_lista_zona(uuid, date, jsonb, uuid[], numeric) to authenticated;
