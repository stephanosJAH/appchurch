-- =====================================================================
-- 0062_registro_de_clase.sql — Notas de la clase de cada zona
--
-- Además de la lista y la ofrenda, cada zona anota cómo fue SU clase, como en
-- las reuniones de discipulado. No confundir con `reuniones_ministerio.notas`:
-- eso es lo acordado para todas las zonas y lo escribe un líder.
--   * La leen los mismos que la lista (`lee_lista_zona`, 0056): líderes de
--     Junior, titular de la zona y el reemplazo de ese día.
--   * `registrar_clase_zona` envuelve a `registrar_lista_zona`, que valida
--     permisos y guarda lo demás, en la misma transacción. Quien siga llamando
--     a `registrar_lista_zona` (una app sin actualizar) no toca las notas.
-- =====================================================================

alter table clase_zonas add column notas text;

comment on column clase_zonas.notas is
  'Notas de la clase de esa zona ese domingo, con marcas (lib/richText.ts). Null = sin notas.';

create function public.registrar_clase_zona(
  p_zona        uuid,
  p_reunion     uuid,
  p_asistencias jsonb,
  p_maestros    uuid[],
  p_ofrenda     numeric,
  p_notas       text
) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  -- Autoriza (`puede_tomar_lista`) y corta con excepción si no corresponde.
  perform registrar_lista_zona(p_zona, p_reunion, p_asistencias, p_maestros, p_ofrenda);

  update clase_zonas set notas = nullif(btrim(p_notas), '')
  where reunion_id = p_reunion and zona_id = p_zona;

  return p_reunion;
end;
$$;

revoke execute on function public.registrar_clase_zona(uuid, uuid, jsonb, uuid[], numeric, text) from public, anon;
grant execute on function public.registrar_clase_zona(uuid, uuid, jsonb, uuid[], numeric, text) to authenticated;
