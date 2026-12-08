# Actividades vs. Eventos — modelo y decisiones

> Documento de referencia. Fija la distinción entre **actividad** (recurrente) y
> **evento** (único) y anota las decisiones aún pendientes.
> Estado: creado 2026-07-13.

## La distinción

| | **Actividad** | **Evento** |
|---|---|---|
| Qué es | Reunión **recurrente semanal** | Reunión/actividad **única** |
| Cuándo | Uno o más días de la semana + horario fijo | Fecha concreta, con inicio y fin |
| Vigencia | Indefinida, hasta marcarse **inactiva** | Hasta que pasa su `fecha_fin` |
| Ejemplo | Reunión de oración, **martes 20h** | Adoración especial, **vie 25/7 17–20h** |
| Tabla | `actividades` (nueva, `0015`) | `eventos` (existente) |

> **Nota de vocabulario**: hasta ahora el código usaba "actividad" para lo que hoy
> llamamos **evento** (la tabla `eventos`, el tab, `admin/eventos.tsx`). Con esta
> feature se separan los dos conceptos y se ajustan los textos de UI. El tab pasa a
> ser **"Eventos y actividades"** y muestra ambos, identificados.

## Modelo de datos (`actividades`)

- `dias_semana smallint[]` — una actividad puede repetirse en **varios días**
  (ej. martes y jueves). Convención `0=domingo … 6=sábado` (igual que
  `discipulados.dia_semana`).
- `hora_inicio` / `hora_fin` — **mismo horario para todos sus días**. Si una
  actividad necesitara horarios distintos por día, se modela como dos actividades
  o, más adelante, con una tabla hija `actividad_horarios` (ver diferidos).
- `modalidad` + `enlace_virtual` — presencial/virtual/ambos (reusa el enum).
- `adjunto_url` / `adjunto_tipo` — flyer opcional en el bucket público `adjuntos`
  (el mismo de eventos).
- `activa boolean` — baja lógica; una actividad inactiva desaparece del feed y del
  calendario pero se conserva.

Los **discipulados** siguen siendo una entidad **aparte** (grupo con roster, líder
y asistencia), aunque también sean recurrentes. No se fusionan con `actividades`.

## `descripcion` con formato (marcas tipo markdown)

La `descripcion` de **actividades y eventos** admite formato. Se guarda como
**texto plano con marcas**, en la misma columna `text` de las dos tablas: no hubo
migración, no cambió ninguna policy y **las descripciones cargadas antes siguen
siendo válidas** (son texto sin ninguna marca).

Marcas soportadas (la lista viva está en la cabecera de `lib/richText.ts`):

```
# Título      ## Subtítulo    ### Sub-subtítulo
- viñeta      1. numerada     > cita
**negrita**   _cursiva_       __subrayado__
~~tachado~~   `código`        [texto](https://…)
```

- **Escritura** — `components/RichTextEditor.tsx`: un `TextInput` común con una
  barra que inserta las marcas sobre lo seleccionado, más un botón **"Vista
  previa"** que renderiza con el mismo componente que usa la app. Sin dependencias
  nuevas y sin WebView.
- **Lectura** — `components/RichTextView.tsx`: parsea a bloques y dibuja con
  `<Text>`/`<View>` con la tipografía del design system. Los enlaces salen por
  `abrirAdjunto()`, que solo abre `https://`.
- **Previews y buscador** — todo lo que corta con `numberOfLines` (feed, cards del
  home, listas del admin) y el buscador del tab pasan por `aTextoPlano()`. Si se
  agrega otro lugar que muestre `descripcion` recortada, **tiene que usarlo**: sin
  eso se ven los asteriscos y los `#` crudos.
- `estaVacio()` detecta una descripción que quedó solo con marcas o espacios y en
  ese caso se guarda `null`.

> **Se evaluó un editor WYSIWYG** (tiptap dentro de un WebView, vía
> `@10play/tentap-editor`) y se descartó: sumaba dos dependencias nativas, obligaba
> a guardar HTML y a mantener un parser de HTML para poder mostrarlo sin WebView.
> Si se retoma, tener presente que el paquete arrastra `react-dom` al árbol —
> conflicto conocido con el React 19 del proyecto.

`discipulados.descripcion_etaria` **no** entra acá: sigue siendo texto plano corto
(un rótulo tipo "Jóvenes 18-25"), con su `Field` de siempre.

## Superficie en la app

- **Feed** (`app/(tabs)/actividades.tsx`): dos secciones — "Actividades semanales"
  y "Próximos eventos" — cada ítem con su distintivo.
- **Calendario**: los eventos caen en su fecha; las actividades se pintan
  **repetidas cada semana** en su(s) día(s).
- **Detalle**: `/actividad-semanal/[id]` (recurrente) y `/actividad/[id]` (evento).
- **Formularios** (alta y edición): `app/actividad-semanal/editar.tsx` y
  `app/actividad/editar.tsx`, **fuera de `admin/`** porque los usan el admin y
  los líderes de ministerio (`0044`). Reciben `id` (editar) o `ministerioId`
  (alta apuntada a un ministerio).
- **Listas de gestión del admin**: `app/admin/actividades.tsx` y
  `app/admin/eventos.tsx`; linkean a los formularios.
- **Detalle del ministerio**: en Inicio, la sección "Agenda"
  (`components/AgendaMinisterio.tsx`, solo lectura: actividades activas y
  próximos eventos). Para quien gestiona, la solapa **Publicaciones**
  (`components/PublicacionesMinisterio.tsx`): anuncios, actividades y eventos
  del ministerio en un lugar, incluidos los vencidos, inactivos y terminados,
  con los accesos de alta.
- El admin puede publicar en **cualquier** ministerio activo, lo lidere o no
  (`useAlcancesAgenda()` y el compositor de anuncios le ofrecen todos).

## Alcance: de la iglesia o de un ministerio (`0044`)

Resuelve los diferidos **#5** y **#8**. Calca el patrón de `anuncios`
(`0026`/`0038`):

| Columna | Valores | Qué decide |
|---|---|---|
| `ministerio_id` | null = toda la iglesia; uuid = ese ministerio | Quién lo **escribe**. Después del alta lo cambia solo el admin (trigger, 0045); el flyer se re-sube a la carpeta nueva |
| `audiencia` | `iglesia` (default) / `integrantes` | Quién lo **ve**. `integrantes` solo existe con `ministerio_id` (check) |

- **Escribe**: lo general, el admin; lo de un ministerio, el admin o
  **cualquier** líder de ese ministerio, incluido editar lo que cargó otro
  (`gestiona_agenda_de()`, espejo de `anun_write`). `creado_por` lo fija la base
  y nunca es condición de permiso.
- **Borra**: un evento, quien lo puede escribir. Una actividad, **solo el
  admin** (`act_delete`); el líder la da de baja con `activa = false`.
- **Ve**: lo general y lo `iglesia` de un ministerio, todos; lo `integrantes`,
  solo líderes y participantes de ese ministerio (`ve_agenda_de()`). Los líderes
  ven además lo inactivo/vencido de su ministerio, para gestionarlo. El corte es
  de **lectura** (RLS), no de presentación.
- **Ministerio dado de baja**: sus líderes ya no escriben (`0043`) y sus
  actividades/eventos dejan de verse; no se desactivan en cascada, así que
  reactivarlo los devuelve como estaban.
- **Flyer**: lo de un ministerio va a `adjuntos/ministerios/<id>/` (la carpeta
  donde sus líderes pueden escribir, `0033`) y un check lo exige; lo general,
  dentro del bucket `adjuntos`. Ojo: el bucket es público, así que una
  actividad "solo integrantes" esconde la fila, no la imagen a quien tenga la URL.
- **UI**: el nombre del ministerio aparece como etiqueta (con "solo
  integrantes" cuando corresponde) en el feed, el calendario, el Inicio y el
  detalle; el feed suma un filtro por ministerio. Quién ve los accesos de alta
  sale de `useAlcancesAgenda()` (admin o líder de algún ministerio), nunca de
  `esObrero`.
- `eventos.tipo` y `eventos.discipulado_id` quedan como estaban: la etiqueta de
  alcance sale de `ministerio_id`, no de `tipo = 'general'`. El selector de tipo
  solo aparece en eventos de la iglesia.

Fuera de alcance a propósito: co-organización entre ministerios (tabla
puente), asistencia por ocurrencia (#7), generar ocurrencias desde
`ministerios.dia_semana` (que sigue siendo informativo; una actividad del
ministerio y su `dia_semana` pueden decir cosas distintas, no se sincronizan).

---

## Decisiones DIFERIDAS (anotadas para retomar)

Estos puntos se dejaron pendientes a propósito; hay que definirlos antes de
construir la parte "asistencia/ofrendas" de las actividades.

### #5 — Alcance / audiencia — ✅ resuelto en `0044` (ver arriba)
¿Una actividad es **siempre de toda la iglesia**, o puede acotarse a un grupo,
ministerio o audiencia (jóvenes, mujeres, un discipulado)? Hoy: **todas generales**
(no hay columna de audiencia). Si se acota, sumar `audiencia`/`discipulado_id` +
lógica de visibilidad en RLS y feed.

### #6 — Relación con discipulados
¿Un discipulado debería **aparecer también como actividad** recurrente, o quedan
separados? Hoy: **separados**. Los discipulados ya se muestran en el calendario por
su cuenta.

### #7 — Asistencia y ofrendas por ocurrencia
¿Una actividad necesita **registrar asistencia y/o recaudar ofrendas** por cada vez
que ocurre (como `reuniones` para discipulados)? Hoy: la actividad es **solo
informativa** (cuándo/dónde/qué). Si se quiere registro, hace falta una tabla de
**ocurrencias** (`actividad_id` + `fecha` + asistencias/ofrenda), análoga a
`reuniones`. Esto es lo que más peso tiene: reabre el modelo.

### #8 — Quién gestiona — ✅ resuelto en `0044`: admin + líderes del ministerio dueño
¿Crean/editan actividades **solo admins**, o también **obreros** (por ejemplo, de
su ministerio)? Hoy: **solo admin** (policy `act_write = es_admin()`). Si se abre a
obreros, definir el scoping (¿todas? ¿solo las suyas?) y ajustar la RLS —el helper
`es_obrero()` ya existe (migración `0013`).

> Relación: estos puntos se cruzan con el modelo de roles de
> [`ROLES-Y-PERMISOS.md`](./ROLES-Y-PERMISOS.md) y [`PLAN-RED-IGLESIA.md`](./PLAN-RED-IGLESIA.md).
