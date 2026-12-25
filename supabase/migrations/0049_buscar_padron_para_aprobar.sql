-- =====================================================================
-- 0049 — Buscar en el padrón al aprobar una cuenta
-- =====================================================================
-- `candidatos_para_perfil` (0018) propone fichas parecidas al nombre que la
-- persona TIPEÓ al registrarse ("Juanchi", "la mamá de Sofi", un apodo). Si la
-- ficha buena no sale entre esas 15, el obrero no tenía cómo encontrarla y la
-- pantalla lo empujaba a crear otra: la ficha duplicada que 0018 vino a evitar.
--
-- Esta función busca por un texto que escribe el obrero (nombre, apellido o
-- teléfono). Es una función NUEVA y no un parámetro más de la de 0018 a
-- propósito: cambiarle la firma obligaría a dropearla, y la versión de la app
-- ya instalada la sigue llamando con un solo argumento.
--
-- Puntaje: espejo de `candidatos_para_discipulado` (0028) y
-- `candidatos_para_ministerio` (0043) — similitud pg_trgm, subcadena (0.8) y
-- teléfono (1.0), con piso 0.2. Lo que la distingue, igual que 0018:
--   * excluye a quien ya tiene una cuenta enlazada (profiles.miembro_id es
--     unique: enlazarla fallaría igual);
--   * NO filtra a los dados de baja (miembros.activo = false). Ver 0022: si
--     alguien volvió a la iglesia y se registra de nuevo, esconder su ficha es
--     cómo se genera el duplicado. Se devuelve `activo` para que la pantalla lo
--     marque.
--
-- Exposición: nombre, apellido y teléfono enmascarado (últimos 4), lo mismo
-- que ya devuelve 0018 a los mismos roles. Solo obrero/admin (`es_obrero()`,
-- el mismo corte que la aprobación).
-- =====================================================================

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
      where not exists (select 1 from profiles p where p.miembro_id = m.id)
    ) c
    where c.similitud >= 0.2
    order by c.similitud desc, c.nombre, c.apellido
    limit 15;
end;
$$;

revoke execute on function public.buscar_padron_para_aprobar(text) from public, anon;
grant execute on function public.buscar_padron_para_aprobar(text) to authenticated;
