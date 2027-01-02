# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

Mobile app for managing a church's discipleship groups (*discipulados*). Used by
leaders (*obreros*) and admins; regular members (*miembros*) get a read-only
"network" view (events, directory, birthdays). No public-facing signup flow —
accounts are approved by a human before they can do anything.

## Commands

```bash
npm start          # dev server — scan the QR with Expo Go 58
npm run android    # emulator/device
npm run ios        # simulator (macOS only)
npm run web        # web target
npm run build:apk  # eas build --platform android --profile preview
npm run db:status  # supabase migration list — qué migraciones corrieron (Local vs Remote)
npm run db:push    # supabase db push — aplica y registra las que faltan
```

Migrations are tracked in `supabase_migrations.schema_migrations` by the
Supabase CLI. **Pushing to `main` applies them**: Supabase's GitHub integration
ties the production project to this repo's `main` and runs new files in
`supabase/migrations/` on every push. So after a push, confirm with
`db:status` instead of running `db:push` (it will say "up to date"), and treat
a push to `main` as a production deploy of the schema. Don't tell the user to paste a migration into the SQL Editor:
that runs it without recording it. Setup and the one-time baseline are in
`supabase/README.md`.

There is no lint or test script configured in `package.json` — don't invent one
to run. `tsconfig.json` has `strict: true`; use `tsc --noEmit` if you need a
type-check.

**Environment**: npm fails here on corporate TLS interception
(`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). Use `npm install --strict-ssl=false`, or
export the corporate CA via `NODE_EXTRA_CA_CERTS` for a permanent fix.
Supabase credentials go in `.env` (copy `.env.example`), as
`EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

## Architecture

**Stack**: Expo Router (file-based routing) + Supabase (Postgres/Auth/RLS/Storage,
no custom backend) + TanStack Query (server state) + NativeWind v4/Tailwind v3
(styling).

```
app/
  (auth)/login.tsx          Login/registro (identificador sintético, no email real)
  (tabs)/                   Inicio, Calendario, Eventos y actividades, Perfil
  pendiente.tsx             Pantalla de espera para rol `pendiente`
  aprobaciones.tsx          Obrero/admin activa cuentas pendientes
  discipulado/[id].tsx      Resumen del grupo: próxima reunión, asistencia, avisos
  discipulado/discipulos.tsx  Roster: grilla de asistencia y alta (buscando en el padrón)
  discipulado/historial.tsx   Reuniones por mes, con ofrenda y asistencia
  ministerio/               Detalle, alta/edición y roster de un ministerio (área de la iglesia)
  anuncios.tsx              Avisos de la iglesia y de cada ministerio
  contenido.tsx             Prédicas cargadas + feed del canal de YouTube
  predica/                  Detalle (video, resumen, PDF, notas privadas) y alta/edición
  reunion/nueva.tsx         Registrar reunión (asistencia + ofrenda + tema), vía RPC.
                            Compartida por discipulados y ministerios (param `origen`)
  admin/                    ABM de miembros, discipulados, ministerios, eventos, actividades, usuarios (solo admin)
lib/
  supabase.ts               Cliente Supabase + LargeSecureStore (sesión cifrada)
  auth.tsx                  AuthProvider / useAuth (sesión + perfil + rol, vía React Query)
  authIdentity.ts            Normalización de identificador -> email sintético
  types.ts                  Tipos del dominio (reflejan supabase/migrations)
  theme.ts                  Colores/fuentes del design system
  queries/                  Un archivo de hooks TanStack Query por entidad
components/ui.tsx           Primitivos (Display/Headline/Title/Body, Button, Field, Card…)
supabase/migrations/        DDL + RLS + RPC + Storage, aplicar en orden numérico
```

### Authorization model — read `docs/ROLES-Y-PERMISOS.md` before touching auth/RLS

Roles (`rol_app`): `pendiente` (no aprobado, ve nada) → `miembro` (red: eventos,
directorio, cumpleaños) → `obrero` (líder; gestiona *sus* grupos/gente) →
`admin` (todo). **Power comes from assignment, not role name** —
`discipulados.discipulador_id = auth.uid()` is what grants an `obrero` access to
a group, not the `obrero` label itself.

Authorization lives in the backend (RLS policies + `security definer` RPCs),
never in the client. `isAdmin`/`esObrero` in `lib/auth.tsx` are for hiding/showing
UI only — do not treat them as a security boundary when writing queries or RPCs.

For **ministerios** `esObrero` isn't even the right UI gate: a ministry leader can
be a plain `miembro`, so asking about the role hides the screens from exactly the
person who has to manage them. Gate on `useMisMinisterios()` / `useSoyLiderDe(id)`
(backed by the `mis_ministerios()` RPC) instead. And because the permission is
**set membership** (`es_lider_de_ministerio()`), not equality against one owner,
every leader can do everything — including editing a meeting or announcement
someone else created. `registrado_por` / `autor_id` record who did it; they are
never part of a permission check. If you write `registrado_por = auth.uid()` into
a ministerio condition, it's a bug.

Activating a `pendiente` account is **identity resolution, not a role toggle**:
the RPC `resolver_identidad_pendiente` links the account to an existing padrón
record (via `candidatos_para_perfil`) or creates one; `profiles.miembro_id` is
`unique` and always set before activation. Don't write a direct
`update profiles set rol = 'miembro'` path.

### Auth without real email

Login accepts phone number or username, never a real email — most members don't
have one. `lib/authIdentity.ts` normalizes whatever the user types into a
synthetic `...@u.appchurch.app` address for Supabase's email/password provider.
This depends on **email confirmation being OFF** in the Supabase Auth dashboard
(intentional product decision, not a bug) — see `supabase/README.md`.

### Domain model: seven separate "things", not one polymorphic one

- **`discipulados`** — a standing group with a roster, **one** leader, and tracked
  attendance/offerings per meeting (`reuniones` + `asistencias`, written via the
  transactional RPC `registrar_reunion`). It can be **paused** (`0048`:
  `pausa_desde`/`pausa_hasta`/`pausa_motivo`, vacations/recess): a date range,
  not a flag and not a baja — open-ended if `pausa_hasta` is null, resumes on
  its own otherwise. Leader or admin set it (`app/discipulado/pausa.tsx`, same
  RLS as editing the group). It hides the group's calendar occurrences and the
  "next meeting", but doesn't block `registrar_reunion`. Ask `lib/pausa.ts`
  (`enPausaHoy`, `proximaReunionDelGrupo`), never compare the dates by hand.
- **`ministerios`** — an area/department of the church (youth, worship, outreach)
  with **several equally-powered leaders** (`ministerio_lideres`), its own roster
  (`ministerio_miembros`) and its **own, deliberately separate accounting book**
  (`reuniones_ministerio` + `asistencias_ministerio`, via
  `registrar_reunion_ministerio`). Leaders also manage **grupos de trabajo**
  (`0050`: sub-teams of the roster with informative `responsable` flags) and a
  basic **inventario**; both leader/admin-only, same RLS as the roster. A
  ministry flagged `tiene_zonas` (admin-only, `0052`, junior) is also split into
  **zonas** — Only assigned ministry leaders have full access to Junior, including
  pending students (0059). Admin status alone is insufficient. Exclude children
  under 13 and undated Junior records from general rosters and searches.
  These are age-based Sunday classes in their **own tables**, not grupos: the
  students are padrón records, *not* roster members, one zona each. A zona's
  **maestros** (roster members, chosen **per year** in February — `0053`, the
  cycle runs Feb–Jan via `ciclo_de()`; only the current cycle grants anything) manage its students and year-end awards;
  attendance and offerings are limited to today's own classes or a leader-authorized
  substitute assignment for that meeting and zone (0056, Buenos Aires time), via
  `registrar_lista_zona`. **The Sunday is a regular `reuniones_ministerio`
  row** (`0055`; the teachers' meeting before class, registered by a leader): its
  `tema`/`contenido` are what every zona teaches (`notas` is internal: leaders
  and admin only, never return it to maestros — `0063`), and zona lists hang off its
  `reunion_id` — no list without that meeting. Each zona's own offering
  (`clase_zonas.ofrenda`) is **added to the meeting's**: a trigger keeps
  `ofrenda_zonas` and `ofrenda_total = presencial + virtual + zonas`, so every
  reader of `ofrenda_total` already includes it. Permission helpers: `puede_ver_zonas`,
  `puede_gestionar_zona`; UI gate `usePermisoZonas`. An **optional, informative** meeting day/time
  (`dia_semana`/`hora_inicio`, `0038`) — it only seeds the default expiry of the
  ministry's announcements; it generates no calendar occurrences. A ministry
  activity people should see on the calendar is an `actividad` with that
  `ministerio_id`.
- **`actividades`** — recurring weekly activity (e.g. "prayer meeting, Tuesdays
  8pm"), informative only, no attendance tracking. `dias_semana` is an array —
  one activity can repeat on multiple days with one shared time.
- **`eventos`** — one-off event with a concrete start/end date.
- Both `actividades` and `eventos` belong to the whole church or to one
  ministerio (`0044`): `ministerio_id` (null = general; after insert only an admin can change it, `0045` trigger) +
  `audiencia` (`iglesia` / `integrantes`, a **read** cut in RLS). Same
  permission shape as `anuncios`: general → admin; ministerio → admin or **any**
  of its leaders. Leaders can't delete an `actividad` (only `activa = false`).
  Forms live outside `admin/` (`actividad/editar.tsx`,
  `actividad-semanal/editar.tsx`) and are gated with `useAlcancesAgenda()`, not
  `esObrero`. A ministerio's flyers must live under `adjuntos/ministerios/<id>/`
  (check constraint) — upload with `subirAdjunto(file, ministerioId)`.
- **`reuniones_obreros`** — the leadership body's meeting: participants + a
  **minute of what was discussed** (`resumen`, rich text). **No owning group and
  no offering** — it is not a third ledger. Admin-only, reached from Perfil →
  Administración. Don't create an "Obreros" *ministerio* to host it: a ministerio
  is an *area* of the church, not the body that runs it. See
  `docs/REUNION-OBREROS.md` and the header of `0031`.
- **`reuniones_generales`** (`0041`) — the general church meeting. Same shape and
  permissions as `reuniones_obreros` (participants + summary, no offering,
  admin-only) in its **own tables**, so either can change audience alone. Both
  screens are thin wrappers over `components/ReunionesConActa.tsx`.
- **`predicas`** (`0046`, `0047`) — the **public face** of a `reuniones_generales` row:
  title, preacher, summary (rich text), YouTube `video_id`, optional PDF
  (`pdf_path` under `adjuntos/predicas/`, a path, not a URL). Linked **by date**
  (both are one-per-day), not FK. Readers: active members (published only).
  Writers: `puede_publicar_predicas()` = admin or leader of a ministerio flagged
  `publica_predicas` (the media team; only an admin sets the flag, trigger).
  Sunday flow: media creates "the meeting" at 10:30 (sermon + PDF +
  **participants**) in one form (`predica/editar.tsx`) and one RPC,
  `registrar_reunion_con_predica`, which writes the sermon and the
  `asistencias_generales` but **never the acta** (`tema`/`resumen`, admin-only).
  Its attendance mechanics are a partial mirror of `registrar_reunion_general`.
  Media reads the padrón only via `padron_para_asistencia()` (id + name).
  No offering — the Sunday offering is still deferred (`docs/REUNION-OBREROS.md`
  #3). **`notas_predica` are private to their owner, admins included** (product
  decision): never add an admin bypass to their RLS.

These are intentionally separate tables/screens, not a shared "activity" model.
See `docs/ACTIVIDADES-Y-EVENTOS.md` and `docs/MINISTERIOS.md` for the open design
questions before extending any of them (audience scoping,
attendance-per-occurrence, who can write them).

**`registrar_reunion` and `registrar_reunion_ministerio` are declared mirrors** —
the SQL is duplicated because the two ledgers are separate by product decision.
A fix to one goes into the other, always; both headers say so. The *UI* is not
duplicated: `reunion/nueva.tsx`, `reunion/[id].tsx` and `ofrendas.tsx` are shared
and branch on an `origen` param.

`registrar_reunion_obreros` (`0031`) is a **partial** mirror of those two: only
the attendance mechanics (additive insert on create, payload-is-final on edit)
are shared and must stay in sync across all of them. Its body is otherwise its own
— no offering, no `modalidad`, admin-gated — and its UI
(`components/ReunionesConActa.tsx`) is **separate from `reunion/nueva.tsx` on
purpose**: that file already carries 29 `esMinisterio` branches, and this form's
fields differ, so a third `origen` would make it three forms in one file.
`registrar_reunion_general` (`0041`) is a **full** mirror of
`registrar_reunion_obreros` (same body, other tables): a fix to one goes into the
other unless they're deliberately diverging.

`miembros` (full PII: email, notes) vs. the `directorio` view (safe subset:
name, birthday, phone — adults only, filtered by RLS) are different exposure
levels of the same person. Never widen what a query selects from `miembros`
without checking who can read it.

### Query layer convention

Each `lib/queries/<entity>.ts` exports `use<Entity>()` / `use<Entity>s()` query
hooks plus `useUpsert<Entity>()` / mutation hooks, with a `<entity>Keys` object
for query keys and explicit `invalidateQueries` on mutation success (see
`lib/queries/discipulados.ts` for the reference pattern, including
soft-delete/reactivate via `activo` + `refetchType: "all"` to also refresh
background tabs).

`lib/auth.tsx` keys the profile query by `session.user.id` and invalidates all
queries when the token transitions from absent to present — this works around a
cold-start race where queries fire before the restored Supabase session token is
attached, get cached empty by RLS, and never refetch within `staleTime` (see
`docs/BUGS.md` BUG-01 for the full incident).

### Session storage

`lib/supabase.ts` implements `LargeSecureStore`: a random AES-256 key lives in
SecureStore (Keychain/Keystore), the encrypted session blob lives in
AsyncStorage (SecureStore's ~2048-byte limit is too small for a full Supabase
session). Don't swap this back to a plain AsyncStorage adapter.

### Storage buckets

`adjuntos` (event/activity flyers, ministry header images) is **public by
design** — read publicly, write admin-only except `ministerios/<id>/…`, which
that ministry's leaders can write (`0033`); paths use `Crypto.randomUUID()` for
non-enumerability.
`fotos_perfil` (profile photos, `0040`) is public too, so directory avatars can be
cached: each active account writes only to `<uid>/`, nobody else can list it, and
`profiles.foto_path` stores a **path, not a URL**, so it can't point at a foreign
server. `materiales` (lesson docs, not yet used by any screen) is private, scoped to
`<uid>/...` folders. Any URL opened via `Linking` must go through
`abrirAdjunto()` in `lib/storage.ts`, which validates `https://` before opening.

### Design system ("Sacred Assembly")

Read and apply [the pdapp visual guide](docs/GUIA-VISUAL.md) before creating or changing screens, UI components or navigation. Follow the closest existing screen and use the review checklist.

Cream background, deep navy primary, gold/tertiary accents; serif
(Source Serif 4) for headings, sans (Source Sans 3) for body — see
`lib/theme.ts` for the exact tokens and `components/ui.tsx` for the typography
primitives (`Display`/`Headline`/`Title`/`Body`) and form/card components. Prefer
these over raw `Text`/`View` + Tailwind classes when a matching primitive exists.

**`Button` does not merge `className`.** `ButtonProps` extends `PressableProps`
and the component spreads `{...props}` *after* its own computed `className`, so
passing one **replaces** the whole class string and silently strips the
background, padding and rounding — the button renders as bare text. It
type-checks fine, so `tsc` won't catch it. Put layout (`mb-*`, `flex-1`,
`self-start`) on a wrapping `View`, which is what every screen does.

## Reference docs

- `docs/SDD.md` — software design document: architecture, data model, security
  model, key flows, deployment and implementation status. Start here for the
  whole picture; each section points at the doc that owns the detail
- `docs/ROLES-Y-PERMISOS.md` — authoritative permissions matrix by role/resource
- `docs/SECURITY.md` — security review log; several findings are deliberately
  **deferred by product decision** (open registration, no email verification) —
  check `docs/SECURITY-DIFERIDOS.md` before treating those as bugs to fix
- `docs/ACTIVIDADES-Y-EVENTOS.md` — actividades/eventos data model + open questions
- `docs/REUNION-OBREROS.md` — reunión de obreros (`0031`): why it isn't a
  ministerio/actividad/third ledger, why it's admin-only for now, and what it
  defers (who "the body of obreros" is, the Sunday service, the `for all`
  policies on the two existing meeting tables)
- `docs/MINISTERIOS.md` — ministerios (areas/departments): data model,
  authorization, phases, and what shipped vs. what was designed. Phases A-C are
  implemented (`0024`-`0026`); push notifications (D) are out of scope
- `docs/BUGS.md` — known issues log, template included for new entries
- `supabase/README.md` — migration order and first-admin bootstrap steps
