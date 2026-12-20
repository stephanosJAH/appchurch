import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { Evento } from "../types";

// Un evento es de toda la iglesia o de un ministerio (0044). Qué filas llegan
// lo decide la RLS (`ev_select`): lo de un ministerio "solo integrantes" no
// aparece para quien no es de ese ministerio, sin que el cliente filtre nada.

export const eventosKeys = {
  vigentes: ["eventos", "vigentes"] as const,
  admin: ["eventos", "admin"] as const,
  all: ["eventos"] as const,
  detalle: (id: string) => ["eventos", "detalle", id] as const,
  deMinisterio: (id: string, incluirPasados = false) =>
    ["eventos", "ministerio", id, incluirPasados ? "todos" : "vigentes"] as const,
};

// El ministerio dueño, para la etiqueta. `min_select` (0024) deja leer los
// ministerios activos a cualquier miembro activo, así que alcanza el embed.
const SELECT = "*, ministerio:ministerios(id, nombre, icono)";

// Incluye eventos que empezaron antes del período y siguen en curso.
export function useEventosCalendario(desde: string, finExclusivo: string) {
  return useQuery({
    queryKey: [...eventosKeys.all, "calendario", desde, finExclusivo],
    queryFn: async (): Promise<Evento[]> => {
      const { data, error } = await supabase
        .from("eventos")
        .select(SELECT)
        .gte("fecha_fin", desde)
        .lt("fecha_inicio", finExclusivo)
        .order("fecha_inicio");
      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Feed de eventos vigentes (fecha_fin >= ahora), ordenados por fecha.
export function useEventosVigentes() {
  return useQuery({
    queryKey: eventosKeys.vigentes,
    queryFn: async (): Promise<Evento[]> => {
      const { data, error } = await supabase
        .from("eventos")
        .select(SELECT)
        .gte("fecha_fin", new Date().toISOString())
        .order("fecha_inicio");
      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Todos los eventos (incluye pasados) — para gestión del admin.
export function useEventosAdmin() {
  return useQuery({
    queryKey: eventosKeys.admin,
    queryFn: async (): Promise<Evento[]> => {
      const { data, error } = await supabase
        .from("eventos")
        .select(SELECT)
        .order("fecha_inicio", { ascending: false });
      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Eventos de un ministerio. Por defecto, los próximos (agenda del detalle).
// Con `incluirPasados`, también los terminados, más recientes primero: es la
// lista de gestión de la solapa Publicaciones. La RLS solo le devuelve los
// pasados a sus líderes y al admin.
export function useEventosDeMinisterio(
  ministerioId?: string,
  { incluirPasados = false, enabled = true }: { incluirPasados?: boolean; enabled?: boolean } = {}
) {
  return useQuery({
    queryKey: eventosKeys.deMinisterio(ministerioId ?? "", incluirPasados),
    enabled: !!ministerioId && enabled,
    queryFn: async (): Promise<Evento[]> => {
      let q = supabase.from("eventos").select(SELECT).eq("ministerio_id", ministerioId!);
      if (!incluirPasados) q = q.gte("fecha_fin", new Date().toISOString());
      const { data, error } = await q.order("fecha_inicio", { ascending: !incluirPasados });
      if (error) throw error;
      return data as Evento[];
    },
  });
}

// Detalle de un evento.
export function useEvento(id: string) {
  return useQuery({
    queryKey: eventosKeys.detalle(id),
    enabled: !!id,
    queryFn: async (): Promise<Evento> => {
      const { data, error } = await supabase
        .from("eventos")
        .select(SELECT)
        .eq("id", id)
        .single();
      if (error) throw error;
      return data as Evento;
    },
  });
}

export type EventoInput = Omit<Evento, "id" | "created_at" | "creado_por" | "ministerio">;

export function useUpsertEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: Partial<EventoInput> & { id?: string }
    ): Promise<Evento> => {
      const { data, error } = await supabase
        .from("eventos")
        .upsert(input)
        .select()
        .single();
      if (error) throw error;
      return data as Evento;
    },
    // refetchType "all": el feed de Inicio, el Calendario y Eventos quedan
    // montados en segundo plano mientras se edita, y con el default
    // ("active") seguían mostrando la lista vieja hasta reiniciar la app.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eventosKeys.all, refetchType: "all" });
    },
  });
}

export function useDeleteEvento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Un DELETE que la RLS no deja pasar no da error: borra 0 filas y vuelve
      // "ok". Con líderes escribiendo, el `.select()` es lo que distingue eso
      // de un borrado real (mismo arreglo que useBorrarAnuncio).
      const { data, error } = await supabase
        .from("eventos")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        throw new Error("No se pudo eliminar el evento: no tenés permiso o ya no existe.");
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: eventosKeys.all, refetchType: "all" }),
  });
}
