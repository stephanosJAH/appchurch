import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth";
import { supabase } from "../supabase";
import { NotaPredica, Predica } from "../types";
import { reunionesGeneralesKeys } from "./reunionesGenerales";

// Prédicas (0046): la cara pública de la reunión general — resumen, video y
// PDF — y las notas privadas de cada persona.
//
// La lectura va directo a la tabla: la RLS ya hace los cortes (miembros
// activos ven las publicadas; quien puede publicar, también los borradores;
// cada nota solo la ve su dueño). La escritura de una prédica va por la RPC
// `registrar_reunion_con_predica`, que guarda también la asistencia.
// `puedoPublicar` es para mostrar u ocultar botones, nunca un candado.

export const predicasKeys = {
  all: ["predicas"] as const,
  listado: ["predicas", "listado"] as const,
  detalle: (id: string) => ["predicas", "detalle", id] as const,
  puedoPublicar: (userId: string) => ["predicas", "puedo-publicar", userId] as const,
  // Por cuenta: si alguien cierra sesión y entra otro en el mismo teléfono, la
  // caché no le muestra la nota del anterior.
  nota: (userId: string, predicaId: string) => ["predicas", "nota", userId, predicaId] as const,
};

const COLUMNAS =
  "id, fecha, titulo, predicador, cita_biblica, resumen, video_id, pdf_path, publicada, publicada_en, created_at, updated_at";

// Todas las que la persona puede ver, de la más nueva a la más vieja. Para un
// miembro son las publicadas; quien publica ve también sus borradores.
export function usePredicas() {
  return useQuery({
    queryKey: predicasKeys.listado,
    queryFn: async (): Promise<Predica[]> => {
      const { data, error } = await supabase
        .from("predicas")
        .select(COLUMNAS)
        .order("fecha", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Predica[];
    },
  });
}

export function usePredica(id: string | undefined) {
  return useQuery({
    queryKey: predicasKeys.detalle(id ?? ""),
    enabled: !!id,
    queryFn: async (): Promise<Predica | null> => {
      const { data, error } = await supabase
        .from("predicas")
        .select(COLUMNAS)
        .eq("id", id as string)
        .maybeSingle();
      if (error) throw error;
      return (data as Predica | null) ?? null;
    },
  });
}

// ¿Puedo cargar y publicar prédicas? Admin o líder del equipo de medios
// (`puede_publicar_predicas()`, 0046). Gate de UI: la RLS corta igual.
export function usePuedoPublicarPredicas() {
  const { session } = useAuth();
  const userId = session?.user?.id ?? "";
  const { data = false, isLoading } = useQuery({
    queryKey: predicasKeys.puedoPublicar(userId),
    enabled: !!userId,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.rpc("puede_publicar_predicas");
      if (error) throw error;
      return data === true;
    },
  });
  return { puedoPublicar: data, isLoading };
}

export type ReunionConPredicaInput = {
  id: string | null; // null -> alta
  fecha: string;
  titulo: string;
  predicador: string | null;
  cita_biblica: string | null;
  resumen: string | null;
  video_id: string | null;
  pdf_path: string | null;
  publicada: boolean;
  asistencias: { miembro_id: string; presente: boolean }[];
  // true si el formulario precargó la asistencia guardada: la lista manda.
  reemplazarAsistencia: boolean;
};

// La reunión del domingo desde medios (0047): la prédica y la asistencia de la
// reunión general en una sola transacción. Es el único camino de escritura de
// `predicas`; la auditoría la pone el trigger. Devuelve el id de la prédica.
export function useRegistrarReunionConPredica() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ReunionConPredicaInput): Promise<string> => {
      const { data, error } = await supabase.rpc("registrar_reunion_con_predica", {
        p_predica_id: input.id,
        p_fecha: input.fecha,
        p_titulo: input.titulo,
        p_predicador: input.predicador,
        p_cita_biblica: input.cita_biblica,
        p_resumen: input.resumen,
        p_video_id: input.video_id,
        p_pdf_path: input.pdf_path,
        p_publicada: input.publicada,
        p_asistencias: input.asistencias,
        p_reemplazar_asistencia: input.reemplazarAsistencia,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: predicasKeys.all, refetchType: "all" });
      // La asistencia cae en la reunión general: el historial del admin también.
      qc.invalidateQueries({ queryKey: reunionesGeneralesKeys.all, refetchType: "all" });
    },
  });
}

export type PersonaPadron = { id: string; nombre: string; apellido: string | null };

// Padrón activo para el checklist: solo id y nombre (`padron_para_asistencia`,
// 0047). Medios no lee la tabla `miembros`, que trae teléfono, email y notas.
export function usePadronAsistencia(enabled = true) {
  return useQuery({
    queryKey: [...predicasKeys.all, "padron"] as const,
    enabled,
    queryFn: async (): Promise<PersonaPadron[]> => {
      const { data, error } = await supabase.rpc("padron_para_asistencia");
      if (error) throw error;
      return (data ?? []) as PersonaPadron[];
    },
  });
}

// Asistencia ya guardada en la reunión general de esa fecha.
export function useAsistenciaDeReunion(fecha: string | undefined) {
  return useQuery({
    queryKey: [...predicasKeys.all, "asistencia", fecha ?? ""] as const,
    enabled: !!fecha,
    queryFn: async (): Promise<{ miembro_id: string; presente: boolean }[]> => {
      const { data, error } = await supabase.rpc("asistencia_de_reunion_general", {
        p_fecha: fecha as string,
      });
      if (error) throw error;
      return (data ?? []) as { miembro_id: string; presente: boolean }[];
    },
  });
}

// Solo prospera sin notas: con notas, la FK (`on delete restrict`) lo impide y
// lo que corresponde es despublicarla.
export function useBorrarPredica() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await supabase.from("predicas").delete().eq("id", id);
      if (error) {
        if (error.code === "23503") {
          throw new Error(
            "Hay personas que ya tomaron notas en esta prédica, así que no se puede borrar. Despublicala para ocultarla."
          );
        }
        throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: predicasKeys.all, refetchType: "all" }),
  });
}

/* ============================ Notas ============================ */

export function useMiNota(predicaId: string | undefined) {
  const { session } = useAuth();
  const userId = session?.user?.id ?? "";
  return useQuery({
    queryKey: predicasKeys.nota(userId, predicaId ?? ""),
    enabled: !!userId && !!predicaId,
    queryFn: async (): Promise<NotaPredica | null> => {
      const { data, error } = await supabase
        .from("notas_predica")
        .select("predica_id, texto, updated_at")
        .eq("predica_id", predicaId as string)
        .eq("profile_id", userId)
        .maybeSingle();
      if (error) throw error;
      return (data as NotaPredica | null) ?? null;
    },
  });
}

// Guarda la nota entera (una por persona y prédica). Una nota vaciada se borra
// en vez de quedar como fila en blanco. Escribe en la caché lo que devolvió la
// base, sin invalidar: un refetch en medio de la escritura podría pisar el
// texto que la persona sigue tipeando.
export function useGuardarNota(predicaId: string) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user?.id ?? "";
  return useMutation({
    mutationFn: async (texto: string): Promise<NotaPredica | null> => {
      if (!userId) throw new Error("No hay sesión");
      if (!texto.trim()) {
        const { error } = await supabase
          .from("notas_predica")
          .delete()
          .eq("predica_id", predicaId)
          .eq("profile_id", userId);
        if (error) throw error;
        return null;
      }
      const { data, error } = await supabase
        .from("notas_predica")
        .upsert({ profile_id: userId, predica_id: predicaId, texto })
        .select("predica_id, texto, updated_at")
        .single();
      if (error) throw error;
      return data as NotaPredica;
    },
    onSuccess: (nota) => qc.setQueryData(predicasKeys.nota(userId, predicaId), nota),
  });
}
