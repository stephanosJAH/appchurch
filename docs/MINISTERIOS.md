# Ministerios — modelo y decisiones

> Documento de referencia. Fija qué es un **ministerio**, por qué no se modela
> como un `discipulado` ni reusa su tabla de reuniones, y en qué orden se
> construye. Estado: creado 2026-08-19; **fases A, B y C implementadas
> 2026-08-30** (`0024`-`0026` + cliente). La D (push) sigue fuera de alcance.
> Lo que se desvió del diseño de acá está anotado en
> [Qué se construyó](#qué-se-construyó).
> Relacionado: [`ROLES-Y-PERMISOS.md`](./ROLES-Y-PERMISOS.md),
> [`ACTIVIDADES-Y-EVENTOS.md`](./ACTIVIDADES-Y-EVENTOS.md) (diferidos #5 y #8),
> [`PLAN-RED-IGLESIA.md`](./PLAN-RED-IGLESIA.md) (anuncios, Fase 5).

## Qué es

Un **área o departamento** de la iglesia: jóvenes, adolescentes, acción social,
alabanza. Tiene **varios líderes —todos con las mismas atribuciones—**, gente
que **participa**, se junta y
**registra esas reuniones** (con asistencia y, a veces, ofrenda), y necesita
**avisarle cosas a su gente**.

Es la cuarta "cosa" del dominio, junto a `discipulados`, `actividades` y
`eventos`. No reemplaza a ninguna.

## Por qué no es un `discipulado` con un `tipo`

Sería tentador: mismo roster, mismo líder, mismas reuniones. Se descarta porque
la tabla `discipulados` está construida alrededor de supuestos que un ministerio
no cumple:

- `dia_semana`, `hora_inicio` y `sexo` son **`not null`**. Acción social no tiene
  día fijo; un ministerio no es "de varones" o "de mujeres".
- El líder es **1:1** (`discipulados_discipulador_unico`, `0005`). Quien lidera
  jóvenes puede además tener su propio discipulado, y un ministerio suele tener
  líder + colíder.
- Aflojar esas columnas rompe a todos los consumidores que hoy hacen
  `DIAS_SEMANA[d.dia_semana]` sin preguntar (inicio, calendario, `MiGrupo`), y
  metería ministerios dentro de `mi_grupo()` sin quererlo.

El vocabulario tampoco sobrevive: "discipulador", "discípulos", "Mi grupo".

## Por qué tampoco reusa la tabla `reuniones`

**Decisión de producto (2026-08-19): la contabilidad va separada en la base.**
Las ofrendas de ministerio no comparten tabla con las de discipulado.

La alternativa evaluada era una `reuniones` polimórfica (`discipulado_id` /
`ministerio_id` con un `check` de arco exclusivo), que habría dado el desglose
por origen gratis y una sola implementación del RPC. Se eligió la separación
física: son dos libros distintos y no se mezclan por accidente.

**Lo que cuesta y cómo se acota**: `asistencias` cuelga de `reuniones`, así que
separar una obliga a separar la otra, y con ella el RPC transaccional — que no es
trivial (upsert idempotente de `0003` + diff de asistencias al editar de `0023`).

- El **SQL se duplica**, y las dos funciones quedan marcadas como espejo en su
  cabecera: **una corrección en una va sí o sí en la otra**.
- La **UI no se duplica**: el formulario (`app/reunion/nueva.tsx`) y el detalle
  (`app/reunion/[id].tsx`) son los mismos campos, así que se comparten y
  ramifican por un parámetro `origen`; lo único que cambia es qué hook de
  mutación se llama.

## Modelo de datos

### `0024_ministerios.sql` — identidad, líderes y roster

```sql
create table ministerios (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  descripcion text,                       -- admite marcas (lib/richText.ts)
  icono       text,                       -- nombre de ionicon, para la UI
  activo      boolean not null default true,
  motivo_baja text,
  fecha_baja  timestamptz,
  created_at  timestamptz default now()
);
-- Un solo "Jóvenes". Incluye a los inactivos a propósito: si el ministerio
-- volvió, se reactiva, no se crea al lado (mismo criterio que el padrón, 0022).
create unique index ministerios_nombre_unico on ministerios (lower(nombre));

-- Líderes. Tabla y no columna porque un ministerio tiene VARIOS, y todos son
-- equivalentes: no hay "líder principal". Por eso tampoco hay una columna que
-- los ordene ni los distinga — cualquier jerarquía entre ellos vive fuera de
-- la app. Una persona puede liderar más de un ministerio (al revés que
-- discipulados, 0005).
-- Apunta a `profiles` y no a `miembros` porque es una cuestión de permisos:
-- lo que autoriza es la cuenta, no la ficha del padrón.
create table ministerio_lideres (
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  profile_id    uuid not null references profiles(id)    on delete cascade,
  created_at    timestamptz default now(),
  primary key (ministerio_id, profile_id)
);

-- Roster. Espejo de `participaciones`: va contra el PADRÓN, no contra las
-- cuentas — hay gente que participa del ministerio y no tiene login.
create table ministerio_miembros (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid not null references ministerios(id) on delete cascade,
  miembro_id    uuid not null references miembros(id)    on delete cascade,
  activo        boolean not null default true,
  fecha_inicio  date default current_date,
  created_at    timestamptz default now(),
  unique (ministerio_id, miembro_id)
);
```

### `0025_reuniones_ministerio.sql` — reuniones, asistencia y ofrenda

```sql
create table reuniones_ministerio (
  id              uuid primary key default gen_random_uuid(),
  ministerio_id   uuid not null references ministerios(id) on delete cascade,
  fecha           date not null,
  tema            text,
  modalidad_usada modalidad,
  ofrenda_total   numeric(12,2) default 0,
  notas           text,
  registrado_por  uuid references profiles(id),
  created_at      timestamptz default now(),
  unique (ministerio_id, fecha)
);

create table asistencias_ministerio (
  id         uuid primary key default gen_random_uuid(),
  reunion_id uuid not null references reuniones_ministerio(id) on delete cascade,
  miembro_id uuid not null references miembros(id) on delete cascade,
  presente   boolean not null default true,
  modalidad  modalidad,
  unique (reunion_id, miembro_id)
);
```

**Fuera a propósito**: `material_url`. El bucket `materiales` todavía no lo usa
ninguna pantalla, ni siquiera en discipulados; se suma cuando haga falta de
verdad.

### `0026_anuncios.sql` — el "mensaje" a los integrantes

Esto es la tabla `anuncios` que `PLAN-RED-IGLESIA.md` dejó en Fase 5, adelantada
con una columna de alcance. Sirve para las dos cosas de una vez.

```sql
create table anuncios (
  id            uuid primary key default gen_random_uuid(),
  ministerio_id uuid references ministerios(id) on delete cascade, -- null = toda la iglesia
  titulo        text not null,
  cuerpo        text not null,          -- admite marcas (lib/richText.ts)
  autor_id      uuid references profiles(id),
  fijado        boolean not null default false,
  vence_el      date,                   -- opcional: se cae solo del feed
  created_at    timestamptz default now()
);

-- Badge de no leídos sin tabla de lecturas: una marca de agua por cuenta.
-- El cliente la escribe solo (prof_update_self de 0002 ya lo permite; el
-- trigger no_autoescalar_rol solo mira `rol`), no hace falta RPC.
alter table profiles add column anuncios_leidos_hasta timestamptz;
```

**`0038`** le suma al anuncio un `tipo` (información, atención, recordatorio,
urgente, cambio, oración, celebración — define ícono y color, mapa en
`lib/anuncios.ts`) y una `audiencia` para los de ministerio: `integrantes`
(participantes + líderes, lo de siempre) o `lideres` (solo los líderes). El corte
de la audiencia es de lectura —`anun_select` y `anuncios_visibles`—, así que el
badge tampoco se lo cuenta a un participante. También le da al ministerio un
día/hora de reunión **opcional e informativo** (`dia_semana`, `hora_inicio`): el
compositor lo usa para proponer que el anuncio venza el día de la próxima
reunión. No genera ocurrencias en el calendario.

## Autorización

Sigue el principio de siempre: **el poder viene de la asignación, no del rol**.
Estar en `ministerio_lideres` es lo que habilita, exactamente como
`discipulados.discipulador_id`. Un líder de ministerio **no necesita ser
`obrero`** — puede ser `miembro` y liderar.

### Varios líderes, todos iguales

`es_lider_de_ministerio()` es **pertenencia a un conjunto**, no una comparación
contra un único dueño. De ahí sale, sin lógica extra, que **todo lo que puede
hacer un líder lo pueden hacer todos**: registrar una reunión, **editar una que
cargó otro**, sumar o sacar integrantes, publicar anuncios, corregir la
descripción.

Es la diferencia de fondo con `discipulados`, donde `discipulador_id` es una
columna y el permiso es una igualdad (`= auth.uid()`). Ninguna de las funciones
de ministerio debe filtrar por "quien lo creó": si aparece un
`registrado_por = auth.uid()` en una condición de permiso, está mal.

Lo que sí se conserva es **quién hizo cada cosa**, como dato y no como candado:
`reuniones_ministerio.registrado_por` y `anuncios.autor_id` guardan al autor
original y **no se pisan cuando otro líder edita** — misma decisión que tomó
`0023` para las reuniones de discipulado.

> **Consecuencia práctica del `unique (ministerio_id, fecha)`**: si dos líderes
> cargan la misma fecha, el segundo no crea una reunión duplicada — el upsert
> del alta corrige la que ya estaba. Es el comportamiento deseado (una reunión
> por día), pero conviene que la pantalla avise que esa fecha ya tenía algo
> cargado en vez de pisarla en silencio.

### Helpers nuevos (mismo patrón `security definer` que `es_discipulador_de`)

```sql
es_lider_de_ministerio(p_ministerio uuid)   -- auth.uid() ∈ ministerio_lideres
participo_del_ministerio(p_ministerio uuid) -- auth.uid() → profiles.miembro_id
                                            --            → ministerio_miembros activo
```

### Matriz

La columna dice **cualquier líder** a propósito: no hay una columna para el que
lo creó y otra para los demás.

| Recurso | `miembro` | Participante | Cualquier líder | `admin` |
|---|:---:|:---:|:---:|:---:|
| Ver que el ministerio existe | ✓ | ✓ | ✓ | ✓ |
| Ver quiénes lo lideran | ✓ | ✓ | ✓ | ✓ |
| Ver el roster | ✗ | ✗ | ✓ | ✓ |
| Crear ministerio | ✗ | ✗ | ✗ | ✓ |
| Sumar/quitar líderes | ✗ | ✗ | ✗² | ✓ |
| Editar nombre y descripción | ✗ | ✗ | ✓ | ✓ |
| Sumar/quitar integrantes | ✗ | ✗ | ✓ | ✓ |
| Ver / gestionar grupos de trabajo e inventario (`0050`) | ✗ | ✗ | ✓ | ✓ |
| Registrar reuniones + ofrenda | ✗ | ✗ | ✓ | ✓ |
| **Editar una reunión o anuncio de otro líder** | ✗ | ✗ | **✓** | ✓ |
| Ver el historial de reuniones | ✗ | ✓¹ | ✓ | ✓ |
| Publicar anuncios del ministerio | ✗ | ✗ | ✓ | ✓ |
| Leer anuncios del ministerio | ✗ | ✓ | ✓ | ✓ |
| Leer anuncios generales | ✓ | ✓ | ✓ | ✓ |
| Crear/editar actividades y eventos del ministerio (`0044`) | ✗ | ✗ | ✓ | ✓ |
| Borrar un evento del ministerio / una actividad | ✗ | ✗ | ✓ / ✗³ | ✓ |
| Ver actividades y eventos del ministerio "para la iglesia" | ✓ | ✓ | ✓ | ✓ |
| Ver los "solo integrantes" | ✗ | ✓ | ✓ | ✓ |

> ¹ Fecha, tema y presentes — **sin ofrenda ni notas**, igual que
> `reuniones_de_mi_grupo()` (`0019`). El corte va en el `returns table` del RPC,
> no en la UI.
> ³ La actividad la da de baja con `activa = false`; borrarla es del admin.
> ² Único punto donde los líderes **no** son autosuficientes: quién lidera lo
> decide el admin, igual que en `discipulados`. Es la decisión abierta #6 de
> abajo; si se abre, es cambiar un `es_admin()` por un `or
> es_lider_de_ministerio()` en la policy de `ministerio_lideres`.

## RPCs

| RPC | Para qué | Espejo de |
|---|---|---|
| `registrar_reunion_ministerio(...)` | Alta y edición transaccional (reunión + asistencias + ofrenda). `p_reunion_id` null = alta con upsert por `(ministerio_id, fecha)`; con uuid = edición, validando contra el ministerio **guardado en la reunión**. | `registrar_reunion` (`0003`+`0023`) |
| `mis_ministerios()` | Los ministerios donde participo o lidero, con flag `soy_lider`. Un participante no puede leer `ministerio_miembros`, así que "cuáles son los míos" no se resuelve desde el cliente. | `mi_grupo()` (`0019`) |
| `reuniones_de_mi_ministerio(id)` | Historial visto por un participante: fecha, tema y presentes. Exige participación activa. | `reuniones_de_mi_grupo()` (`0019`) |
| `integrantes_de_mi_ministerio(id)` | Roster para el líder: `miembro_id`, nombre, apellido y teléfono **según `mostrar_contacto`**. Incluye adolescentes desde los 13 años (0059). Sin email ni notas. | el corte de `directorio` (`0014`+`0020`) |
| `candidatos_para_ministerio(id, texto)` | Buscar en el padrón a quién sumar, sin abrir la RLS de `miembros`. Similitud `pg_trgm`, teléfono enmascarado, excluye a los que ya están en el roster. | `candidatos_para_perfil` (`0018`) |
| `agregar_integrante_ministerio(...)` | Crear una ficha nueva del padrón **y** sumarla al roster, para el que todavía no existe. | `agregar_discipulo` (`0003`) |

> **Por qué los dos últimos son RPC y no un `insert` directo**: desde `0014` la
> RLS de `miembros` no deja leer el padrón salvo a admin o al discipulador de esa
> persona, y `miembros_insert` exige `es_admin() or es_obrero()`. Un líder de
> jóvenes que sea `miembro` no puede ni buscar ni crear. Y `directorio` **no
> sirve** como reemplazo: desde `0017` excluye a los menores de 18 — justo la
> población de adolescentes y jóvenes.
>
> Sumar a alguien que **ya está** en el padrón sí es un `insert` directo sobre
> `ministerio_miembros`: la policy del roster ya autoriza al líder.

## Superficie en la app

- **Tab "Mi grupo" → hub de pertenencia** (`app/(tabs)/discipulado.tsx`): pasa a
  mostrar "Mi discipulado" y "Mis ministerios". **No se agrega un sexto tab**: la
  barra ya tiene cinco.
- `app/ministerio/[id].tsx` — detalle: descripción, líderes, integrantes,
  historial y anuncios. Para el líder, los accesos de gestión. Una sola pantalla
  para tres audiencias (cualquier miembro / participante / líder), y el corte lo
  da `soy_lider`, no el rol.
- `app/ministerio/editar.tsx` — alta/edición. Admin crea, asigna líderes y da de
  baja; el líder edita nombre, ícono, descripción y la foto del ministerio
  (`imagen_url`, bucket `adjuntos/ministerios/<id>/`, 0033). La foto va en el
  cuadrado sobre el nombre del detalle, no de fondo: la portada es siempre la
  acuarela. Sin foto, el cuadrado muestra la inicial.
- `app/ministerio/integrantes.tsx` — gestión del roster: buscar en el padrón,
  crear la ficha de quien no está, dar de baja.
- `app/admin/ministerios.tsx` — ABM, espejo de `admin/discipulados.tsx`. Los
  dados de baja se reactivan desde la misma pantalla (a diferencia de
  discipulados, que tienen `admin/bajas.tsx`): son pocos.
- `app/reunion/nueva.tsx` y `app/reunion/[id].tsx` — **se comparten**, con un
  parámetro `origen` (`discipulado` | `ministerio`) que decide qué hook usar.
- `app/ofrendas.tsx` — mismo parámetro `origen`: dos entradas en Perfil, dos
  libros, un solo componente.
- `app/anuncios.tsx` (lista + compositor) + `components/AnunciosFeed.tsx` (la
  sección del feed de Inicio) + el badge de no leídos en la campana del `AppBar`.
  Abrir `app/anuncios.tsx` corre la marca de agua y apaga el badge.
- `lib/queries/ministerios.ts` y `lib/queries/anuncios.ts` — convención de
  siempre (`<entidad>Keys`, hooks de query y mutación, `invalidateQueries`
  explícito con `refetchType: "all"`).
- **`lib/auth.tsx` no alcanza para gatear la UI**: hoy todo se decide con
  `esObrero`, y un líder de ministerio puede ser `miembro`. Va un hook
  `useMisMinisterios()` (sobre `mis_ministerios()`), y las pantallas preguntan
  por ese resultado, no por el rol.

## Notificaciones push — fuera de alcance por ahora

**Decisión (2026-08-19): el aviso es in-app** (feed + badge). Funciona hoy en
Expo Go 54, sin dependencias nuevas.

El push real al celular con la app cerrada necesita: salir de Expo Go a un
development/preview build (el perfil `preview` de `eas.json` ya existe),
`expo-notifications`, una tabla de tokens por dispositivo y una Edge Function que
le pegue al servicio de Expo cuando entra un `anuncio`. Es una tanda propia, y el
modelo de datos de acá no cambia cuando se haga: se le cuelga encima.

## Fases

| Fase | Qué entra | Deja usable | Estado |
|---|---|---|---|
| **A** | `0024` + `lib/queries/ministerios.ts` + ABM admin + roster + detalle + hub en el tab | Los ministerios existen, tienen líder y gente | ✅ |
| **B** | `0025` + RPC + `origen` en el formulario de reunión y en ofrendas | El líder registra reuniones con asistencia y ofrenda | ✅ |
| **C** | `0026` + pantalla de anuncios + badge + sección en Inicio | El líder le avisa a su gente (y el admin, a toda la iglesia) | ✅ |
| **D** | *(opcional)* push con development build | El aviso llega con la app cerrada | ❌ fuera de alcance |

## Qué se construyó

Todo lo de las fases A-C, con estas **desviaciones respecto del diseño de arriba**
—todas por la misma razón: la RLS de `profiles` y de `miembros` esconde nombres
que la pantalla necesita mostrar—:

| Pieza | Por qué no estaba en el diseño |
|---|---|
| Vista **`ministerios_lideres`** (`0024`) | `ministerio_lideres` guarda `profile_id`, y `prof_select` (`0002`) solo deja leer el perfil propio: sin la vista, "ver quiénes lo lideran" mostraba uuids. Mismo patrón `security_invoker = false` que `directorio` (`0014`), exponiendo solo el nombre |
| RPC **`anuncios_visibles(incluir_vencidos)`** (`0026`) | Mismo problema con `anuncios.autor_id`: cada anuncio quedaba firmado con un uuid. Resuelve además el alcance y el vencimiento en una consulta. El **filtro de vencidos vive en el RPC y no en la policy** a propósito: quien gestiona necesita ver y borrar un anuncio ya caído |
| `integrantes_de_mi_ministerio` devuelve **`activo`** y también a los dados de baja | Las asistencias de una reunión vieja apuntan a gente que ya no está en el roster. Sin ellos, el historial y el formulario de edición mostrarían asistentes sin nombre. La UI filtra por `activo` para la lista de gestión y usa el conjunto completo para resolver nombres |
| `candidatos_para_ministerio` exige **2 caracteres** | Sin mínimo, la RPC era un volcado paginado del padrón completo para cualquier líder |
| Trigger **`trg_solo_admin_baja_ministerio`** | La RLS es por fila y no distingue columnas: sin el trigger, el `update` del líder sobre su ministerio le habría dejado tocar `activo` (mismo patrón que `solo_admin_da_de_baja`, `0022`) |
| Trigger **`trg_anuncios_conserva_autor`** | "El autor no se pisa cuando otro líder edita" pasa de ser una convención del cliente a una garantía de la base |
| `agregar_integrante_ministerio` **sin `email` ni `fecha_nacimiento`** | El líder no ve esas columnas en `integrantes_de_mi_ministerio`, así que tampoco las carga. Las completa después el admin, el discipulador de esa persona, o ella misma |
| Pantalla **`app/ministerio/integrantes.tsx`** | El diseño mencionaba el roster dentro del detalle. Buscar en el padrón + crear ficha + dar de baja es un formulario propio; el detalle muestra la lista y linkea acá |
| Aviso de **fecha ya ocupada** en el formulario de reunión | Es la "consecuencia práctica del `unique (ministerio_id, fecha)`" anotada arriba. Como el formulario se comparte, el aviso quedó para los dos orígenes: el `unique` de `reuniones` es el mismo |

**Ajustes de `0043`**: un ministerio dado de baja deja de dar permisos (los dos
helpers exigen `ministerios.activo`; los líderes se conservan para que reactivarlo
lo devuelva igual). `candidatos_para_ministerio` filtra por umbral, espejo del
puntaje de `0028`, y la pantalla de integrantes ofrece crear la ficha solo cuando
la búsqueda no encontró a nadie. `integrantes_de_mi_ministerio` devuelve
`miembro_activo` para marcar a quien fue dado de baja de la iglesia.

**Cómo se gatea la UI**: `useMisMinisterios()` (sobre `mis_ministerios()`) y su
derivado `useSoyLiderDe(id)`. **Ninguna pantalla de ministerios pregunta por
`esObrero`** — un líder puede ser `miembro`. En Perfil, el bloque "Resumen
mensual" pasó a mostrarse con `esObrero || gestionaMinisterios`, y cada tarjeta
aparece según lo que la persona realmente administra.

## Grupos de trabajo e inventario (`0050`, UPA-5)

**Grupos de trabajo** (`ministerio_grupos` + `ministerio_grupo_integrantes`):
divisiones internas del roster —«Sonido», «Voces» en Alabanza—. Concepto
**general de los ministerios**. Las zonas de junior se pensaron encima de esto,
pero terminaron en tablas propias (`0052`, ver abajo).

- Integrantes y responsables en una sola tabla, con `responsable boolean`. Ser
  responsable **no da permisos**.
- Una persona puede estar en varios grupos.
- Solo entran integrantes del ministerio: FK compuesta contra
  `ministerio_miembros (ministerio_id, miembro_id)`. Quien sale del roster sale
  de sus grupos (trigger `trg_quitar_de_grupos_al_salir`).
- Se guardan con la lista completa en una transacción
  (`guardar_grupo_ministerio`, **security invoker**: autoriza la RLS).
- Borrar un grupo es delete real porque no tiene historial.

**Inventario** (`ministerio_inventario`): nombre, cantidad, estado (`bueno` /
`a_reparar` / `baja`), ubicación y notas. Sin préstamos ni fotos (decisión de
producto). Lo roto o donado pasa a `baja` en vez de borrarse.

**Permisos**: los del roster. Cualquier líder o el admin, para todo; los
integrantes no ven ni grupos ni inventario (coherente con la decisión diferida
#2). UI: `app/ministerio/grupos.tsx`, `grupo.tsx`, `inventario.tsx` e
`item.tsx`, con acceso desde la solapa Inicio del detalle.

## Zonas de junior (`0052`, UPA-7)

Un ministerio con `tiene_zonas` (lo marca un admin, trigger como
`publica_predicas`) se divide en **zonas**: las clases de los chicos por edad,
todas el domingo a la mañana, a la vez y con el mismo contenido.

**Por qué no son grupos de trabajo** (decisión de producto, 2026-12-28): los
**alumnos no son integrantes** del ministerio (el roster es la gente que sirve;
meterlos ahí los sumaba a la grilla de reuniones y a los anuncios), un alumno
está en **una sola zona**, y el maestro **tiene permisos** sobre su zona.

| Tabla | Qué guarda |
|---|---|
| `zonas` | Nombre, rango de edad **informativo** (`edad_desde`/`edad_hasta`), `activa` (baja lógica) |
| `zona_maestros` | Maestros **por año** (`anio`, `0053`); FK compuesta contra el roster. Quien sale del roster deja de ser maestro del año en curso y los siguientes (trigger) |
| `zona_alumnos` | Fichas del padrón; `primary key (ministerio_id, miembro_id)` = una zona por ministerio. Baja = delete |
| `reuniones_ministerio` | **El domingo es la reunión del ministerio** (la de maestros antes de la clase): su `tema` y `contenido` son lo que dan todas las zonas; `notas` es interno (`0063`). `ofrenda_zonas` (`0055`) suma lo de las zonas |
| `clase_zonas` | «Se tomó lista en esta zona para esta reunión» (`reunion_id`), con la **ofrenda de esa zona** (null = no se cargó). De ahí cuelgan `asistencias_clase` y `clase_zona_maestros` (quién dio la clase) |
| `premios_zona` | Mejor alumno y mejor compañero, uno de cada uno por zona y año |

**Maestros por año** (`0053`): los maestros cambian cada año y se eligen en
febrero. El **ciclo** va de febrero a enero (`ciclo_de(fecha)`, `cicloDe` en la
app): enero todavía es del año anterior, así nadie queda sin permisos entre el
fin de año y la elección. Solo el ciclo en curso da permisos; un líder puede
cargar los del siguiente por adelantado, y repetir los del año anterior con un
botón. Los premios también se cuentan por ciclo.

**Permisos** (helpers `puede_ver_zonas`, `puede_gestionar_zona`,
`es_maestro_en_ministerio`, `es_maestro_de_zona`; todos exigen el ministerio
activo y con zonas):

- **Líderes de Junior**: asignan titulares, autorizan y revocan reemplazos desde
  Zonas → Historial de domingos → reunión de hoy, trasladan alumnos y corrigen el historial.
- **Titulares**: gestionan alumnos y premios del ciclo de sus zonas. Pueden leer
  sus listas anteriores y cargar asistencia y ofrenda de hoy.
- **Reemplazantes**: integrantes activos con cuenta vinculada. Una fila de
  `zona_reemplazos` concede acceso a la lista de una zona y reunión de hoy
  sin habilitar traslados, altas, bajas, premios ni cambios de titulares. No se
  expone la fecha de nacimiento de los alumnos de la cobertura.
- **Vigencia** (0056, UPA-30): hasta revocación o medianoche de Buenos Aires.
  La jornada se define por fecha hasta incorporar el cierre explícito (UPA-35).
  `accesos_zonas()` distingue titulares de reemplazos por `reunion_id`.
  `clase_zona_maestros` registra quién dio clase y no concede permisos.

**El domingo** (`0055`, decisión de producto del 2026-12-28): antes de la
clase los maestros se reúnen, tratan el tema y cómo lo da cada zona, y se toma
lista. Esa es una **reunión del ministerio** como cualquier otra: la registra
un líder con `reunion/nueva.tsx` (`registrar_reunion_zonas`, que envuelve a
`registrar_reunion_ministerio`), y su tema y contenido son los de todas las zonas. **Recién con
la reunión creada** cada zona toma su lista para ella (`registrar_lista_zona`,
que exige la reunión del mismo ministerio). El payload es el estado final **de
esa zona**, así las listas simultáneas no se pisan; mismas mecánicas que
`0023`, pero **no es espejo** de `registrar_reunion*`. `0052` tenía una tabla
propia de clases (`clases_ministerio`); se eliminó en `0055`. Los maestros no
leen `reuniones_ministerio` (RLS de `0032`): el tema y el contenido les llegan por
`reuniones_de_zonas()`, sin la ofrenda ni las notas internas.

**Contenido y notas internas** (`0063`, UPA-34): quién ve cada campo. El
formulario lo indica debajo de cada uno.

| Campo | Lo ven |
|---|---|
| `reuniones_ministerio.tema` | Todos los integrantes del ministerio |
| `reuniones_ministerio.contenido` | Maestros de todas las zonas, el reemplazo de hoy, líderes y administración |
| `reuniones_ministerio.notas` | Líderes del ministerio y administración |
| `clase_zonas.notas` | Titulares de esa zona, su reemplazo ese día y líderes de Junior |

Antes de `0063` los maestros recibían `notas`. **Esas notas no se copiaron a
`contenido`**: quedan internas hasta que un líder edite la reunión, las revise
y use «Pasar a contenido». `supabase/tests/upa34.mjs` recorre como maestro,
reemplazo e integrante las RPC y tablas que devuelven alumnos o notas.

**Ofrenda** (`0054`, `0055`): cada zona junta la suya y **se suma a la de la reunión** (`0054` la dejaba como libro aparte; `0055` la suma). Un solo
monto por zona (sin desglose presencial/virtual), cargado al tomar lista. Un
trigger mantiene `reuniones_ministerio.ofrenda_zonas` y `ofrenda_total =
presencial + virtual + zonas` (el check de `0036` se amplió). Presencial y
virtual quedan como lo que cargó el líder en la reunión. Así junior aparece con
su total en `ofrendas.tsx`, los resúmenes y el detalle de la reunión, sin tocar
los lectores. `registrar_reunion` y `registrar_reunion_ministerio` siguen
siendo espejos: lo que diverge es la tabla, no el RPC.

**Cambio de zona**: a mano. La app marca a quien quedó fuera del rango de su
zona y un líder de Junior lo pasa. La última baja se conserva hasta la reinscripción para que una baja y alta en otra zona también requieran autorización. La
asistencia vieja queda en la zona donde se tomó.

**Privacidad y marca Junior** (0059). Solo los líderes asignados a ese
ministerio pueden ver Alumnos completo. Ser administrador no otorga esa
asignación. Un titular sigue viendo su zona y un reemplazante su clase de hoy.

- Antes del cumpleaños 13 (hora de Buenos Aires), la ficha queda fuera de
  Miembros, búsquedas generales y listados de asistencia ajenos a Junior.
- En Miembros, administración puede marcar Junior durante el alta o en una
  ficha sin fecha. La marca se guarda en la misma transacción. Un líder
  elige la zona en Alumnos → Sin zona. La inscripción sustituye a la marca.
- Sin fecha, también queda protegida una inscripción previa o una baja.
  Cuando hay fecha rige la edad. Cumplir 13 no cambia la zona.
- Los menores anteriores sin inscripción ni destino se muestran en Sin zona
  cuando existe un único ministerio activo con zonas. Con varios, se requiere
  buscarlos desde la zona de destino para no publicar la lista en todos.

**Nómina de cada lista** (`0061`, UPA-31): la lista se arma con quienes estaban
inscriptos en la zona **el día de la reunión** (`nomina_zona`, sobre
`zona_inscripciones`), más quien ya figuraba en ella. Un alta posterior no
genera ausencias y quien se fue sigue apareciendo en sus clases. El día de un
traslado cuenta la zona nueva, salvo que la anterior ya le haya tomado lista.
Si alguien ya figura en otra zona en esa reunión, la app lo avisa y
`registrar_lista_zona` rechaza el guardado completo: nunca descarta en silencio.

**Registro de clase** (`0062`): `lista.tsx` guarda la asistencia, quién dio la
clase, la ofrenda y las **notas de esa zona** (`clase_zonas.notas`) con
`registrar_clase_zona`, que envuelve a `registrar_lista_zona` en la misma
transacción. Son distintas de las notas de la reunión, que valen para todas las
zonas y escribe un líder. Las leen los mismos que la lista (`lee_lista_zona`):
líderes de Junior, titulares de la zona y el reemplazo de ese día. Un maestro
consulta las anteriores desde Historial. Los datos de salud o de la familia van
en la ficha del alumno, que el reemplazo no ve.

**Ficha del alumno** (`0057`, UPA-36): `alumno.tsx` muestra edad, cumpleaños,
antigüedad, última asistencia, asistencia del ciclo, historial de zonas y
premios (`ficha_alumno_zona`). Solapas: Ficha, Gustos, Alergias y Responsables;
si hay alergias o cuidados, un aviso en el encabezado se ve en todas.

- **Editar alumno** (0058) cambia nombre, apellido, sexo y fecha de nacimiento
  en la ficha existente del padrón. Solo líderes de Junior, para
  alumnos inscriptos en esa zona. Las fichas vinculadas a cuentas requieren
  un líder de Junior que además sea administrador. Las RPC `datos_alumno_edicion` y `editar_alumno_zona`
  comprueban la inscripción tanto al abrir como al guardar.
- `zona_inscripciones` guarda el período en cada zona (ingreso, traslado, baja,
  reingreso), mantenido por trigger sobre `zona_alumnos` y sin acceso por API. La
  asistencia cuenta solo clases con lista dentro de esos períodos. Los traslados
  anteriores a `0057` no quedaron registrados.
- `alumno_contactos` (responsable, emergencia, autorizado a retirar) y
  `alumno_cuidados` (alergias y cuidados) son **datos reservados**: solo
  líderes de Junior y el maestro titular de la zona actual (`puede_ver_ficha_alumno`). Un
  reemplazo no los ve. Nunca sumarlos a `personas_de_zonas` ni a un listado.
- Sin fila en `alumno_cuidados` significa «sin cargar»; con los campos en null,
  que la familia informó que no hay.
- `alumno_imagen` (`0064`) registra si la familia autoriza a sacarle fotos y
  videos y a publicarlos en redes. Mismos lectores y editores que los cuidados.
  **Sin fila = no autorizado**. Guarda el último cambio (quién y cuándo), no un
  historial. La app no guarda ni publica esas fotos.
- `alumno_gustos` (`0065`): hobbies y actividades que le gustan, texto libre.
  Mismos lectores y editores que los cuidados. Sin fila o null = sin cargar.
- Tras la baja nadie los lee; se conservan por si el alumno se reinscribe.

UI: `app/ministerio/zonas.tsx` (lista), `zona.tsx` (alumnos, premios),
`zona-editar.tsx`, `alumnos.tsx`, `alumno.tsx`, `alumno-editar.tsx`, `alumno-contacto.tsx`, `alumno-cuidados.tsx`, `alumno-gustos.tsx`, `alumno-nuevo.tsx`, `lista.tsx`,
`clases.tsx`, `clase.tsx`, `premio.tsx`; hooks en `lib/queries/zonas.ts`.
Entrada desde la solapa Inicio del ministerio: «Zonas» y «Alumnos» para líderes y «Tu
clase» (`mi-clase.tsx`) para un maestro que no lidera.

**La clase de hoy** (UPA-33): `mi-clase.tsx` muestra la zona propia o cubierta y la
reunión de la fecha actual (Buenos Aires), con contenido, asistencia y ofrenda;
alumnos y alta, solo al titular. Sin reunión de hoy, avisa que un líder tiene
que registrarla. `lista.tsx` sin `reunionId` abre solo la de hoy, también para
el líder. Las fechas pasadas se abren desde Historial (`clases.tsx`): el maestro
consulta y el líder corrige.

## Decisiones diferidas

1. ~~**Ministerios en el calendario.**~~ ✅ Resuelto en `0044`: `actividades` y
   `eventos` suman `ministerio_id` + `audiencia` (`iglesia` / `integrantes`), y
   cualquier líder gestiona los de su ministerio. Ver "Alcance" en
   [`ACTIVIDADES-Y-EVENTOS.md`](./ACTIVIDADES-Y-EVENTOS.md).
2. **¿El participante ve el roster?** Hoy no: solo ve a los presentes de cada
   reunión, igual que en su discipulado. Si se abre, es una columna de
   visibilidad por ministerio, no un permiso global.
3. **Autoinscripción.** Hoy al roster lo maneja el líder o el admin. Que alguien
   pida sumarse desde la app es una feature aparte (necesita estado de solicitud
   y quién la aprueba).
4. **Ofrenda con destino.** `ofrenda_total` es un número suelto, como en
   discipulados. Si un ministerio necesita separar "para el campamento" de "para
   la obra", es una columna `destino` o una tabla de rubros — no un ministerio
   nuevo.
5. **Baja de un integrante.** `ministerio_miembros.activo` está previsto pero no
   hay UI para el motivo de la baja, a diferencia de `discipulados` (`0006`).
6. **¿Un líder puede sumar colíderes?** Hoy no: los líderes son iguales entre sí
   en todo lo operativo, pero quién entra a ese conjunto lo decide el admin. Es
   la única forma de que un líder no se convierta en administrador de hecho de
   su área, sumando cuentas sin que nadie más se entere. Si en la práctica pesa
   más la autonomía del ministerio que ese control, se abre la policy — pero
   entonces conviene que el alta de un colíder quede registrada (quién lo sumó
   y cuándo; `ministerio_lideres` ya tiene `created_at`, faltaría `agregado_por`).
