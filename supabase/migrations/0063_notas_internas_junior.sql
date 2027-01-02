-- =====================================================================
-- 0063_notas_internas_junior.sql — Contenido de clase y notas internas (UPA-34)
--
-- Hasta acá `reuniones_ministerio.notas` cumplía dos funciones en Junior: lo
-- que dan todas las zonas y las observaciones del líder. `reuniones_de_zonas`
-- se las entregaba a todos los maestros. Se separan:
--   * `contenido`: material de la clase. Lo leen titulares, reemplazos de hoy,
--     líderes y administración.
--   * `notas`: internas. Solo líderes del ministerio y administración, igual
--     que en el resto de los ministerios (RLS de 0032).
--
-- LAS NOTAS ANTERIORES NO SE COPIAN. Pueden nombrar a un chico o a su familia,
-- así que quedan internas hasta que un líder las revise y pase a `contenido`
-- lo que corresponda, editando la reunión. Una app sin actualizar tampoco
-- filtra nada: lo que escriba en «Notas» queda interno.
--
-- `registrar_reunion_ministerio` NO cambia: sigue siendo espejo de
-- `registrar_reunion`. `registrar_reunion_zonas` la envuelve en la misma
-- transacción, como `registrar_clase_zona` (0062). Quien siga llamando a la
-- original no toca el contenido.
-- =====================================================================

alter table reuniones_ministerio add column contenido text;

comment on column reuniones_ministerio.contenido is
  'Junior: material de la clase, compartido con los maestros de todas las zonas (reuniones_de_zonas). Con marcas (lib/richText.ts). Null = sin cargar.';
comment on column reuniones_ministerio.notas is
  'Notas internas: solo líderes del ministerio y administración. Nunca devolverlas a maestros ni participantes; lo compartido va en contenido (0063).';

create function public.registrar_reunion_zonas(
  p_ministerio_id      uuid,
  p_fecha              date,
  p_tema               text,
  p_modalidad          modalidad,
  p_ofrenda            numeric,
  p_notas              text,
  p_contenido          text,
  p_asistencias        jsonb,
  p_reunion_id         uuid    default null,
  p_ofrenda_presencial numeric default null,
  p_ofrenda_virtual    numeric default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_reunion uuid;
begin
  -- Autoriza (líder o admin, contra el ministerio de la reunión) y guarda el
  -- resto. Corta con excepción si no corresponde.
  v_reunion := registrar_reunion_ministerio(
    p_ministerio_id, p_fecha, p_tema, p_modalidad, p_ofrenda, p_notas,
    p_asistencias, p_reunion_id, p_ofrenda_presencial, p_ofrenda_virtual);

  update reuniones_ministerio r set contenido = nullif(btrim(p_contenido), '')
  where r.id = v_reunion
    and exists (select 1 from ministerios m where m.id = r.ministerio_id and m.tiene_zonas);
  if not found then
    raise exception 'Este ministerio no usa zonas';
  end if;

  return v_reunion;
end;
$$;

revoke execute on function public.registrar_reunion_zonas(uuid, date, text, modalidad, numeric, text, text, jsonb, uuid, numeric, numeric) from public, anon;
grant execute on function public.registrar_reunion_zonas(uuid, date, text, modalidad, numeric, text, text, jsonb, uuid, numeric, numeric) to authenticated;

-- Mismo corte de 0059; `notas` pasa a ser solo del líder y se suma `contenido`.
-- Va drop + create porque cambian las columnas.
drop function public.reuniones_de_zonas(uuid);
create function public.reuniones_de_zonas(p_ministerio uuid)
returns table (
  id            uuid,
  fecha         date,
  tema          text,
  contenido     text,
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
    select r.id, r.fecha, r.tema, r.contenido,
           case when v_lider then r.notas end,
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

-- El drop se lleva los permisos.
revoke execute on function public.reuniones_de_zonas(uuid) from public, anon;
grant execute on function public.reuniones_de_zonas(uuid) to authenticated;
