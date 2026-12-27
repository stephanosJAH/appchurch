import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { EstadoInventario, GrupoMinisterio, ItemInventario } from "../types";

// Grupos de trabajo e inventario de un ministerio (0050, UPA-5). Las dos cosas
// las ven y gestionan solo los líderes del ministerio y el admin: la RLS
// (`mingrupo_all`, `mininv_all`) hace el corte, igual que con el roster. Por
// eso los hooks reciben `enabled`: sin permiso, la consulta volvería vacía y
// quedaría cacheada como "no hay nada".
//
// Los grupos son la base de las zonas de junior (UPA-7): integrantes con
// `responsable` (los maestros de la zona). Ver el encabezado de 0050.

export const gruposMinisterioKeys = {
  grupos: (ministerioId: string) => ["ministerios", ministerioId, "grupos"] as const,
  inventario: (ministerioId: string) => ["ministerios", ministerioId, "inventario"] as const,
};

/* ============================ Grupos ============================ */

export function useGruposMinisterio(ministerioId?: string, enabled = true) {
  return useQuery({
    queryKey: gruposMinisterioKeys.grupos(ministerioId ?? ""),
    enabled: enabled && !!ministerioId,
    queryFn: async (): Promise<GrupoMinisterio[]> => {
      const { data, error } = await supabase
        .from("ministerio_grupos")
        .select("*, integrantes:ministerio_grupo_integrantes(miembro_id, responsable)")
        .eq("ministerio_id", ministerioId)
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as GrupoMinisterio[];
    },
  });
}

export type GuardarGrupoInput = {
  ministerioId: string;
  grupoId?: string | null;
  nombre: string;
  descripcion: string | null;
  integrantes: { miembro_id: string; responsable: boolean }[];
};

// Alta o edición con la lista completa (RPC `guardar_grupo_ministerio`, 0050):
// el payload es el estado final, así que quien no viene sale del grupo.
export function useGuardarGrupo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GuardarGrupoInput): Promise<string> => {
      const { data, error } = await supabase.rpc("guardar_grupo_ministerio", {
        p_ministerio_id: input.ministerioId,
        p_grupo_id: input.grupoId ?? null,
        p_nombre: input.nombre,
        p_descripcion: input.descripcion,
        p_integrantes: input.integrantes,
      });
      if (error) {
        // El unique de nombre por ministerio, con un mensaje que se entienda.
        if (error.code === "23505") throw new Error("Ya hay un grupo con ese nombre en el ministerio.");
        throw error;
      }
      return data as string;
    },
    onSuccess: (_id, input) =>
      qc.invalidateQueries({
        queryKey: gruposMinisterioKeys.grupos(input.ministerioId),
        refetchType: "all",
      }),
  });
}

// Delete real: hoy un grupo no tiene historial propio (ver 0050).
export function useEliminarGrupo(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (grupoId: string) => {
      const { error } = await supabase.from("ministerio_grupos").delete().eq("id", grupoId);
      if (error) throw error;
    },
    onSuccess: () =>
      qc.invalidateQueries({
        queryKey: gruposMinisterioKeys.grupos(ministerioId),
        refetchType: "all",
      }),
  });
}

/* ============================ Inventario ============================ */

export const ESTADOS_INVENTARIO: { valor: EstadoInventario; titulo: string }[] = [
  { valor: "bueno", titulo: "En uso" },
  { valor: "a_reparar", titulo: "A reparar" },
  { valor: "baja", titulo: "De baja" },
];

export function useInventarioMinisterio(ministerioId?: string, enabled = true) {
  return useQuery({
    queryKey: gruposMinisterioKeys.inventario(ministerioId ?? ""),
    enabled: enabled && !!ministerioId,
    queryFn: async (): Promise<ItemInventario[]> => {
      const { data, error } = await supabase
        .from("ministerio_inventario")
        .select("*")
        .eq("ministerio_id", ministerioId)
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as ItemInventario[];
    },
  });
}

export type ItemInventarioInput = {
  id?: string;
  ministerio_id: string;
  nombre: string;
  cantidad: number;
  estado: EstadoInventario;
  ubicacion: string | null;
  notas: string | null;
};

export function useUpsertItemInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ItemInventarioInput): Promise<ItemInventario> => {
      const { data, error } = await supabase
        .from("ministerio_inventario")
        .upsert(input)
        .select()
        .single();
      if (error) throw error;
      return data as ItemInventario;
    },
    onSuccess: (_item, input) =>
      qc.invalidateQueries({
        queryKey: gruposMinisterioKeys.inventario(input.ministerio_id),
        refetchType: "all",
      }),
  });
}

// Para lo cargado por error. Lo que se rompió o se donó va con estado «De baja».
export function useEliminarItemInventario(ministerioId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (itemId: string) => {
      const { error } = await supabase.from("ministerio_inventario").delete().eq("id", itemId);
      if (error) throw error;
    },
    onSuccess: () =>
      qc.invalidateQueries({
        queryKey: gruposMinisterioKeys.inventario(ministerioId),
        refetchType: "all",
      }),
  });
}
