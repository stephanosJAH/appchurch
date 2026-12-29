-- Privacidad de Junior. El padrón general vuelve a incluir a la persona
-- desde su cumpleaños 13 en Buenos Aires. No se borra ni duplica su ficha.
-- Si falta la fecha, proteger a quienes tienen inscripción o baja de Junior
-- sin ocultar todas las fichas históricas del padrón sin fecha.
-- La marca manual permite que un administrador derive una ficha sin fecha
-- a Junior sin tener que elegir una clase ni acceder al listado de alumnos.
create table public.junior_pendientes (
  miembro_id uuid primary key references miembros(id) on delete cascade,
  ministerio_id uuid not null references ministerios(id) on delete restrict
);
alter table junior_pendientes enable row level security;
revoke all on junior_pendientes from public, anon, authenticated;

create function public.visible_en_padron(p_id uuid, p_nacimiento date)
returns boolean language sql stable security definer set search_path = public as $$
  select case when p_nacimiento is not null
    then p_nacimiento <= (hoy_junior() - interval '13 years')::date
    else not exists (select 1 from junior_pendientes j where j.miembro_id = p_id)
     and not exists (select 1 from zona_inscripciones i where i.miembro_id = p_id)
     and not exists (select 1 from zona_ultima_baja b where b.miembro_id = p_id)
     and not exists (select 1 from zona_alumnos a where a.miembro_id = p_id)
  end;
$$;
revoke execute on function public.visible_en_padron(uuid,date) from public, anon;
grant execute on function public.visible_en_padron(uuid,date) to authenticated;
create index zona_ultima_baja_por_miembro on zona_ultima_baja(miembro_id);

-- AND con las políticas existentes, también para admin y el discipulador.
-- Los RPC de Junior acceden al registro original validando la asignación.
create policy miembros_privacidad_junior on miembros as restrictive for select
  to authenticated using (visible_en_padron(id,fecha_nacimiento));
create policy miembros_privacidad_editar on miembros as restrictive for update
  to authenticated using (visible_en_padron(id,fecha_nacimiento))
  with check (visible_en_padron(id,fecha_nacimiento));
create policy miembros_privacidad_baja on miembros as restrictive for delete
  to authenticated using (visible_en_padron(id,fecha_nacimiento));

-- No exponer la cuenta vinculada en listados de terceros. Cada usuario
-- conserva su propia sesión y sus datos personales.
create function public.perfil_en_padron(p_miembro uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros m where m.id = p_miembro and visible_en_padron(m.id,m.fecha_nacimiento));
$$;
revoke execute on function public.perfil_en_padron(uuid) from public, anon;
grant execute on function public.perfil_en_padron(uuid) to authenticated;
create policy profiles_privacidad_junior on profiles as restrictive for select
  to authenticated using (id = auth.uid() or miembro_id is null or perfil_en_padron(miembro_id));

-- Solo una asignación explícita en el ministerio con zonas habilita el
-- conjunto completo. Un administrador sin asignación no hereda ese acceso.
create or replace function public.dirige_junior(p_min uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select es_miembro_activo() and ministerio_con_zonas(p_min) and es_lider_de_ministerio(p_min);
$$;

create or replace function public.puede_gestionar_zona(p_zona uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select es_maestro_de_zona(p_zona) or exists (
    select 1 from zonas z where z.id = p_zona and dirige_junior(z.ministerio_id)
  );
$$;

-- Las políticas FOR ALL de 0052 también concedían lectura y permitían
-- asignarse como titular. Acotar tanto la lectura como la escritura.
alter policy zonas_write on zonas using (dirige_junior(ministerio_id))
  with check (dirige_junior(ministerio_id));
alter policy zonamae_write on zona_maestros using (dirige_junior(ministerio_id))
  with check (dirige_junior(ministerio_id));

-- Las funciones SECURITY DEFINER de búsqueda y asistencia omiten RLS.
-- Mantener el filtro dentro de la consulta, antes de ordenar y limitar.

-- 0018: candidatos_para_perfil
create or replace function public.candidatos_para_perfil(p_profile_id uuid)
returns table (
  id               uuid,
  nombre           text,
  apellido         text,
  telefono_parcial text,
  similitud        real
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_nombre   text;
  v_username text;
  v_digitos  text;
begin
  if not es_obrero() then
    raise exception 'No autorizado';
  end if;

  select p.nombre_completo, p.username into v_nombre, v_username
  from profiles p
  where p.id = p_profile_id;

  if v_nombre is null then
    raise exception 'Perfil no encontrado';
  end if;

  -- username es el identificador normalizado de login (lib/authIdentity.ts):
  -- si es solo dígitos, la persona se registró con su teléfono.
  v_digitos := case when v_username ~ '^[0-9]+$' then v_username else null end;

  return query
    select
      m.id,
      m.nombre,
      m.apellido,
      case when m.telefono is null then null
           else repeat('•', greatest(length(regexp_replace(m.telefono, '\D', '', 'g')) - 4, 0))
                || right(regexp_replace(m.telefono, '\D', '', 'g'), 4)
      end as telefono_parcial,
      greatest(
        similarity(v_nombre, coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, '')),
        case when v_digitos is not null and m.telefono is not null
                  and right(regexp_replace(m.telefono, '\D', '', 'g'), 8) = right(v_digitos, 8)
             then 1.0
             else 0.0
        end
      ) as similitud
    from miembros m
    where visible_en_padron(m.id,m.fecha_nacimiento) and not exists (select 1 from profiles p2 where p2.miembro_id = m.id)
    order by similitud desc, m.nombre
    limit 15;
end;
$$;

-- 0019: reuniones_de_mi_grupo
create or replace function public.reuniones_de_mi_grupo(p_discipulado_id uuid)
returns table (
  id            uuid,
  fecha         date,
  tema          text,
  participantes text[]
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_miembro_id uuid;
begin
  if not es_miembro_activo() then
    raise exception 'Tu cuenta no está habilitada';
  end if;

  select p.miembro_id into v_miembro_id from profiles p where p.id = auth.uid();

  -- Cuenta sin ficha del padrón enlazada: no participa de nada todavía.
  if v_miembro_id is null then
    return;
  end if;

  if not exists (
    select 1 from participaciones pa
    where pa.discipulado_id = p_discipulado_id
      and pa.miembro_id = v_miembro_id
      and pa.activo
  ) then
    raise exception 'No participás de este discipulado';
  end if;

  return query
    select r.id, r.fecha, r.tema,
           -- array(subquery) devuelve '{}' si no hay presentes, nunca null.
           array(
             select btrim(m.nombre || ' ' || coalesce(m.apellido, ''))
             from asistencias a
             join miembros m on m.id = a.miembro_id and visible_en_padron(m.id,m.fecha_nacimiento)
             where a.reunion_id = r.id and a.presente
             order by m.nombre, m.apellido
           ) as participantes
    from reuniones r
    where r.discipulado_id = p_discipulado_id
    order by r.fecha desc;
end;
$$;

-- 0025: reuniones_de_mi_ministerio
create or replace function public.reuniones_de_mi_ministerio(p_ministerio uuid)
returns table (
  id            uuid,
  fecha         date,
  tema          text,
  participantes text[]
)
language plpgsql security definer set search_path = public stable as $$
begin
  if not es_miembro_activo() then
    raise exception 'Tu cuenta no está habilitada';
  end if;

  if not (es_admin() or es_lider_de_ministerio(p_ministerio)
          or participo_del_ministerio(p_ministerio)) then
    raise exception 'No participás de este ministerio';
  end if;

  return query
    select r.id, r.fecha, r.tema,
           -- array(subquery) devuelve '{}' si no hay presentes, nunca null.
           array(
             select btrim(m.nombre || ' ' || coalesce(m.apellido, ''))
             from asistencias_ministerio a
             join miembros m on m.id = a.miembro_id and visible_en_padron(m.id,m.fecha_nacimiento)
             where a.reunion_id = r.id and a.presente
             order by m.nombre, m.apellido
           ) as participantes
    from reuniones_ministerio r
    where r.ministerio_id = p_ministerio
    order by r.fecha desc;
end;
$$;

-- 0028: candidatos_para_discipulado
-- Va drop + create: producción quedó con la primera versión de 0028, sin
-- `ya_participa`, y `create or replace` no puede cambiar las columnas.
drop function if exists public.candidatos_para_discipulado(uuid, text);
create function public.candidatos_para_discipulado(
  p_discipulado uuid,
  p_texto       text
)
returns table (
  id               uuid,
  nombre           text,
  apellido         text,
  telefono_parcial text,
  similitud        real,
  ya_participa     boolean
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_texto   text := btrim(coalesce(p_texto, ''));
  v_digitos text;
begin
  if not (es_admin() or es_discipulador_de(p_discipulado)) then
    raise exception 'No autorizado para este discipulado';
  end if;

  -- Mismo mínimo que 0024: sin esto la RPC es un volcado paginado del padrón
  -- completo para cualquier discipulador.
  if length(v_texto) < 2 then
    return;
  end if;

  v_digitos := nullif(regexp_replace(v_texto, '\D', '', 'g'), '');

  -- El puntaje se calcula en la subconsulta porque el WHERE no puede
  -- referenciar el alias de salida. Tres señales, la más alta gana:
  --   * similitud pg_trgm  -> tolera tipeo, apodos y nombre/apellido al revés
  --   * subcadena (strpos) -> lo que uno espera al tipear las primeras letras;
  --     va por strpos y no por ILIKE para que un `%` tipeado no sea comodín
  --   * teléfono           -> señal fuerte, nunca autoridad (0018): en una
  --     iglesia el número suele ser el de un familiar
  return query
    select c.id, c.nombre, c.apellido, c.telefono_parcial, c.similitud, c.ya_participa
    from (
      select
        m.id,
        m.nombre,
        m.apellido,
        case when m.telefono is null then null
             else repeat('•', greatest(length(regexp_replace(m.telefono, '\D', '', 'g')) - 4, 0))
                  || right(regexp_replace(m.telefono, '\D', '', 'g'), 4)
        end as telefono_parcial,
        greatest(
          similarity(v_texto, coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, '')),
          case when strpos(
                      lower(btrim(coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, ''))),
                      lower(v_texto)
                    ) > 0
               then 0.8::real else 0.0::real
          end,
          case when v_digitos is not null and length(v_digitos) >= 6 and m.telefono is not null
                    and right(regexp_replace(m.telefono, '\D', '', 'g'), 8) = right(v_digitos, 8)
               then 1.0::real else 0.0::real
          end
        ) as similitud,
        exists (
          select 1 from participaciones pa
          where pa.discipulado_id = p_discipulado
            and pa.miembro_id = m.id
            and pa.activo
        ) as ya_participa
      from miembros m
      where visible_en_padron(m.id,m.fecha_nacimiento) and m.activo
    ) c
    where c.similitud >= 0.2
    -- Primero a quien se puede sumar; el que ya está queda abajo, de aviso.
    order by c.ya_participa, c.similitud desc, c.nombre, c.apellido
    limit 15;
end;
$$;
-- El drop se lleva los permisos: hay que volver a darlos.
revoke execute on function public.candidatos_para_discipulado(uuid, text) from public, anon;
grant execute on function public.candidatos_para_discipulado(uuid, text) to authenticated;

-- 0034: asistentes_de_reunion
create or replace function public.asistentes_de_reunion(p_reunion uuid)
returns table (
  miembro_id uuid,
  nombre     text,
  apellido   text
)
language sql security definer set search_path = public stable as $$
  select m.id, m.nombre, m.apellido
  from reuniones r
  join asistencias a on a.reunion_id = r.id
  join miembros m on m.id = a.miembro_id and visible_en_padron(m.id,m.fecha_nacimiento)
  where r.id = p_reunion
    and (es_admin() or es_discipulador_de(r.discipulado_id));
$$;

-- 0043: candidatos_para_ministerio
create or replace function public.candidatos_para_ministerio(
  p_ministerio uuid,
  p_texto      text
)
returns table (
  id               uuid,
  nombre           text,
  apellido         text,
  telefono_parcial text,
  similitud        real
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_texto   text := btrim(coalesce(p_texto, ''));
  v_digitos text;
begin
  if not (es_admin() or es_lider_de_ministerio(p_ministerio)) then
    raise exception 'No autorizado: no liderás este ministerio';
  end if;

  if length(v_texto) < 2 then
    return;
  end if;

  v_digitos := nullif(regexp_replace(v_texto, '\D', '', 'g'), '');

  -- Mismo puntaje que candidatos_para_discipulado (0028): la más alta gana.
  return query
    select c.id, c.nombre, c.apellido, c.telefono_parcial, c.similitud
    from (
      select
        m.id,
        m.nombre,
        m.apellido,
        case when m.telefono is null then null
             else repeat('•', greatest(length(regexp_replace(m.telefono, '\D', '', 'g')) - 4, 0))
                  || right(regexp_replace(m.telefono, '\D', '', 'g'), 4)
        end as telefono_parcial,
        greatest(
          similarity(v_texto, coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, '')),
          case when strpos(
                      lower(btrim(coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, ''))),
                      lower(v_texto)
                    ) > 0
               then 0.8::real else 0.0::real
          end,
          case when v_digitos is not null and length(v_digitos) >= 6 and m.telefono is not null
                    and right(regexp_replace(m.telefono, '\D', '', 'g'), 8) = right(v_digitos, 8)
               then 1.0::real else 0.0::real
          end
        ) as similitud
      from miembros m
      where visible_en_padron(m.id,m.fecha_nacimiento) and m.activo
        and not exists (
          select 1 from ministerio_miembros mm
          where mm.ministerio_id = p_ministerio and mm.miembro_id = m.id and mm.activo
        )
    ) c
    where c.similitud >= 0.2
    order by c.similitud desc, c.nombre, c.apellido
    limit 15;
end;
$$;

-- 0043: integrantes_de_mi_ministerio
create or replace function public.integrantes_de_mi_ministerio(p_ministerio uuid)
returns table (
  miembro_id     uuid,
  nombre         text,
  apellido       text,
  telefono       text,
  activo         boolean,  -- en el roster del ministerio
  miembro_activo boolean   -- en la iglesia (miembros.activo, 0022)
)
language plpgsql security definer set search_path = public stable as $$
begin
  if not (es_admin() or es_lider_de_ministerio(p_ministerio)) then
    raise exception 'No autorizado: no liderás este ministerio';
  end if;

  return query
    select m.id, m.nombre, m.apellido,
           case when m.mostrar_contacto then m.telefono end,
           mm.activo,
           m.activo
    from ministerio_miembros mm
    join miembros m on m.id = mm.miembro_id and visible_en_padron(m.id,m.fecha_nacimiento)
    where mm.ministerio_id = p_ministerio
    order by m.nombre, m.apellido;
end;
$$;

-- 0047: padron_para_asistencia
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
     where visible_en_padron(m.id,m.fecha_nacimiento) and m.activo
     order by m.apellido nulls last, m.nombre;
end;
$function$;

-- 0049: buscar_padron_para_aprobar
create or replace function public.buscar_padron_para_aprobar(p_texto text)
returns table (
  id               uuid,
  nombre           text,
  apellido         text,
  telefono_parcial text,
  activo           boolean,
  similitud        real
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_texto   text := btrim(coalesce(p_texto, ''));
  v_digitos text;
begin
  if not es_obrero() then
    raise exception 'No autorizado';
  end if;

  if length(v_texto) < 2 then
    return;
  end if;

  v_digitos := nullif(regexp_replace(v_texto, '\D', '', 'g'), '');

  return query
    select c.id, c.nombre, c.apellido, c.telefono_parcial, c.activo, c.similitud
    from (
      select
        m.id,
        m.nombre,
        m.apellido,
        case when m.telefono is null then null
             else repeat('•', greatest(length(regexp_replace(m.telefono, '\D', '', 'g')) - 4, 0))
                  || right(regexp_replace(m.telefono, '\D', '', 'g'), 4)
        end as telefono_parcial,
        m.activo,
        greatest(
          similarity(v_texto, coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, '')),
          case when strpos(
                      lower(btrim(coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, ''))),
                      lower(v_texto)
                    ) > 0
               then 0.8::real else 0.0::real
          end,
          case when v_digitos is not null and length(v_digitos) >= 6 and m.telefono is not null
                    and right(regexp_replace(m.telefono, '\D', '', 'g'), 8) = right(v_digitos, 8)
               then 1.0::real else 0.0::real
          end
        ) as similitud
      from miembros m
      where visible_en_padron(m.id,m.fecha_nacimiento) and not exists (select 1 from profiles p where p.miembro_id = m.id)
    ) c
    where c.similitud >= 0.2
    order by c.similitud desc, c.nombre, c.apellido
    limit 15;
end;
$$;

-- Un titular no puede recorrer los alumnos de otras zonas mediante el buscador de altas.
create or replace function public.candidatos_para_zona(p_zona uuid, p_texto text)
returns table (
  id          uuid,
  nombre      text,
  apellido    text,
  edad        integer,
  zona_actual text,
  similitud   real
)
language plpgsql security definer set search_path = public stable as $$
declare
  v_texto      text := btrim(coalesce(p_texto, ''));
  v_ministerio uuid;
begin
  if not puede_gestionar_zona(p_zona) then
    raise exception 'No autorizado: no gestionás esta zona';
  end if;
  if length(v_texto) < 2 then
    return;
  end if;
  select z.ministerio_id into v_ministerio from zonas z where z.id = p_zona;

  return query
    select c.id, c.nombre, c.apellido, c.edad, c.zona_actual, c.similitud
    from (
      select
        m.id, m.nombre, m.apellido,
        extract(year from age(current_date, m.fecha_nacimiento))::int as edad,
        (select z.nombre from zona_alumnos a join zonas z on z.id = a.zona_id
          where a.ministerio_id = v_ministerio and a.miembro_id = m.id) as zona_actual,
        greatest(
          similarity(v_texto, coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, '')),
          case when strpos(
                      lower(btrim(coalesce(m.nombre, '') || ' ' || coalesce(m.apellido, ''))),
                      lower(v_texto)
                    ) > 0
               then 0.8::real else 0.0::real
          end
        ) as similitud
      from miembros m
      where m.activo
        and (dirige_junior(v_ministerio) or visible_en_padron(m.id,m.fecha_nacimiento))
        and not exists (
          select 1 from zona_alumnos otra where otra.miembro_id = m.id
            and (otra.ministerio_id <> v_ministerio or not dirige_junior(v_ministerio))
        )
        and not exists (
          select 1 from junior_pendientes j where j.miembro_id = m.id
            and (j.ministerio_id <> v_ministerio or not dirige_junior(v_ministerio))
        )
        and (m.fecha_nacimiento is null
             or m.fecha_nacimiento > (current_date - interval '18 years')::date)
        and not exists (
          select 1 from zona_alumnos a where a.zona_id = p_zona and a.miembro_id = m.id
        )
    ) c
    where c.similitud >= 0.2
    order by c.similitud desc, c.nombre, c.apellido
    limit 15;
end;
$$;

-- Un alumno que además figure en el equipo de trabajo no debe aparecer por ese vínculo.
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
        join miembros equipo on equipo.id = mm.miembro_id
          and visible_en_padron(equipo.id,equipo.fecha_nacimiento)
        where mm.ministerio_id = p_ministerio and mm.activo
      union
      select zm.miembro_id from zona_maestros zm
        join miembros titular on titular.id = zm.miembro_id and visible_en_padron(titular.id,titular.fecha_nacimiento)
        where zm.ministerio_id = p_ministerio and puede_gestionar_zona(zm.zona_id)
      union
      select ac.miembro_id from asistencias_clase ac
        join reuniones_ministerio r on r.id = ac.reunion_id
        where r.ministerio_id = p_ministerio and lee_lista_zona(ac.zona_id,ac.reunion_id)
      union
      select czm.miembro_id from clase_zona_maestros czm
        join miembros docente on docente.id = czm.miembro_id and visible_en_padron(docente.id,docente.fecha_nacimiento)
        join reuniones_ministerio r on r.id = czm.reunion_id
        where r.ministerio_id = p_ministerio and lee_lista_zona(czm.zona_id,czm.reunion_id)
      union
      select pz.miembro_id from premios_zona pz where pz.ministerio_id = p_ministerio and puede_gestionar_zona(pz.zona_id)
    )
    select m.id, m.nombre, m.apellido,
           case when a.zona_id is not null and puede_gestionar_zona(a.zona_id) then m.fecha_nacimiento end,
           a.zona_id,
           visible_en_padron(m.id,m.fecha_nacimiento) and exists (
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
  v_lider boolean := dirige_junior(p_ministerio);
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

-- Evitar resolver el nombre del perfil como alternativa para una ficha protegida.
create or replace function public.nombre_de_perfil(p_profile_id uuid)
returns text language sql stable set search_path = public as $$
  select coalesce(
           nullif(btrim(m.nombre || ' ' || coalesce(m.apellido, '')), ''),
           p.nombre_completo
         )
  from public.profiles p
  left join public.miembros m on m.id = p.miembro_id
  where p.id = p_profile_id
    and (p.miembro_id is null or (m.id is not null and visible_en_padron(m.id,m.fecha_nacimiento)));
$$;

create or replace view public.ministerios_lideres with (security_invoker = false) as
  select ml.ministerio_id, ml.profile_id,
         coalesce(
           nullif(btrim(m.nombre || ' ' || coalesce(m.apellido, '')), ''),
           p.nombre_completo
         ) as nombre_completo,
         case
           when m.mostrar_contacto
            and m.fecha_nacimiento is not null
            and m.fecha_nacimiento <= (current_date - interval '18 years')::date
           then m.telefono
         end as telefono
  from public.ministerio_lideres ml
  join public.profiles p on p.id = ml.profile_id
  left join public.miembros m on m.id = p.miembro_id
  where public.es_miembro_activo()
    and (p.miembro_id is null or visible_en_padron(m.id,m.fecha_nacimiento));

-- Derivación atómica: la ficha nunca queda visible entre el alta y la marca.
-- Si ya existe, el administrador puede completar su fecha al mismo tiempo.
create function public.marcar_junior(
  p_ministerio uuid, p_miembro uuid, p_nombre text, p_apellido text,
  p_sexo public.sexo, p_telefono text, p_nacimiento date, p_email text default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not es_admin() or not ministerio_con_zonas(p_ministerio) then
    raise exception 'Solo administración puede derivar una ficha a Junior.' using errcode = '42501';
  end if;
  if nullif(btrim(p_nombre), '') is null or p_sexo is null then
    raise exception 'Completá el nombre y el sexo.';
  end if;
  if p_nacimiento > hoy_junior() or p_nacimiento <= (hoy_junior() - interval '13 years')::date then
    raise exception 'La marca corresponde a chicos menores de 13 años o sin fecha de nacimiento.';
  end if;
  if p_miembro is null then
    insert into miembros(nombre,apellido,sexo,telefono,fecha_nacimiento)
      values (btrim(p_nombre),nullif(btrim(p_apellido),''),p_sexo,p_telefono,p_nacimiento)
      returning id into v_id;
  else
    update miembros m set nombre=btrim(p_nombre), apellido=nullif(btrim(p_apellido),''),
      sexo=p_sexo, telefono=p_telefono, email=p_email, fecha_nacimiento=p_nacimiento
      where m.id=p_miembro and m.activo and visible_en_padron(m.id,m.fecha_nacimiento)
        and (m.fecha_nacimiento is null or p_nacimiento is not null)
        and not exists (select 1 from profiles p where p.miembro_id=m.id and p.rol in ('admin','obrero'))
      returning m.id into v_id;
    if not found then
      raise exception 'Revisá que la ficha esté activa, visible y sin rol de administración u obrero.';
    end if;
  end if;
  if not exists (select 1 from zona_alumnos where miembro_id=v_id) then
    insert into junior_pendientes(miembro_id,ministerio_id) values(v_id,p_ministerio);
  end if;
end;
$$;

-- Alumnos derivados desde Miembros. Los menores ya existentes sin inscripción
-- aparecen si hay un único ministerio de zonas. Nunca mezclar ministerios.
create function public.junior_sin_zona(p_ministerio uuid)
returns table(miembro_id uuid,nombre text,apellido text,fecha_nacimiento date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not dirige_junior(p_ministerio) then
    raise exception 'Solo los líderes de Junior pueden ver los alumnos sin zona.' using errcode = '42501';
  end if;
  return query
    select m.id,m.nombre,m.apellido,m.fecha_nacimiento from miembros m
    left join junior_pendientes j on j.miembro_id=m.id
    where m.activo and not exists (select 1 from zona_alumnos a where a.miembro_id=m.id)
      and (j.ministerio_id=p_ministerio or (
        j.miembro_id is null and m.fecha_nacimiento > (hoy_junior() - interval '13 years')::date
        and not exists (select 1 from zona_inscripciones i where i.miembro_id=m.id)
        and not exists (select 1 from zona_ultima_baja b where b.miembro_id=m.id)
        and not exists (select 1 from ministerios otro where otro.activo and otro.tiene_zonas and otro.id<>p_ministerio)
      ))
    order by m.apellido,m.nombre;
end;
$$;

create function public.completar_derivacion_junior() returns trigger
language plpgsql security definer set search_path = public as $$
declare destino uuid;
begin
  delete from junior_pendientes where miembro_id=new.miembro_id returning ministerio_id into destino;
  if found and (destino <> new.ministerio_id or not dirige_junior(destino)) then
    raise exception 'La zona de un alumno derivado la elige su líder de Junior.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger completar_derivacion_junior after insert on zona_alumnos
  for each row execute function public.completar_derivacion_junior();

revoke execute on function public.completar_derivacion_junior() from public, anon, authenticated;
revoke execute on function public.marcar_junior(uuid,uuid,text,text,public.sexo,text,date,text) from public, anon;
revoke execute on function public.junior_sin_zona(uuid) from public, anon;
grant execute on function public.marcar_junior(uuid,uuid,text,text,public.sexo,text,date,text) to authenticated;
grant execute on function public.junior_sin_zona(uuid) to authenticated;
