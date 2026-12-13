-- =====================================================================
-- 0047_reunion_con_predica.sql
-- El equipo de medios arma la reunión del domingo completa: prédica y
-- participantes, en un formulario y un guardado.
--
-- EL FLUJO (decisión de producto, 2026-12-11): a las 10:30 medios crea "la
-- reunión" de ese día —título, predicador, PDF— y le carga los participantes.
-- Ya publicada, la gente la ve y toma notas durante el culto. El link de
-- YouTube se agrega después, cuando existe.
--
-- Cambia lo que decía 0046: medios ahora también carga y ve la asistencia de
-- `reuniones_generales`. Lo que NO toca es el acta (`tema`, `resumen`), que
-- sigue siendo solo del admin. Del padrón ve id, nombre y apellido de los
-- activos, por RPC: nunca la tabla `miembros`, que trae teléfono, email y
-- notas.
--
-- Depende de 0041 (reuniones_generales) y 0046 (predicas,
-- puede_publicar_predicas).
-- =====================================================================


-- ===== A. `predicas` se escribe solo por la RPC =====
-- `registrar_reunion_con_predica` guarda la prédica y la asistencia en la misma
-- transacción; sin estas policies no queda otro camino que las separe.
drop policy if exists pred_insert on predicas;
drop policy if exists pred_update on predicas;


-- ===== B. La reunión del domingo, desde medios =====

-- Padrón para el checklist de asistencia: solo id y nombre. Es lo único que
-- medios necesita y lo único que ve (ver cabecera).
create or replace function public.padron_para_asistencia()
returns table (id uuid, nombre text, apellido text)
language plpgsql security definer set search_path = public stable as $function$
begin
  if not puede_publicar_predicas() then
    raise exception 'No autorizado';
  end if;
  return query
    select m.id, m.nombre, m.apellido
      from miembros m
     where m.activo
     order by m.apellido nulls last, m.nombre;
end;
$function$;

-- Asistencia ya cargada en la reunión general de esa fecha, para precargar el
-- checklist al editar.
create or replace function public.asistencia_de_reunion_general(p_fecha date)
returns table (miembro_id uuid, presente boolean)
language plpgsql security definer set search_path = public stable as $function$
begin
  if not puede_publicar_predicas() then
    raise exception 'No autorizado';
  end if;
  return query
    select a.miembro_id, a.presente
      from asistencias_generales a
      join reuniones_generales r on r.id = a.reunion_id
     where r.fecha = p_fecha;
end;
$function$;

-- Alta o edición de la reunión del domingo: la prédica y la asistencia, en una
-- transacción. Devuelve el id de la prédica.
--
-- ESPEJO PARCIAL de `registrar_reunion_general` (0041) y, por ella, de los
-- otros tres: **solo la mecánica de asistencias** (inserción aditiva; "el
-- payload manda" cuando se edita una lista ya cargada). Una corrección a esa
-- mecánica va en los cinco. El resto del cuerpo es propio: no toca el acta.
--
-- `p_reemplazar_asistencia`: true cuando el formulario precargó la asistencia
-- guardada, así que lo que manda es la lista completa y lo que falta se borra.
-- False en el alta: suma sin borrar, para no pisar lo que un admin haya
-- cargado entre que se abrió el formulario y se guardó.
create or replace function public.registrar_reunion_con_predica(
  p_predica_id            uuid,
  p_fecha                 date,
  p_titulo                text,
  p_predicador            text,
  p_cita_biblica          text,
  p_resumen               text,
  p_video_id              text,
  p_pdf_path              text,
  p_publicada             boolean,
  p_asistencias           jsonb,
  p_reemplazar_asistencia boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $function$
declare
  v_predica_id  uuid;
  v_fecha_vieja date;
  v_reunion_id  uuid;
begin
  if not puede_publicar_predicas() then
    raise exception 'No autorizado';
  end if;
  if p_fecha is null then
    raise exception 'La fecha de la reunión es obligatoria';
  end if;

  if p_predica_id is null then
    insert into predicas (fecha, titulo, predicador, cita_biblica, resumen,
                          video_id, pdf_path, publicada)
    values (p_fecha, btrim(p_titulo), nullif(btrim(p_predicador), ''),
            nullif(btrim(p_cita_biblica), ''), nullif(btrim(p_resumen), ''),
            p_video_id, p_pdf_path, coalesce(p_publicada, false))
    returning id into v_predica_id;
  else
    select fecha into v_fecha_vieja from predicas where id = p_predica_id for update;
    if not found then
      raise exception 'La reunión que querés editar no existe';
    end if;

    update predicas
       set fecha        = p_fecha,
           titulo       = btrim(p_titulo),
           predicador   = nullif(btrim(p_predicador), ''),
           cita_biblica = nullif(btrim(p_cita_biblica), ''),
           resumen      = nullif(btrim(p_resumen), ''),
           video_id     = p_video_id,
           pdf_path     = p_pdf_path,
           publicada    = coalesce(p_publicada, false)
     where id = p_predica_id
    returning id into v_predica_id;

    -- Es la misma reunión: si cambió de día, la asistencia (y el acta) se
    -- mudan con ella.
    if v_fecha_vieja is distinct from p_fecha then
      update reuniones_generales set fecha = p_fecha where fecha = v_fecha_vieja;
    end if;
  end if;

  -- La reunión general del día: se crea si todavía no existe (sin acta; esa la
  -- completa el admin).
  insert into reuniones_generales (fecha, registrado_por)
  values (p_fecha, auth.uid())
  on conflict (fecha) do nothing;
  select id into v_reunion_id from reuniones_generales where fecha = p_fecha;

  insert into asistencias_generales (reunion_id, miembro_id, presente)
  select v_reunion_id,
         (a->>'miembro_id')::uuid,
         coalesce((a->>'presente')::boolean, true)
  from jsonb_array_elements(coalesce(p_asistencias, '[]'::jsonb)) a
  on conflict (reunion_id, miembro_id) do update
    set presente = excluded.presente;

  if p_reemplazar_asistencia then
    delete from asistencias_generales asi
     where asi.reunion_id = v_reunion_id
       and not exists (
         select 1 from jsonb_array_elements(coalesce(p_asistencias, '[]'::jsonb)) a
          where (a->>'miembro_id')::uuid = asi.miembro_id
       );
  end if;

  return v_predica_id;

exception
  when unique_violation then
    raise exception 'Ya hay una reunión registrada en esa fecha';
end;
$function$;

comment on function public.registrar_reunion_con_predica(uuid, date, text, text, text, text, text, text, boolean, jsonb, boolean) is
  'Reunión del domingo desde medios: prédica + asistencia de la reunión general, en una transacción. No toca el acta. Espejo parcial (asistencias) de registrar_reunion_general.';

revoke execute on function public.padron_para_asistencia() from public, anon;
revoke execute on function public.asistencia_de_reunion_general(date) from public, anon;
revoke execute on function public.registrar_reunion_con_predica(uuid, date, text, text, text, text, text, text, boolean, jsonb, boolean) from public, anon;
grant execute on function public.padron_para_asistencia() to authenticated;
grant execute on function public.asistencia_de_reunion_general(date) to authenticated;
grant execute on function public.registrar_reunion_con_predica(uuid, date, text, text, text, text, text, text, boolean, jsonb, boolean) to authenticated;
