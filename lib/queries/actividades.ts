import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { Actividad } from "../types";

// Una actividad es de toda la iglesia o de un ministerio (0044). Qué filas
// llegan lo decide la RLS (`act_select`), igual que en eventos.ts.

export const actividadesKeys = {
  activas: ["actividades", "activas"] as const,
  admin: ["actividades", "admin"] as const,
  all: ["actividades"] as const,
  detalle: (id: string) => ["actividades", "detalle", id] as const,
  deMinisterio: (id: string) => ["actividades", "ministerio", id] as const,
};

const SELECT = "*, ministerio:ministerios(id, nombre, icono)";

// Feed de actividades vigentes (activa = true), ordenadas por hora de inicio.
export function useActividadesActivas() {
  return useQuery({
    queryKey: actividadesKeys.activas,
    queryFn: async (): Promise<Actividad[]> => {
      const { data, error } = await supabase
        .from("actividades")
        .select(SELECT)
        .eq("activa", true)
        .order("hora_inicio");
      if (error) throw error;
      return data as Actividad[];
    },
  });
}

// Todas las actividades (incluye inactivas) — para gestión del admin.
export function useActividadesAdmin() {
  return useQuery({
    queryKey: actividadesKeys.admin,
    queryFn: async (): Promise<Actividad[]> => {
      const { data, error } = await supabase
        .from("actividades")
        .select(SELECT)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Actividad[];
    },
  });
}

// Actividades de un ministerio, para la agenda de su detalle. Sin filtro de
// `activa`: a sus líderes la RLS también les devuelve las dadas de baja, para
// que las puedan reactivar; al resto, solo las activas.
export function useActividadesDeMinisterio(ministerioId?: string) {
  return useQuery({
    queryKey: actividadesKeys.deMinisterio(ministerioId ?? ""),
    enabled: !!ministerioId,
    queryFn: async (): Promise<Actividad[]> => {
      const { data, error } = await supabase
        .from("actividades")
        .select(SELECT)
        .eq("ministerio_id", ministerioId!)
        .order("hora_inicio");
      if (error) throw error;
      return data as Actividad[];
    },
  });
}

// Detalle de una actividad recurrente.
export function useActividad(id: string) {
  return useQuery({
    queryKey: actividadesKeys.detalle(id),
    enabled: !!id,
    queryFn: async (): Promise<Actividad> => {
      const { data, error } = await supabase
        .from("actividades")
        .select(SELECT)
        .eq("id", id)
        .single();
      if (error) throw error;
      return data as Actividad;
    },
  });
}

export type ActividadInput = Omit<Actividad, "id" | "created_at" | "creado_por" | "ministerio">;

export function useUpsertActividad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: Partial<ActividadInput> & { id?: string }
    ): Promise<Actividad> => {
      const { data, error } = await supabase
        .from("actividades")
        .upsert(input)
        .select()
        .single();
      if (error) throw error;
      return data as Actividad;
    },
    onSuccess: () => {
      // refetchType "all": refresca también el feed y el calendario, montados
      // en segundo plano (igual que en eventos.ts).
      qc.invalidateQueries({ queryKey: actividadesKeys.all, refetchType: "all" });
    },
  });
}

// Borrado físico: solo el admin (`act_delete`, 0044). Un líder da de baja con
// `activa = false`.
export function useDeleteActividad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Ver useDeleteEvento: sin el `.select()`, un DELETE frenado por la RLS
      // parece exitoso.
      const { data, error } = await supabase
        .from("actividades")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        throw new Error("No se pudo eliminar la actividad: no tenés permiso o ya no existe.");
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: actividadesKeys.all, refetchType: "all" }),
  });
}
