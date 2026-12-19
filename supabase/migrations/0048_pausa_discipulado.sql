-- =====================================================================
-- 0048_pausa_discipulado.sql — Pausar un discipulado (vacaciones, receso)
--
-- Una pausa NO es una baja: el grupo sigue activo, con su líder, su roster y
-- su historial; solo deja de tener reuniones esperadas durante un período.
-- Por eso es un rango de fechas y no un flag:
--   * pausa_desde  -> primer día sin reuniones (puede ser futuro: se programa
--                     la pausa de enero en diciembre).
--   * pausa_hasta  -> último día de la pausa, opcional. Null = sin fecha de
--                     regreso; el grupo sigue en pausa hasta que alguien la
--                     levante. Con fecha, el grupo vuelve solo: no hace falta
--                     que nadie se acuerde de "reanudar".
--   * pausa_motivo -> texto libre ("Vacaciones de verano"), lo ven también
--                     los discípulos.
-- "En pausa hoy" = pausa_desde <= hoy and (pausa_hasta is null or hoy <= pausa_hasta).
-- La regla vive en el cliente (lib/pausa.ts) porque es solo de presentación:
-- no recorta permisos ni datos.
--
-- Permisos: ninguno nuevo. Pausar es editar el grupo, y eso ya lo pueden el
-- admin (disc_admin, 0002) y el discipulador a cargo (disc_update_lider,
-- 0008). La pausa tampoco bloquea `registrar_reunion`: si el grupo se junta
-- igual un día suelto, se registra — la pausa describe lo esperado, no lo
-- prohíbe.
-- =====================================================================

alter table discipulados
  add column if not exists pausa_desde  date,
  add column if not exists pausa_hasta  date,
  add column if not exists pausa_motivo text;

alter table discipulados
  drop constraint if exists discipulados_pausa_rango;
alter table discipulados
  add constraint discipulados_pausa_rango check (
    (pausa_hasta is null or pausa_desde is not null)
    and (pausa_hasta is null or pausa_hasta >= pausa_desde)
    and (pausa_motivo is null or pausa_desde is not null)
  );

-- ===== mi_grupo() (0019/0027): los discípulos también ven la pausa =====
-- Idéntica a la de 0027 más las tres columnas de la pausa. Cambia la forma del
-- resultado, así que hay que dropearla (un `create or replace` no puede).
drop function if exists public.mi_grupo();
create function public.mi_grupo()
returns table (
  id                 uuid,
  nombre             text,
  descripcion_etaria text,
  sexo               sexo_discipulado,
  modalidad          modalidad,
  dia_semana         smallint,
  hora_inicio        time,
  hora_fin           time,
  ubicacion          text,
  enlace_virtual     text,
  discipulador       text,
  pausa_desde        date,
  pausa_hasta        date,
  pausa_motivo       text
)
language sql security definer set search_path = public stable as $$
  select d.id, d.nombre, d.descripcion_etaria, d.sexo, d.modalidad,
         d.dia_semana, d.hora_inicio, d.hora_fin, d.ubicacion,
         d.enlace_virtual, nombre_de_perfil(d.discipulador_id),
         d.pausa_desde, d.pausa_hasta, d.pausa_motivo
  from participaciones pa
  join discipulados d on d.id = pa.discipulado_id
  where public.es_miembro_activo()
    and pa.activo
    and d.activo
    and pa.miembro_id = (select p.miembro_id from profiles p where p.id = auth.uid())
  order by d.dia_semana, d.hora_inicio;
$$;

revoke execute on function public.mi_grupo() from public, anon;
grant execute on function public.mi_grupo() to authenticated;
