// Tipos del dominio — reflejan el esquema de Supabase (supabase/migrations).

export type Sexo = "M" | "F";
export type SexoDiscipulado = "M" | "F" | "mixto";
export type Modalidad = "presencial" | "virtual" | "ambos";
export type RolApp = "admin" | "obrero" | "miembro" | "pendiente";
export type TipoEvento = "general" | "discipulado" | "otro";

export type Miembro = {
  id: string;
  nombre: string;
  apellido: string | null;
  sexo: Sexo;
  fecha_nacimiento: string | null;
  telefono: string | null;
  email: string | null;
  notas: string | null;
  // Si es false, el teléfono no sale publicado en la vista `directorio`
  // (0020). La gestión (discipulador/admin) lo sigue viendo acá.
  mostrar_contacto: boolean;
  // Baja lógica del padrón (0022): en false la persona sale del directorio y
  // de los cumpleaños, pero conserva ficha e historial. Solo admin lo cambia.
  activo: boolean;
  created_at: string;
};

// Subconjunto seguro de `miembros` que ve todo miembro activo (vista `directorio`).
export type DirectorioEntry = {
  id: string;
  nombre: string;
  apellido: string | null;
  sexo: Sexo;
  fecha_nacimiento: string | null;
  telefono: string | null;
  // De la cuenta enlazada a la ficha (0040); null si no tiene cuenta o foto.
  foto_path: string | null;
};

export type Profile = {
  id: string;
  miembro_id: string | null;
  rol: RolApp;
  username: string | null;
  // Lo que la persona tipeó al registrarse: sirve como fallback, no como el
  // nombre bueno. El nombre real es el de su ficha del padrón (`miembro`).
  nombre_completo: string | null;
  // Marca de agua de lectura de anuncios (0026): lo creado después está sin
  // leer. La escribe el propio cliente; null = nunca abrió los anuncios.
  anuncios_leidos_hasta: string | null;
  // Path en el bucket `fotos_perfil` (0040); la URL la arma `urlFotoPerfil`.
  // Null = la inicial del nombre.
  foto_path: string | null;
  // Un admin blanqueó la contraseña (0051): hasta elegir una propia, el
  // AuthGate no deja salir de `cambiar-password`. Solo la escriben la RPC y
  // el trigger de 0051, nunca el cliente.
  debe_cambiar_password: boolean;
  created_at: string;
  // Embed opcional de la ficha del padrón enlazada (profiles.miembro_id, 0018).
  // Solo viene si la consulta lo pidió (ver `useProfiles`); null si la cuenta
  // todavía no tiene ficha o si la RLS de `miembros` no la deja ver.
  miembro?: { nombre: string; apellido: string | null } | null;
};

export type Discipulado = {
  id: string;
  discipulador_id: string | null;
  nombre: string | null;
  descripcion_etaria: string | null;
  sexo: SexoDiscipulado;
  modalidad: Modalidad;
  dia_semana: number; // 0=domingo … 6=sábado
  hora_inicio: string; // "HH:MM:SS"
  hora_fin: string | null;
  ubicacion: string | null;
  enlace_virtual: string | null;
  activo: boolean;
  motivo_baja: string | null;
  fecha_baja: string | null;
  // Pausa (0048): rango sin reuniones esperadas (vacaciones, receso). No es
  // una baja: el grupo sigue activo. `pausa_hasta` null = sin fecha de regreso.
  // Para saber si está en pausa usar lib/pausa.ts, no comparar a mano.
  pausa_desde: string | null; // "YYYY-MM-DD"
  pausa_hasta: string | null; // "YYYY-MM-DD", inclusive
  pausa_motivo: string | null;
  created_at: string;
  // Embed opcional del líder (se resuelve vía RLS; null si no es visible/asignado).
  // Con su ficha del padrón adentro: el nombre bueno es ese, no el de registro
  // (usar `nombreDePerfil`, en lib/queries/profiles.ts).
  discipulador?: {
    nombre_completo: string | null;
    miembro?: { nombre: string; apellido: string | null } | null;
  } | null;
};

// El grupo propio visto por un participante (RPC `mi_grupo`, 0019): subset de
// `discipulados` con el nombre del líder ya resuelto. Sin datos de gestión.
export type MiGrupo = {
  id: string;
  nombre: string | null;
  descripcion_etaria: string | null;
  sexo: SexoDiscipulado;
  modalidad: Modalidad;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string | null;
  ubicacion: string | null;
  enlace_virtual: string | null;
  discipulador: string | null;
  pausa_desde: string | null;
  pausa_hasta: string | null;
  pausa_motivo: string | null;
};

// Reunión vista por un participante (RPC `reuniones_de_mi_grupo`, 0019):
// fecha, tema y quiénes estuvieron. Sin ofrenda, notas ni material.
export type ReunionDeMiGrupo = {
  id: string;
  fecha: string; // "YYYY-MM-DD"
  tema: string | null;
  participantes: string[];
};

export type Participacion = {
  id: string;
  discipulado_id: string;
  miembro_id: string;
  activo: boolean;
  fecha_inicio: string | null;
  created_at: string;
  miembro?: Miembro;
};

export type Reunion = {
  id: string;
  discipulado_id: string;
  fecha: string; // "YYYY-MM-DD"
  tema: string | null;
  material_url: string | null;
  modalidad_usada: Modalidad | null;
  ofrenda_total: number | null;
  // Desglose (0036). Las dos null en reuniones cargadas antes: solo hay total.
  ofrenda_presencial: number | null;
  ofrenda_virtual: number | null;
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
};

export type Asistencia = {
  id: string;
  reunion_id: string;
  miembro_id: string;
  presente: boolean;
  modalidad: Modalidad | null;
};

/* ============================ Ministerios ============================ */
// Un área o departamento de la iglesia (jóvenes, alabanza, acción social):
// varios líderes equivalentes, gente que participa, reuniones y anuncios
// propios. Es una cuarta "cosa" del dominio, no un `discipulado` con un tipo —
// ver docs/MINISTERIOS.md y supabase/migrations/0024_ministerios.sql.

export type Ministerio = {
  id: string;
  nombre: string;
  descripcion: string | null; // con marcas (lib/richText.ts)
  icono: string | null; // nombre de ionicon
  // Foto del ministerio, en el cuadrado sobre el nombre del detalle (bucket
  // `adjuntos`, 0033). Null = la inicial del nombre.
  imagen_url: string | null;
  // Día y horario en que se reúne (0038). Opcionales e informativos: hoy solo
  // proponen el vencimiento de los anuncios. `hora_inicio` exige día.
  dia_semana: number | null;
  hora_inicio: string | null;
  // Sus líderes cargan y publican prédicas (0046): el equipo de medios. Solo
  // lo cambia un admin.
  publica_predicas: boolean;
  // Se divide en zonas, clases por edad (0052). Solo lo cambia un admin.
  tiene_zonas: boolean;
  activo: boolean;
  motivo_baja: string | null;
  fecha_baja: string | null;
  created_at: string;
  // Se resuelve aparte (vista `ministerios_lideres`): `ministerio_lideres`
  // guarda profile_id y la RLS de `profiles` no deja leer el ajeno.
  lideres?: LiderMinisterio[];
};

export type LiderMinisterio = {
  ministerio_id: string;
  profile_id: string;
  nombre_completo: string | null;
  // Con la regla del directorio (0035): null si la persona no lo publica.
  telefono: string | null;
};

// Un ministerio propio, visto por el RPC `mis_ministerios()`. `soy_lider` es lo
// que gatea la gestión en la UI: el rol no sirve, porque un líder de ministerio
// puede ser `miembro`. `integrantes` llega null para quien no lidera.
export type MiMinisterio = {
  id: string;
  nombre: string;
  descripcion: string | null;
  icono: string | null;
  // Foto (0033) y día/hora de reunión (0038), para la tarjeta de "Mi discipulado".
  imagen_url: string | null;
  dia_semana: number | null;
  hora_inicio: string | null;
  soy_lider: boolean;
  lideres: string[];
  integrantes: number | null;
};

// Integrante del roster (RPC `integrantes_de_mi_ministerio`, solo para líderes
// y admin). `telefono` respeta `mostrar_contacto`; sin email ni notas.
// `activo` en false = dado de baja del ministerio: se sigue devolviendo para
// poder ponerle nombre a quien figura en una reunión vieja.
export type IntegranteMinisterio = {
  miembro_id: string;
  nombre: string;
  apellido: string | null;
  telefono: string | null;
  activo: boolean; // en el roster del ministerio
  // En la iglesia (miembros.activo). Opcional: antes de 0043 la RPC no lo traía.
  miembro_activo?: boolean;
};

// Grupo de trabajo de un ministerio (0050): «Sonido», «Voces», o una zona de
// junior. Lo ven y gestionan solo sus líderes y el admin. Los nombres de los
// integrantes no viajan acá: se resuelven contra `useIntegrantesMinisterio`.
export type GrupoMinisterio = {
  id: string;
  ministerio_id: string;
  nombre: string;
  descripcion: string | null;
  created_at: string;
  integrantes: { miembro_id: string; responsable: boolean }[];
};

/* ===================== Zonas (clases por edad, 0052, UPA-7) ===================== */
// Las clases de junior. Tablas propias, no grupos de trabajo: los alumnos no
// son integrantes del ministerio y el maestro tiene permisos sobre su zona.

export type Zona = {
  id: string;
  ministerio_id: string;
  nombre: string;
  edad_desde: number | null; // rango informativo, años cumplidos
  edad_hasta: number | null;
  activa: boolean;
  created_at: string;
  // Por ciclo (0053): `anio` es el año de junior, de febrero a enero.
  maestros: { miembro_id: string; anio: number }[];
  alumnos: { miembro_id: string }[];
};

// Mis zonas como maestro (RPC `mis_zonas`).
export type MiZona = {
  reunion_id: string | null; // null para titulares, una reunión para coberturas
  zona_id: string;
  zona: string;
  ministerio_id: string;
  ministerio: string;
};

// Nombres para las pantallas de zonas (RPC `personas_de_zonas`).
// `fecha_nacimiento` llega solo de los alumnos; `zona_id`, la zona actual del
// alumno (null si no lo es); `es_integrante`, si sirve en el ministerio.
export type PersonaZona = {
  miembro_id: string;
  nombre: string;
  apellido: string | null;
  fecha_nacimiento: string | null;
  zona_id: string | null;
  es_integrante: boolean;
};

// Alumno de una zona en la fecha de una reunión (RPC `nomina_zona`, 0061).
// `otra_zona`: la zona donde ya figura en esa reunión.
export type AlumnoNomina = {
  miembro_id: string;
  nombre: string;
  apellido: string | null;
  otra_zona: string | null;
};

export type CandidatoZona = {
  id: string;
  nombre: string;
  apellido: string | null;
  edad: number | null;
  zona_actual: string | null;
  similitud: number;
};

// Un domingo de clases (0055): la reunión del ministerio (la de los maestros,
// con el tema y el contenido que dan todas las zonas) + la lista de cada zona.
// `notas`/`ofrenda_total`/`ofrenda_zonas` llegan null para un maestro que no lidera.
export type ClaseMinisterio = {
  id: string; // = reuniones_ministerio.id
  fecha: string;
  tema: string | null;
  contenido: string | null; // compartido con los maestros (0063), con marcas (lib/richText.ts)
  notas: string | null; // internas, solo líderes (0063), con marcas
  ofrenda_total: number | null;
  ofrenda_zonas: number | null;
  zonas: {
    zona_id: string;
    tomada_en: string;
    ofrenda: number | null; // de esa zona ese domingo; null = no se cargó
    notas: string | null; // cómo fue la clase de esa zona (0062), con marcas
    asistencias: { miembro_id: string; presente: boolean }[];
    maestros: { miembro_id: string }[];
  }[];
};

export type TipoPremio = "mejor_alumno" | "mejor_companero";

export type PremioZona = {
  zona_id: string;
  ministerio_id: string;
  anio: number;
  tipo: TipoPremio;
  miembro_id: string;
};

// Ficha del alumno (0057, RPC `ficha_alumno_zona`). Presentes y ausentes son
// del ciclo en curso y solo de clases con lista durante su inscripción.
export type FichaAlumno = {
  desde: string | null;
  ultima_asistencia: string | null;
  presentes: number;
  ausentes: number;
  zonas: { id: string; zona: string; desde: string; hasta: string | null }[];
  premios: { zona: string; anio: number; tipo: TipoPremio }[];
};

// Datos reservados del alumno (0057): solo titular de su zona, líderes y admin.
export type ContactoAlumno = {
  id: string;
  ministerio_id: string;
  miembro_id: string;
  nombre: string;
  vinculo: string | null;
  telefono: string | null;
  es_responsable: boolean;
  es_emergencia: boolean;
  puede_retirar: boolean;
};

// Sin fila, nadie lo preguntó; con los dos campos en null, informaron que no hay.
export type CuidadosAlumno = { alergias: string | null; cuidados: string | null };

// Permiso de la familia para sacar y publicar fotos y videos (0064). Sin fila,
// no está autorizado.
export type ImagenAlumno = { autorizado: boolean; updated_at: string };

export type EstadoInventario = "bueno" | "a_reparar" | "baja";

// Ítem del inventario de un ministerio (0050). Mismos permisos que los grupos.
export type ItemInventario = {
  id: string;
  ministerio_id: string;
  nombre: string;
  cantidad: number;
  estado: EstadoInventario;
  ubicacion: string | null;
  notas: string | null;
  created_at: string;
  updated_at: string;
};

// Candidato del padrón para sumar a un grupo. Espejo de `CandidatoMiembro`
// (aprobaciones): teléfono ya enmascarado, sin email ni notas. Las tres RPC de
// búsqueda devuelven la misma forma, así que el tipo es uno solo.
export type CandidatoPadron = {
  id: string;
  nombre: string;
  apellido: string | null;
  telefono_parcial: string | null;
  similitud: number;
};

// RPC `candidatos_para_ministerio` (0024).
export type CandidatoMinisterio = CandidatoPadron;

// RPC `candidatos_para_discipulado` (0028). Suma `ya_participa`: el que ya está
// en el roster del grupo igual se devuelve, marcado. Esconderlo hacía que la
// pantalla dijera "no está en el padrón" sobre alguien que sí está.
export type CandidatoDiscipulado = CandidatoPadron & {
  ya_participa: boolean;
};

// Reunión de ministerio. Espejo de `Reunion` sin `material_url` — la
// contabilidad va en tablas separadas por decisión de producto (0025).
export type ReunionMinisterio = {
  id: string;
  ministerio_id: string;
  fecha: string; // "YYYY-MM-DD"
  tema: string | null;
  modalidad_usada: Modalidad | null;
  ofrenda_total: number | null;
  // Desglose (0036). Las dos null en reuniones cargadas antes: solo hay total.
  ofrenda_presencial: number | null;
  ofrenda_virtual: number | null;
  // Suma de la ofrenda de las zonas (0055, junior). `ofrenda_total` ya la
  // incluye; presencial y virtual son solo lo que cargó el líder.
  ofrenda_zonas?: number;
  // Material para los maestros (0063, junior). `notas` es siempre interno.
  contenido?: string | null;
  notas: string | null;
  registrado_por: string | null;
  created_at: string;
};

export type AsistenciaMinisterio = {
  id: string;
  reunion_id: string;
  miembro_id: string;
  presente: boolean;
  modalidad: Modalidad | null;
};

// Reunión vista por un participante (RPC `reuniones_de_mi_ministerio`):
// fecha, tema y quiénes estuvieron. Sin ofrenda ni notas.
export type ReunionDeMiMinisterio = {
  id: string;
  fecha: string;
  tema: string | null;
  participantes: string[];
};

// Tipo de anuncio (0038): define ícono y color (lib/anuncios.ts).
export type TipoAnuncio =
  | "informacion"
  | "atencion"
  | "recordatorio"
  | "urgente"
  | "cambio"
  | "oracion"
  | "celebracion";

// A quién le llega un anuncio de ministerio (0038). El general es siempre
// "integrantes".
export type AudienciaAnuncio = "integrantes" | "lideres";

// Anuncio (0026). `ministerio_id` null = toda la iglesia.
export type Anuncio = {
  id: string;
  ministerio_id: string | null;
  ministerio_nombre: string | null;
  titulo: string;
  cuerpo: string; // con marcas (lib/richText.ts)
  tipo: TipoAnuncio;
  audiencia: AudienciaAnuncio;
  autor_id: string | null;
  autor: string | null;
  fijado: boolean;
  vence_el: string | null;
  created_at: string;
};

export type AdjuntoTipo = "imagen" | "pdf";

// Alcance de una actividad o evento (0044): de toda la iglesia
// (`ministerio_id` null) o de un ministerio; y, si es de un ministerio, quién
// lo ve. "integrantes" no existe para lo general (check de la base).
export type AudienciaAgenda = "iglesia" | "integrantes";

// El ministerio dueño, embebido por PostgREST (`ministerio:ministerios(...)`).
// Null si es general o si quien lee no puede ver el ministerio.
export type MinisterioRef = { id: string; nombre: string; icono: string | null };

export type Evento = {
  id: string;
  titulo: string;
  descripcion: string | null;
  tipo: TipoEvento;
  discipulado_id: string | null;
  fecha_inicio: string;
  fecha_fin: string;
  ubicacion: string | null;
  adjunto_url: string | null;
  adjunto_tipo: AdjuntoTipo | null;
  ministerio_id: string | null;
  audiencia: AudienciaAgenda;
  ministerio?: MinisterioRef | null;
  creado_por: string | null;
  created_at: string;
};

// Actividad RECURRENTE semanal (vs. Evento, que es único con fecha).
// Se repite cada semana en uno o más días (`dias_semana`), con horario fijo,
// hasta marcarse inactiva. Ver docs/ACTIVIDADES-Y-EVENTOS.md.
export type Actividad = {
  id: string;
  titulo: string;
  descripcion: string | null;
  dias_semana: number[]; // 0=domingo … 6=sábado
  hora_inicio: string; // "HH:MM:SS"
  hora_fin: string | null;
  ubicacion: string | null;
  modalidad: Modalidad;
  enlace_virtual: string | null;
  adjunto_url: string | null;
  adjunto_tipo: AdjuntoTipo | null;
  activa: boolean;
  ministerio_id: string | null;
  audiencia: AudienciaAgenda;
  ministerio?: MinisterioRef | null;
  creado_por: string | null;
  created_at: string;
};

export const DIAS_SEMANA = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
] as const;

export const SEXO_LABEL: Record<SexoDiscipulado, string> = {
  M: "Varones",
  F: "Mujeres",
  mixto: "Mixto",
};
export const MODALIDAD_LABEL: Record<Modalidad, string> = {
  presencial: "Presencial",
  virtual: "Virtual",
  ambos: "Presencial y virtual",
};

// Item del checklist de asistencia que viaja al RPC registrar_reunion.
export type AsistenciaInput = {
  miembro_id: string;
  presente: boolean;
  modalidad: Modalidad | null;
};

/* ===================== Reunión de obreros (0031) ===================== */
// Entidad propia: no cuelga de un discipulado ni de un ministerio, y no tiene
// ofrenda. Ver la cabecera de supabase/migrations/0031_reuniones_obreros.sql.

export type ReunionObreros = {
  id: string;
  fecha: string; // "YYYY-MM-DD"
  tema: string | null;
  resumen: string | null; // acta, en el formato de marcas de lib/richText.ts
  registrado_por: string | null;
  editado_por: string | null;
  editado_en: string | null;
  created_at: string;
};

// Fila del listado (RPCs `reuniones_obreros_listado` y
// `reuniones_generales_listado`): trae los conteos ya resueltos y los nombres
// en vez de los uuid de `profiles`. Las dos reuniones "con acta" (obreros 0031,
// general 0041) tienen la misma forma y comparten la UI
// (components/ReunionesConActa.tsx), por eso los tipos son uno solo.
export type ReunionActaListado = {
  id: string;
  fecha: string;
  tema: string | null;
  resumen: string | null;
  presentes: number;
  total_registrados: number;
  registrado_por_nombre: string | null;
  editado_por_nombre: string | null;
  editado_en: string | null;
};

// Participante de una reunión concreta.
export type AsistenciaActa = {
  reunion_id: string;
  miembro_id: string;
  presente: boolean;
};

// Item del checklist que viaja a `registrar_reunion_obreros` /
// `registrar_reunion_general`. Sin `modalidad`: las dos son presenciales.
export type AsistenciaActaInput = {
  miembro_id: string;
  presente: boolean;
};

export type ReunionObrerosListado = ReunionActaListado;
export type AsistenciaObreros = AsistenciaActa;
export type AsistenciaObrerosInput = AsistenciaActaInput;

/* ===================== Reunión general (0041) ===================== */
// "Lo mismo que la reunión de obreros" en tablas propias; ver la cabecera de
// supabase/migrations/0041_reuniones_generales.sql.
export type ReunionGeneralListado = ReunionActaListado;
export type AsistenciaGeneral = AsistenciaActa;
export type AsistenciaGeneralInput = AsistenciaActaInput;

/* ===================== Prédicas (0046) ===================== */
// Cara pública de la reunión general (misma fecha). Ver la cabecera de
// supabase/migrations/0046_predicas.sql.
export type Predica = {
  id: string;
  fecha: string; // "YYYY-MM-DD"
  titulo: string;
  predicador: string | null;
  cita_biblica: string | null;
  resumen: string | null; // con marcas (lib/richText.ts)
  video_id: string | null; // ID de YouTube validado; la URL se arma en lib/youtube.ts
  pdf_path: string | null; // path dentro de `adjuntos`, no URL
  publicada: boolean;
  publicada_en: string | null;
  created_at: string;
  updated_at: string;
};

// Nota privada de la persona sobre una prédica: solo la lee su dueño.
export type NotaPredica = {
  predica_id: string;
  texto: string;
  updated_at: string;
};
