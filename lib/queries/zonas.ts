import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { hoyJunior } from "../date";
import { supabase } from "../supabase";
import {
  AlumnoNomina,
  CandidatoZona,
  ClaseMinisterio,
  MiZona,
  PersonaZona,
  PremioZona,
  Sexo,
  TipoPremio,
  Zona,
} from "../types";

// Zonas de un ministerio: las clases por edad de junior (0052, UPA-7).
//
// Quién ve y quién hace qué lo decide la base (helpers `puede_ver_zonas`,
// `puede_gestionar_zona`): líderes de Junior todo; el maestro gestiona los
// alumnos y premios de su zona. Cubrir otra clase solo permite su lista.
// Los hooks reciben enabled para no cachear como "vacío" lo que la RLS no dejó ver.

export const zonasKeys = {
  zonas: (ministerioId: string) => ["ministerios", ministerioId, "zonas"] as const,
  personas: (ministerioId: string) => ["ministerios", ministerioId, "zonas-personas"] as const,
  clases: (ministerioId: string) => ["ministerios", ministerioId, "clases"] as const,
  nominas: (ministerioId: string) => ["ministerios", ministerioId, "nomina"] as const,
  premios: (ministerioId: string, anio: number) =>
    ["ministerios", ministerioId, "premios", anio] as const,
  candidatos: (zonaId: string, texto: string) => ["zonas", zonaId, "candidatos-junior", texto] as const,
  mias: ["mis-zonas"] as const,
};

export const PREMIOS: { tipo: TipoPremio; titulo: string }[] = [
  { tipo: "mejor_alumno", titulo: "Mejor alumno" },
  { tipo: "mejor_companero", titulo: "Mejor compañero" },
];

// El año de junior va de febrero a enero (0053, `ciclo_de`): enero todavía es
// del año anterior. En febrero se eligen los maestros del ciclo nuevo.
export function cicloDe(fechaISO: string): number {
  const [a, m] = fechaISO.split("-").map(Number);
  return m === 1 ? a - 1 : a;
}

export function cicloActual(): number {
  return cicloDe(hoyJunior());
}

// Los maestros de una zona en un ciclo (por defecto, el en curso).
export function maestrosDe(z: Pick<Zona, "maestros">, anio = cicloActual()): string[] {
  return z.maestros.filter((m) => m.anio === anio).map((m) => m.miembro_id);
}

// Monto como se escribe acá (mismo criterio que reunion/nueva.tsx): "1.500,50",
// "1500,5", "1.500" (mil quinientos) o "1500.5". null si está vacío, NaN si no
// es un monto.
export function aMonto(t: string): number | null {
  const limpio = t.trim().replace(/[\s$]/g, "");
  if (!limpio) return null;
  const normal = limpio.includes(",")
    ? limpio.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(limpio)
      ? limpio.replace(/\./g, "")
      : limpio;
  return Number(normal);
}

// Suma de la ofrenda de las zonas de un domingo; null si ninguna la cargó.
export function ofrendaDeClase(c: { zonas: { ofrenda: number | null }[] }): number | null {
  const cargadas = c.zonas.filter((z) => z.ofrenda != null);
  return cargadas.length ? cargadas.reduce((n, z) => n + Number(z.ofrenda), 0) : null;
}

export function nombrePersona(p?: { nombre: string; apellido: string | null } | null) {
  return p ? `${p.nombre} ${p.apellido ?? ""}`.trim() : "Sin nombre";
}

// "3 a 5 años", "desde 9 años", "" si no tiene rango.
export function rangoZona(z: Pick<Zona, "edad_desde" | "edad_hasta">): string {
  const { edad_desde: d, edad_hasta: h } = z;
  if (d != null && h != null) return d === h ? `${d} años` : `${d} a ${h} años`;
  if (d != null) return `Desde ${d} años`;
  if (h != null) return `Hasta ${h} años`;
  return "";
}

export function fueraDeRango(z: Pick<Zona, "edad_desde" | "edad_hasta">, edad: number | null) {
  if (edad == null) return false;
  return (z.edad_desde != null && edad < z.edad_desde) || (z.edad_hasta != null && edad > z.edad_hasta);
}

/* ============================ Lectura ============================ */

// Mis zonas como maestro: la entrada para quien no lidera el ministerio.
export function useMisZonas() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: zonasKeys.mias,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 60_000,
    queryFn: async (): Promise<MiZona[]> => {
      const { data, error } = await supabase.rpc("accesos_zonas");
      if (error) throw error;
      const nuevas = (data ?? []) as MiZona[];
      const previas = qc.getQueryData<MiZona[]>(zonasKeys.mias);
      // Si cambia una cobertura con la pantalla abierta, renovar también
      // las listas y los nombres que la RLS permite consultar.
      if (previas && JSON.stringify(previas) !== JSON.stringify(nuevas)) {
        for (const id of new Set([...previas, ...nuevas].map((z) => z.ministerio_id))) {
          void qc.invalidateQueries({ queryKey: ["ministerios", id] });
        }
      }
      return nuevas;
    },
  });
}

export { hoyJunior } from "../date";

// El día de hoy, actualizado si cambia con la pantalla abierta.
export function useHoyJunior(): string {
  const [hoy, setHoy] = useState(hoyJunior);
  useEffect(() => {
    const id = setInterval(() => setHoy(hoyJunior()), 30_000);
    return () => clearInterval(id);
  }, []);
  return hoy;
}

export function usePermisoZonas(ministerioId: string, esLider: boolean) {
  const { data = [], isLoading, isError } = useMisZonas();
  const mias = isError ? [] : data.filter((z) => z.ministerio_id === ministerioId);
  const propias = new Set(mias.filter((z) => !z.reunion_id).map((z) => z.zona_id));
  const cobertura = (id: string) => mias.find((z) => z.zona_id === id)?.reunion_id;
  const hoy = hoyJunior();
  return {
    esLider,
    esMaestro: propias.size > 0,
    puedeVer: esLider || mias.length > 0,
    gestiona: (id: string) => esLider || propias.has(id),
    cobertura,
    puedeTomar: (id: string, clase: ClaseMinisterio) => esLider ||
      (clase.fecha === hoy && (propias.has(id) || cobertura(id) === clase.id)),
    propias,
    isLoading,
  };
}

export function useReemplazos(ministerioId: string, reunionId: string, enabled: boolean) {
  const qc = useQueryClient();
  const queryKey = ["ministerios", ministerioId, "reemplazos", reunionId];
  const consulta = useQuery({
    queryKey, enabled, refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("zona_reemplazos")
        .select("zona_id, miembro_id").eq("reunion_id", reunionId);
      if (error) throw error;
      return data as { zona_id: string; miembro_id: string }[];
    },
  });
  const cambiar = useMutation({
    mutationFn: async ({ zona, miembro, quitar }: { zona: string; miembro: string; quitar: boolean }) => {
      const fila = { ministerio_id: ministerioId, reunion_id: reunionId, zona_id: zona, miembro_id: miembro };
      const tabla = supabase.from("zona_reemplazos");
      const { error } = await (quitar ? tabla.delete().match(fila) : tabla.insert(fila)).select("miembro_id").single();
      if (error?.code === "42501") throw new Error("Verificá que sea la reunión de hoy y que el integrante tenga una cuenta vinculada.");
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey, refetchType: "all" }),
  });
  return { consulta, cambiar };
}

export function useAlumnosSinZona(ministerioId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["ministerios", ministerioId, "sin-zona"],
    enabled,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("junior_sin_zona", { p_ministerio: ministerioId });
      if (error) throw error;
      return (data ?? []) as Pick<PersonaZona, "miembro_id" | "nombre" | "apellido" | "fecha_nacimiento">[];
    },
  });
}

export function useZonas(ministerioId?: string, enabled = true) {
  return useQuery({
    queryKey: zonasKeys.zonas(ministerioId ?? ""),
    enabled: enabled && !!ministerioId,
    queryFn: async (): Promise<Zona[]> => {
      const { data, error } = await supabase
        .from("zonas")
        .select("*, maestros:zona_maestros(miembro_id, anio), alumnos:zona_alumnos(miembro_id)")
        .eq("ministerio_id", ministerioId)
        .order("edad_desde", { ascending: true, nullsFirst: false })
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as Zona[];
    },
  });
}

// Nombres (y edad de los alumnos) sin abrir la RLS del padrón.
export function usePersonasZonas(ministerioId?: string, enabled = true) {
  return useQuery({
    queryKey: zonasKeys.personas(ministerioId ?? ""),
    enabled: enabled && !!ministerioId,
    queryFn: async (): Promise<PersonaZona[]> => {
      const { data, error } = await supabase.rpc("personas_de_zonas", { p_ministerio: ministerioId });
      if (error) throw error;
      return (data ?? []) as PersonaZona[];
    },
  });
}

// Los domingos: las reuniones del ministerio (RPC `reuniones_de_zonas`, que
// también ven los maestros) con la lista de cada zona.
export function useClases(ministerioId?: string, enabled = true) {
  return useQuery({
    queryKey: zonasKeys.clases(ministerioId ?? ""),
    enabled: enabled && !!ministerioId,
    // La reunión de hoy la registra otra persona, minutos antes de la clase.
    refetchOnMount: "always",
    queryFn: async (): Promise<ClaseMinisterio[]> => {
      const { data: reuniones, error } = await supabase.rpc("reuniones_de_zonas", {
        p_ministerio: ministerioId,
      });
      if (error) throw error;
      const lista = (reuniones ?? []) as Omit<ClaseMinisterio, "zonas">[];
      if (lista.length === 0) return [];
      const { data: zonas, error: e2 } = await supabase
        .from("clase_zonas")
        .select(
          "reunion_id, zona_id, tomada_en, ofrenda, notas, " +
            "asistencias:asistencias_clase(miembro_id, presente), " +
            "maestros:clase_zona_maestros(miembro_id)"
        )
        .in("reunion_id", lista.map((r) => r.id));
      if (e2) throw e2;
      const porReunion = new Map<string, ClaseMinisterio["zonas"]>();
      for (const z of (zonas ?? []) as unknown as (ClaseMinisterio["zonas"][number] & { reunion_id: string })[]) {
        const { reunion_id, ...resto } = z;
        porReunion.set(reunion_id, [...(porReunion.get(reunion_id) ?? []), resto]);
      }
      return lista.map((r) => ({ ...r, zonas: porReunion.get(r.id) ?? [] }));
    },
  });
}

// Quiénes integraban la zona el día de esa reunión (0061), no los de ahora.
export function useNominaZona(ministerioId: string, zonaId: string, reunionId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...zonasKeys.nominas(ministerioId), zonaId, reunionId],
    enabled: enabled && !!zonaId && !!reunionId,
    refetchOnMount: "always",
    queryFn: async (): Promise<AlumnoNomina[]> => {
      const { data, error } = await supabase.rpc("nomina_zona", { p_zona: zonaId, p_reunion: reunionId });
      if (error) throw error;
      return (data ?? []) as AlumnoNomina[];
    },
  });
}

export function usePremios(ministerioId: string | undefined, anio: number, enabled = true) {
  return useQuery({
    queryKey: zonasKeys.premios(ministerioId ?? "", anio),
    enabled: enabled && !!ministerioId,
    queryFn: async (): Promise<PremioZona[]> => {
      const { data, error } = await supabase
        .from("premios_zona")
        .select("zona_id, ministerio_id, anio, tipo, miembro_id")
        .eq("ministerio_id", ministerioId)
        .eq("anio", anio);
      if (error) throw error;
      return (data ?? []) as PremioZona[];
    },
  });
}

// Solo fichas de este Junior, incluidas las bajas y derivaciones.
export function useCandidatosZona(zonaId?: string, texto = "") {
  const busqueda = texto.trim();
  return useQuery({
    queryKey: zonasKeys.candidatos(zonaId ?? "", busqueda),
    enabled: !!zonaId && busqueda.length >= 2,
    queryFn: async (): Promise<CandidatoZona[]> => {
      const { data, error } = await supabase.rpc("candidatos_para_zona", {
        p_zona: zonaId,
        p_texto: busqueda,
      });
      if (error) throw error;
      return (data ?? []) as CandidatoZona[];
    },
  });
}

/* ============================ Escritura ============================ */

function invalidarZonas(qc: ReturnType<typeof useQueryClient>, ministerioId: string) {
  qc.invalidateQueries({ queryKey: ["ministerios", ministerioId, "sin-zona"] });
  qc.invalidateQueries({ queryKey: ["miembros"] });
  qc.invalidateQueries({ queryKey: ["participaciones"] });
  qc.invalidateQueries({ queryKey: zonasKeys.zonas(ministerioId), refetchType: "all" });
  qc.invalidateQueries({ queryKey: zonasKeys.nominas(ministerioId) });
  qc.invalidateQueries({ queryKey: zonasKeys.personas(ministerioId), refetchType: "all" });
  qc.invalidateQueries({ queryKey: ["zonas"] });
}

export type GuardarZonaInput = {
  ministerioId: string;
  zonaId?: string | null;
  nombre: string;
  edad_desde: number | null;
  edad_hasta: number | null;
  activa: boolean;
  // Maestros por ciclo, solo de los ciclos que se editaron: cada lista
  // reemplaza a la de ese ciclo y los demás años quedan como estaban.
  maestros: Record<number, string[]>;
};

// Alta o edición de una zona con sus maestros (solo líderes).
export function useGuardarZona() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GuardarZonaInput): Promise<string> => {
      const fila = {
        ministerio_id: input.ministerioId,
        nombre: input.nombre,
        edad_desde: input.edad_desde,
        edad_hasta: input.edad_hasta,
        activa: input.activa,
      };
      const { data, error } = input.zonaId
        ? await supabase.from("zonas").update(fila).eq("id", input.zonaId).select("id").single()
        : await supabase.from("zonas").insert(fila).select("id").single();
      if (error) {
        if (error.code === "23505") throw new Error("Ya hay una zona con ese nombre.");
        throw error;
      }
      const zonaId = data.id as string;

      const { data: actuales, error: e1 } = await supabase
        .from("zona_maestros")
        .select("miembro_id, anio")
        .eq("zona_id", zonaId);
      if (e1) throw e1;
      for (const [anioTexto, lista] of Object.entries(input.maestros)) {
        const anio = Number(anioTexto);
        const antes = new Set(
          (actuales ?? []).filter((m) => m.anio === anio).map((m) => m.miembro_id as string)
        );
        const despues = new Set(lista);
        const quitar = [...antes].filter((m) => !despues.has(m));
        const sumar = [...despues].filter((m) => !antes.has(m));
        if (quitar.length) {
          const { error: e2 } = await supabase
            .from("zona_maestros")
            .delete()
            .eq("zona_id", zonaId)
            .eq("anio", anio)
            .in("miembro_id", quitar);
          if (e2) throw e2;
        }
        if (sumar.length) {
          const { error: e3 } = await supabase.from("zona_maestros").insert(
            sumar.map((miembro_id) => ({ zona_id: zonaId, ministerio_id: input.ministerioId, miembro_id, anio }))
          );
          if (e3) throw e3;
        }
      }
      return zonaId;
    },
    onSuccess: (_id, input) => {
      invalidarZonas(qc, input.ministerioId);
      qc.invalidateQueries({ queryKey: zonasKeys.mias, refetchType: "all" });
    },
  });
}

// Borrar solo si nunca se tomó lista: con historial, la FK de `clase_zonas` lo
// impide y se da de baja (`activa = false`).
export function useEliminarZona(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (zonaId: string) => {
      const { error } = await supabase.from("zonas").delete().eq("id", zonaId);
      if (error) {
        if (error.code === "23503")
          throw new Error("La zona ya tiene listas tomadas. Dala de baja en lugar de eliminarla.");
        throw error;
      }
    },
    onSuccess: () => {
      invalidarZonas(qc, ministerioId);
      qc.invalidateQueries({ queryKey: zonasKeys.mias, refetchType: "all" });
    },
  });
}

// Sumar a la zona a un chico que ya está registrado en Junior.
export function useAgregarAlumno(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ zonaId, miembroId }: { zonaId: string; miembroId: string }) => {
      const { error } = await supabase
        .from("zona_alumnos")
        .insert({ ministerio_id: ministerioId, zona_id: zonaId, miembro_id: miembroId });
      if (error) {
        if (error.code === "23505")
          throw new Error("Ya está en otra zona del ministerio.");
        throw error;
      }
    },
    onSuccess: () => invalidarZonas(qc, ministerioId),
  });
}

export function useEliminarDuplicadoJunior(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (miembroId: string) => {
      const { error } = await supabase.rpc("eliminar_duplicado_junior", {
        p_min: ministerioId, p_id: miembroId,
      });
      if (error) throw error;
    },
    onSuccess: () => invalidarZonas(qc, ministerioId),
  });
}

export function useCrearAlumno(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      zonaId: string;
      nombre: string;
      apellido: string | null;
      sexo: Sexo;
      fechaNacimiento: string | null;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc("crear_alumno_zona", {
        p_zona: input.zonaId,
        p_nombre: input.nombre,
        p_apellido: input.apellido,
        p_sexo: input.sexo,
        p_fecha_nacimiento: input.fechaNacimiento,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      invalidarZonas(qc, ministerioId);
    },
  });
}

// Solo los líderes pueden trasladar alumnos (0059).
export function useMoverAlumno(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ miembroId, zonaId }: { miembroId: string; zonaId: string }) => {
      const { data, error } = await supabase
        .from("zona_alumnos")
        .update({ zona_id: zonaId })
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .select("miembro_id");
      if (error) {
        if (error.code === "42501")
          throw new Error("Pedile a un líder que lo pase de zona.");
        throw error;
      }
      if (!data?.length)
        throw new Error("Pedile a un líder que lo pase de zona.");
    },
    onSuccess: () => invalidarZonas(qc, ministerioId),
  });
}

// Dar de baja de la clase. La ficha de Junior y la asistencia vieja quedan.
export function useQuitarAlumno(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (miembroId: string) => {
      const { data, error } = await supabase
        .from("zona_alumnos")
        .delete()
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .select("miembro_id");
      if (error) throw error;
      if (!data?.length) throw new Error("No tenés permiso para dar de baja a este alumno.");
    },
    onSuccess: () => invalidarZonas(qc, ministerioId),
  });
}

// Registrar o corregir la clase de una zona para la reunión del domingo: lista,
// quién la dio, ofrenda y notas (RPC `registrar_clase_zona`, 0062).
// `asistencias` es el estado final de la zona.
export function useRegistrarClase(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      zonaId: string;
      reunionId: string;
      asistencias: { miembro_id: string; presente: boolean }[];
      maestros: string[];
      ofrenda: number | null;
      notas: string | null;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc("registrar_clase_zona", {
        p_zona: input.zonaId,
        p_reunion: input.reunionId,
        p_asistencias: input.asistencias,
        p_maestros: input.maestros,
        p_ofrenda: input.ofrenda,
        p_notas: input.notas,
      });
      if (error) throw error;
      return data as string;
    },
    // También si falla: otra zona pudo haber anotado a alguien mientras tanto.
    onSettled: () => qc.invalidateQueries({ queryKey: zonasKeys.nominas(ministerioId) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: zonasKeys.clases(ministerioId), refetchType: "all" });
      qc.invalidateQueries({ queryKey: zonasKeys.personas(ministerioId) });
      // La ofrenda de la zona se suma a la de la reunión (trigger de 0055).
      qc.invalidateQueries({ queryKey: ["reuniones-ministerio"], refetchType: "all" });
    },
  });
}

// Elegir (o cambiar) un premio; `miembroId` null lo borra.
export function useGuardarPremio(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      zonaId: string;
      anio: number;
      tipo: TipoPremio;
      miembroId: string | null;
    }) => {
      if (input.miembroId) {
        const { error } = await supabase.from("premios_zona").upsert(
          {
            zona_id: input.zonaId,
            ministerio_id: ministerioId,
            anio: input.anio,
            tipo: input.tipo,
            miembro_id: input.miembroId,
          },
          { onConflict: "zona_id,anio,tipo" }
        );
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("premios_zona")
          .delete()
          .eq("zona_id", input.zonaId)
          .eq("anio", input.anio)
          .eq("tipo", input.tipo);
        if (error) throw error;
      }
    },
    onSuccess: (_r, input) =>
      qc.invalidateQueries({ queryKey: zonasKeys.premios(ministerioId, input.anio), refetchType: "all" }),
  });
}
