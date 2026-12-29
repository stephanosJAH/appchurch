-- =====================================================================
-- 0052_zonas_junior.sql — Zonas (clases por edad) de un ministerio (UPA-7)
--
-- El ministerio de junior funciona como los demás, pero además se divide en
-- ZONAS: las clases de los chicos, separadas por edad. Todas son a la misma
-- hora (domingo a la mañana) y dan el mismo contenido.
--
-- A. POR QUÉ TABLAS PROPIAS Y NO LOS GRUPOS DE TRABAJO (0050)
-- -----------------------------------------------------------
-- Decisión de producto (2026-12-28): las zonas son algo propio, no un grupo de
-- trabajo con lista. Lo que no encaja en `ministerio_grupos`:
--   * Los ALUMNOS no son integrantes del ministerio. El roster
--     (`ministerio_miembros`) es la gente que sirve; los chicos van a clase.
--     La FK de 0050 contra el roster los habría obligado a entrar ahí, y con
--     eso a la grilla de reuniones y a los anuncios para integrantes.
--   * Un alumno está en UNA sola zona del ministerio (unique abajo); en un
--     grupo de trabajo se puede estar en varios.
--   * El maestro TIENE PERMISOS sobre su zona; el `responsable` de 0050 es
--     informativo.
-- Un ministerio usa zonas si `ministerios.tiene_zonas` (lo marca un admin,
-- mismo patrón que `publica_predicas`, 0046).
--
-- B. QUIÉN PUEDE QUÉ
-- ------------------
--   * LÍDERES del ministerio y ADMIN: todo. Arman las zonas (nombre, rango de
--     edad, maestros), cargan el contenido de cada domingo y ven todo.
--   * MAESTRO de una zona (`zona_maestros`, integrante del ministerio): es el
--     líder de su clase. Suma y da de baja chicos, los pasa de zona, toma lista
--     y elige los premios de fin de año DE SU ZONA.
--   * Cualquier maestro del ministerio puede TOMAR LISTA en cualquier zona:
--     así se cubren los reemplazos puntuales sin que nadie tenga que
--     reasignarlo. Quién dio cada clase queda en `clase_zona_maestros`.
--   * Los maestros ven los nombres y la fecha de nacimiento de los alumnos de
--     todo el ministerio (la necesitan para la edad y para cubrir otra zona),
--     y los nombres de los integrantes (para anotar quién dio la clase). Nada
--     más: ni teléfono, ni email, ni notas. Los menores siguen fuera del
--     `directorio` (0017).
-- Todo se apoya en `es_lider_de_ministerio` y en los helpers de abajo, que
-- exigen el ministerio activo y con zonas.
--
-- C. CLASES Y ASISTENCIA
-- ----------------------
-- No va en `reuniones_ministerio`: ese libro tiene `unique (ministerio_id,
-- fecha)` y es espejo de discipulados (ofrenda incluida). Acá:
--   * `clases_ministerio`: una fila por ministerio y domingo, con el tema y el
--     material, cargados UNA vez para todas las zonas. Sin ofrenda.
--   * `clase_zonas`: «en esta zona se tomó lista este domingo», aunque no haya
--     venido nadie. De ella cuelgan la asistencia y los maestros que la dieron.
--   * La lista se guarda con `registrar_lista_zona`: el payload es el estado
--     final de esa zona ese día (mismo criterio que la edición de reuniones,
--     0023).
--
-- D. CAMBIO DE ZONA
-- -----------------
-- A mano. Cada zona tiene un rango de edad INFORMATIVO; la app marca a los
-- chicos que quedaron fuera de rango y un líder o maestro los pasa cuando le
-- parece (típicamente a principio de año). La asistencia vieja queda en la
-- zona donde se tomó.
-- =====================================================================

-- ===== A. El ministerio usa zonas =====

alter table ministerios
  add column if not exists tiene_zonas boolean not null default false;

comment on column ministerios.tiene_zonas is
  'Se divide en zonas (clases por edad, 0052). Solo lo cambia un admin.';

-- Mismo motivo que `solo_admin_marca_publica_predicas` (0046): la policy de
-- update del líder no distingue columnas.
create or replace function public.solo_admin_marca_tiene_zonas()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or es_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.tiene_zonas := false;
  elsif new.tiene_zonas is distinct from old.tiene_zonas then
    raise exception 'Solo un administrador puede activar las zonas de un ministerio';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_solo_admin_marca_tiene_zonas on ministerios;
create trigger trg_solo_admin_marca_tiene_zonas
  before insert or update on ministerios
  for each row execute function public.solo_admin_marca_tiene_zonas();


-- ===== B. Zonas, maestros y alumnos =====

create table if not exists zonas (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  nombre        text not null check (length(btrim(nombre)) between 1 and 80),
  -- Rango de edad en años cumplidos, informativo (ver D del encabezado).
  edad_desde    smallint check (edad_desde between 0 and 30),
  edad_hasta    smallint check (edad_hasta between 0 and 30),
  -- Baja lógica: una zona con asistencia no se borra (FK de `clase_zonas`).
  activa        boolean not null default true,
  created_at    timestamptz not null default now(),
  check (edad_desde is null or edad_hasta is null or edad_desde <= edad_hasta),
  -- Destino de las FK compuestas de abajo.
  unique (id, ministerio_id)
);

create unique index if not exists zonas_nombre_unico
  on zonas (ministerio_id, lower(btrim(nombre)));

-- Maestros fijos. Son integrantes del ministerio: FK compuesta contra el
-- roster, igual que los grupos de 0050.
create table if not exists zona_maestros (
  zona_id       uuid not null,
  ministerio_id uuid not null,
  miembro_id    uuid not null,
  created_at    timestamptz not null default now(),
  primary key (zona_id, miembro_id),
  foreign key (zona_id, ministerio_id)
    references zonas (id, ministerio_id) on delete cascade,
  foreign key (ministerio_id, miembro_id)
    references ministerio_miembros (ministerio_id, miembro_id) on delete cascade
);

create index if not exists idx_zona_maestros_miembro on zona_maestros (miembro_id);
create index if not exists idx_zona_maestros_ministerio on zona_maestros (ministerio_id, miembro_id);

-- Alumnos: fichas del padrón (los chicos no tienen cuenta). Uno por zona y
-- una zona por ministerio. Dar de baja es delete: la asistencia vieja conserva
-- el `miembro_id` y `personas_de_zonas` le sigue poniendo nombre.
create table if not exists zona_alumnos (
  ministerio_id uuid not null,
  zona_id       uuid not null,
  miembro_id    uuid not null references miembros(id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (ministerio_id, miembro_id),
  foreign key (zona_id, ministerio_id)
    references zonas (id, ministerio_id) on delete cascade
);

create index if not exists idx_zona_alumnos_zona on zona_alumnos (zona_id);

-- Pasar de zona es un update de `zona_id`; cambiar de ministerio no.
create or replace function public.zona_alumnos_fija_ministerio()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ministerio_id is distinct from old.ministerio_id
     or new.miembro_id is distinct from old.miembro_id then
    raise exception 'Solo se puede cambiar la zona del alumno';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_zona_alumnos_fija_ministerio on zona_alumnos;
create trigger trg_zona_alumnos_fija_ministerio
  before update on zona_alumnos
  for each row execute function public.zona_alumnos_fija_ministerio();

-- Quien sale del roster deja de ser maestro (mismo motivo que el trigger de
-- grupos de 0050: la fila del roster se conserva y la FK sola no alcanza).
create or replace function public.quitar_de_zonas_al_salir()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.activo and not new.activo then
    delete from zona_maestros
    where ministerio_id = new.ministerio_id and miembro_id = new.miembro_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_quitar_de_zonas_al_salir on ministerio_miembros;
create trigger trg_quitar_de_zonas_al_salir
  after update of activo on ministerio_miembros
  for each row execute function public.quitar_de_zonas_al_salir();


-- ===== C. Helpers de permiso =====
-- Las únicas definiciones de "maestro". La UI las consulta vía `mis_zonas()`.

-- Ministerio activo y con zonas: sin esto, apagar `tiene_zonas` o dar de baja
-- el ministerio dejaría a los maestros con acceso.
create or replace function public.ministerio_con_zonas(p_ministerio uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from ministerios m
    where m.id = p_ministerio and m.activo and m.tiene_zonas
  );
$$;

-- Maestro de alguna zona activa de este ministerio.
create or replace function public.es_maestro_en_ministerio(p_ministerio uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select ministerio_con_zonas(p_ministerio) and exists (
    select 1
    from zona_maestros zm
    join zonas z on z.id = zm.zona_id and z.activa
    join profiles p on p.miembro_id = zm.miembro_id
    where zm.ministerio_id = p_ministerio and p.id = auth.uid()
  ) and es_miembro_activo();
$$;

-- Maestro de esta zona (activa).
create or replace function public.es_maestro_de_zona(p_zona uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1
    from zona_maestros zm
    join zonas z on z.id = zm.zona_id and z.activa
    join profiles p on p.miembro_id = zm.miembro_id
    where zm.zona_id = p_zona and p.id = auth.uid()
      and ministerio_con_zonas(z.ministerio_id)
  ) and es_miembro_activo();
$$;

-- Ve las zonas del ministerio: admin, líder o cualquier maestro.
create or replace function public.puede_ver_zonas(p_ministerio uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select es_admin()
      or (ministerio_con_zonas(p_ministerio)
          and (es_lider_de_ministerio(p_ministerio) or es_maestro_en_ministerio(p_ministerio)));
$$;

-- Gestiona los alumnos y premios de una zona: admin, líder o su maestro.
create or replace function public.puede_gestionar_zona(p_zona uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select es_admin() or exists (
    select 1 from zonas z
    where z.id = p_zona
      and ministerio_con_zonas(z.ministerio_id)
      and (es_lider_de_ministerio(z.ministerio_id) or es_maestro_de_zona(z.id))
  );
$$;

revoke execute on function public.ministerio_con_zonas(uuid) from public, anon;
revoke execute on function public.es_maestro_en_ministerio(uuid) from public, anon;
revoke execute on function public.es_maestro_de_zona(uuid) from public, anon;
revoke execute on function public.puede_ver_zonas(uuid) from public, anon;
revoke execute on function public.puede_gestionar_zona(uuid) from public, anon;
grant execute on function public.ministerio_con_zonas(uuid) to authenticated;
grant execute on function public.es_maestro_en_ministerio(uuid) to authenticated;
grant execute on function public.es_maestro_de_zona(uuid) to authenticated;
grant execute on function public.puede_ver_zonas(uuid) to authenticated;
grant execute on function public.puede_gestionar_zona(uuid) to authenticated;


-- ===== D. Clases, lista y premios =====

create table if not exists clases_ministerio (
  id             uuid primary key default gen_random_uuid(),
  ministerio_id  uuid not null references ministerios(id) on delete cascade,
  fecha          date not null,
  tema           text check (length(tema) <= 200),
  material       text check (length(material) <= 50000),  -- marcas de lib/richText.ts
  registrado_por uuid references profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (ministerio_id, fecha)
);

create index if not exists idx_clases_ministerio_fecha on clases_ministerio (ministerio_id, fecha desc);

create or replace function public.clases_ministerio_toca()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.ministerio_id is distinct from old.ministerio_id then
    raise exception 'Una clase no cambia de ministerio';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_clases_ministerio_toca on clases_ministerio;
create trigger trg_clases_ministerio_toca
  before insert or update on clases_ministerio
  for each row execute function public.clases_ministerio_toca();

-- «En esta zona se tomó lista este domingo». La zona no se borra si tiene
-- historial (FK sin cascade): se da de baja con `activa = false`.
create table if not exists clase_zonas (
  clase_id   uuid not null references clases_ministerio(id) on delete cascade,
  zona_id    uuid not null references zonas(id),
  tomada_por uuid references profiles(id) on delete set null,
  tomada_en  timestamptz not null default now(),
  primary key (clase_id, zona_id)
);

create index if not exists idx_clase_zonas_zona on clase_zonas (zona_id);

create table if not exists asistencias_clase (
  clase_id   uuid not null,
  zona_id    uuid not null,
  miembro_id uuid not null references miembros(id) on delete cascade,
  presente   boolean not null default true,
  -- Un chico en una sola zona por domingo.
  primary key (clase_id, miembro_id),
  foreign key (clase_id, zona_id) references clase_zonas (clase_id, zona_id) on delete cascade
);

create index if not exists idx_asistencias_clase_zona on asistencias_clase (clase_id, zona_id);
create index if not exists idx_asistencias_clase_miembro on asistencias_clase (miembro_id);

-- Quién dio la clase en esa zona ese domingo: los maestros fijos o quien los
-- reemplazó. Integrantes del ministerio (lo valida la RPC).
create table if not exists clase_zona_maestros (
  clase_id   uuid not null,
  zona_id    uuid not null,
  miembro_id uuid not null references miembros(id) on delete cascade,
  primary key (clase_id, zona_id, miembro_id),
  foreign key (clase_id, zona_id) references clase_zonas (clase_id, zona_id) on delete cascade
);

do $$ begin
  create type premio_zona as enum ('mejor_alumno', 'mejor_companero');
exception when duplicate_object then null; end $$;

-- Premios de fin de año: uno de cada tipo por zona y año.
create table if not exists premios_zona (
  zona_id       uuid not null,
  ministerio_id uuid not null,
  anio          smallint not null check (anio between 2020 and 2100),
  tipo          premio_zona not null,
  miembro_id    uuid not null references miembros(id) on delete cascade,
  elegido_por   uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (zona_id, anio, tipo),
  foreign key (zona_id, ministerio_id) references zonas (id, ministerio_id) on delete cascade
);

-- El premiado es alumno de la zona, o lo fue ese año (tiene asistencia ahí).
create or replace function public.premios_zona_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
       select 1 from zona_alumnos a
       where a.zona_id = new.zona_id and a.miembro_id = new.miembro_id
     ) and not exists (
       select 1 from asistencias_clase ac
       join clases_ministerio c on c.id = ac.clase_id
       where ac.zona_id = new.zona_id and ac.miembro_id = new.miembro_id
         and extract(year from c.fecha) = new.anio
     ) then
    raise exception 'El premio es para un alumno de la zona';
  end if;
  new.elegido_por := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_premios_zona_valida on premios_zona;
create trigger trg_premios_zona_valida
  before insert or update on premios_zona
  for each row execute function public.premios_zona_valida();


-- ===== E. RLS =====

alter table zonas               enable row level security;
alter table zona_maestros       enable row level security;
alter table zona_alumnos        enable row level security;
alter table clases_ministerio   enable row level security;
alter table clase_zonas         enable row level security;
alter table asistencias_clase   enable row level security;
alter table clase_zona_maestros enable row level security;
alter table premios_zona        enable row level security;

-- Zonas y maestros fijos: los ven líderes y maestros; los arman los líderes.
drop policy if exists zonas_select on zonas;
create policy zonas_select on zonas for select
  using (puede_ver_zonas(ministerio_id));
drop policy if exists zonas_write on zonas;
create policy zonas_write on zonas for all
  using (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)))
  with check (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)));

drop policy if exists zonamae_select on zona_maestros;
create policy zonamae_select on zona_maestros for select
  using (puede_ver_zonas(ministerio_id));
drop policy if exists zonamae_write on zona_maestros;
create policy zonamae_write on zona_maestros for all
  using (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)))
  with check (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)));

-- Alumnos: los gestiona el maestro de la zona (o un líder). Para pasar a un
-- chico de zona hay que poder gestionar las dos: la de origen (`using`) y la
-- de destino (`with check`).
drop policy if exists zonaalu_select on zona_alumnos;
create policy zonaalu_select on zona_alumnos for select
  using (puede_ver_zonas(ministerio_id));
drop policy if exists zonaalu_insert on zona_alumnos;
create policy zonaalu_insert on zona_alumnos for insert
  with check (puede_gestionar_zona(zona_id));
drop policy if exists zonaalu_update on zona_alumnos;
create policy zonaalu_update on zona_alumnos for update
  using (puede_gestionar_zona(zona_id))
  with check (puede_gestionar_zona(zona_id));
drop policy if exists zonaalu_delete on zona_alumnos;
create policy zonaalu_delete on zona_alumnos for delete
  using (puede_gestionar_zona(zona_id));

-- Contenido del domingo: lo ven todos los que ven zonas, lo escriben los
-- líderes. Los maestros crean la fila sin tema vía `registrar_lista_zona`.
drop policy if exists clases_select on clases_ministerio;
create policy clases_select on clases_ministerio for select
  using (puede_ver_zonas(ministerio_id));
drop policy if exists clases_write on clases_ministerio;
create policy clases_write on clases_ministerio for all
  using (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)))
  with check (es_admin() or (ministerio_con_zonas(ministerio_id) and es_lider_de_ministerio(ministerio_id)));

-- Lista y maestros del día: solo lectura directa. Se escriben por la RPC.
drop policy if exists clasezona_select on clase_zonas;
create policy clasezona_select on clase_zonas for select
  using (exists (select 1 from clases_ministerio c where c.id = clase_id and puede_ver_zonas(c.ministerio_id)));

drop policy if exists asiscla_select on asistencias_clase;
create policy asiscla_select on asistencias_clase for select
  using (exists (select 1 from clases_ministerio c where c.id = clase_id and puede_ver_zonas(c.ministerio_id)));

drop policy if exists clasezonamae_select on clase_zona_maestros;
create policy clasezonamae_select on clase_zona_maestros for select
  using (exists (select 1 from clases_ministerio c where c.id = clase_id and puede_ver_zonas(c.ministerio_id)));

-- Premios: los elige el maestro de la zona o un líder.
drop policy if exists premios_select on premios_zona;
create policy premios_select on premios_zona for select
  using (puede_ver_zonas(ministerio_id));
drop policy if exists premios_write on premios_zona;
create policy premios_write on premios_zona for all
  using (puede_gestionar_zona(zona_id))
  with check (puede_gestionar_zona(zona_id));


-- ===== F. RPCs =====

-- Mis zonas como maestro: lo que la UI usa para mostrar la entrada a quien no
-- lidera el ministerio.
create or replace function public.mis_zonas()
returns table (
  zona_id         uuid,
  zona            text,
  ministerio_id   uuid,
  ministerio      text
)
language sql security definer set search_path = public stable as $$
  select z.id, z.nombre, m.id, m.nombre
  from zona_maestros zm
  join zonas z on z.id = zm.zona_id and z.activa
  join ministerios m on m.id = z.ministerio_id and m.activo and m.tiene_zonas
  join profiles p on p.miembro_id = zm.miembro_id
  where p.id = auth.uid() and es_miembro_activo()
  order by m.nombre, z.nombre;
$$;

-- Nombres para las pantallas de zonas, sin abrir la RLS del padrón (0014).
--   * Alumnos actuales, con su zona y fecha de nacimiento (la edad marca a
--     quien quedó fuera de rango).
--   * Integrantes activos del ministerio, solo nombre: para elegir maestros y
--     anotar quién dio la clase.
--   * Quienes figuran en listas o premios viejos y ya no están: para que el
--     historial no muestre asistentes sin nombre.
create or replace function public.personas_de_zonas(p_ministerio uuid)
returns table (
  miembro_id       uuid,
  nombre           text,
  apellido         text,
  fecha_nacimiento date,
  zona_id          uuid,     -- zona actual si es alumno
  es_integrante    boolean   -- integrante activo del ministerio
)
language plpgsql security definer set search_path = public stable as $$
begin
  if not puede_ver_zonas(p_ministerio) then
    raise exception 'No autorizado: no sos líder ni maestro de este ministerio';
  end if;

  return query
    with ids as (
      select a.miembro_id from zona_alumnos a where a.ministerio_id = p_ministerio
      union
      select mm.miembro_id from ministerio_miembros mm
        where mm.ministerio_id = p_ministerio and mm.activo
      union
      select ac.miembro_id from asistencias_clase ac
        join clases_ministerio c on c.id = ac.clase_id
        where c.ministerio_id = p_ministerio
      union
      select czm.miembro_id from clase_zona_maestros czm
        join clases_ministerio c on c.id = czm.clase_id
        where c.ministerio_id = p_ministerio
      union
      select pz.miembro_id from premios_zona pz where pz.ministerio_id = p_ministerio
    )
    select m.id, m.nombre, m.apellido,
           -- La fecha, solo de los alumnos: de los adultos no hace falta.
           case when a.zona_id is not null then m.fecha_nacimiento end,
           a.zona_id,
           exists (
             select 1 from ministerio_miembros mm
             where mm.ministerio_id = p_ministerio and mm.miembro_id = m.id and mm.activo
           )
    from ids
    join miembros m on m.id = ids.miembro_id
    left join zona_alumnos a on a.ministerio_id = p_ministerio and a.miembro_id = m.id
    order by m.nombre, m.apellido;
end;
$$;

-- Buscar en el padrón a un chico para sumar a la zona. Mismo puntaje que
-- `candidatos_para_ministerio` (0043), pero acotado a MENORES (o sin fecha
-- cargada): un maestro puede ser `miembro` y no tiene por qué recorrer el
-- padrón adulto. Devuelve la edad en vez del teléfono, y la zona actual si ya
-- está en otra (para pasarlo, no duplicarlo).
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

-- Crear la ficha de un chico que no está en el padrón y sumarlo a la zona.
-- Espejo de `agregar_integrante_ministerio` (0024), con la fecha de
-- nacimiento: acá sí hace falta, es lo que ubica al chico en su zona.
create or replace function public.crear_alumno_zona(
  p_zona             uuid,
  p_nombre           text,
  p_apellido         text,
  p_sexo             sexo,
  p_fecha_nacimiento date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_nombre     text := btrim(coalesce(p_nombre, ''));
  v_ministerio uuid;
  v_miembro    uuid;
begin
  if not puede_gestionar_zona(p_zona) then
    raise exception 'No autorizado: no gestionás esta zona';
  end if;
  if v_nombre = '' then
    raise exception 'El nombre es obligatorio';
  end if;
  if p_sexo is null then
    raise exception 'El sexo es obligatorio para crear la ficha';
  end if;
  if p_fecha_nacimiento is not null
     and (p_fecha_nacimiento > current_date
          or p_fecha_nacimiento <= (current_date - interval '18 years')::date) then
    raise exception 'La fecha de nacimiento no corresponde a un menor';
  end if;

  select z.ministerio_id into v_ministerio from zonas z where z.id = p_zona;

  insert into miembros (nombre, apellido, sexo, fecha_nacimiento)
  values (v_nombre, nullif(btrim(coalesce(p_apellido, '')), ''), p_sexo, p_fecha_nacimiento)
  returning id into v_miembro;

  insert into zona_alumnos (ministerio_id, zona_id, miembro_id)
  values (v_ministerio, p_zona, v_miembro);

  return v_miembro;
end;
$$;

-- Tomar (o corregir) la lista de una zona un domingo.
--   * Autoriza: admin, líder, o CUALQUIER maestro del ministerio (reemplazos).
--   * Crea la clase del día si no existe, sin tema: el contenido lo cargan los
--     líderes aparte, una vez para todas las zonas.
--   * `p_asistencias` = [{miembro_id, presente}] es el estado final de la zona:
--     quien no viene sale de esa lista. Solo se aceptan alumnos actuales de la
--     zona o quienes ya figuraban en esa lista (corregir una vieja después de
--     que el chico se pasó de zona). Un chico que ese día ya figura en OTRA
--     zona se ignora: un chico, una zona por domingo.
--   * `p_maestros`: quién dio la clase. Integrantes activos del ministerio, o
--     quien ya figuraba (si después salió del roster).
-- Mismas mecánicas de "payload final" que la edición de reuniones (0023), sin
-- ofrenda ni modalidad. No es espejo de `registrar_reunion*`.
create or replace function public.registrar_lista_zona(
  p_zona        uuid,
  p_fecha       date,
  p_asistencias jsonb,
  p_maestros    uuid[]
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
  if jsonb_typeof(coalesce(p_asistencias, '[]'::jsonb)) <> 'array' then
    raise exception 'Asistencia inválida';
  end if;

  insert into clases_ministerio (ministerio_id, fecha, registrado_por)
  values (v_ministerio, p_fecha, auth.uid())
  on conflict (ministerio_id, fecha) do nothing;
  select c.id into v_clase from clases_ministerio c
  where c.ministerio_id = v_ministerio and c.fecha = p_fecha;

  insert into clase_zonas (clase_id, zona_id, tomada_por)
  values (v_clase, p_zona, auth.uid())
  on conflict (clase_id, zona_id) do update
    set tomada_por = excluded.tomada_por, tomada_en = now();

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

revoke execute on function public.mis_zonas() from public, anon;
revoke execute on function public.personas_de_zonas(uuid) from public, anon;
revoke execute on function public.candidatos_para_zona(uuid, text) from public, anon;
revoke execute on function public.crear_alumno_zona(uuid, text, text, sexo, date) from public, anon;
revoke execute on function public.registrar_lista_zona(uuid, date, jsonb, uuid[]) from public, anon;
grant execute on function public.mis_zonas() to authenticated;
grant execute on function public.personas_de_zonas(uuid) to authenticated;
grant execute on function public.candidatos_para_zona(uuid, text) to authenticated;
grant execute on function public.crear_alumno_zona(uuid, text, text, sexo, date) to authenticated;
grant execute on function public.registrar_lista_zona(uuid, date, jsonb, uuid[]) to authenticated;
