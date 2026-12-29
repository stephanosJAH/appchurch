import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { CandidatoDiscipulado, Participacion, Sexo } from "../types";

export const participacionesKeys = {
  padron: ["participaciones", "padron"] as const,
  byDiscipulado: (discipuladoId: string) =>
    ["participaciones", discipuladoId] as const,
  // Cuelga de la key del grupo a propósito: invalidar el roster después de
  // sumar a alguien también rehace la búsqueda, que ahora tiene que excluirlo.
  candidatos: (discipuladoId: string, texto: string) =>
    ["participaciones", discipuladoId, "candidatos", texto] as const,
};

// Traer solo los vínculos del padrón, sin pedir un roster por grupo.
// Paginar por id evita perder asignaciones al alcanzar el límite de Supabase.
export function useParticipacionesPadron() {
  return useQuery({
    queryKey: participacionesKeys.padron,
    queryFn: async () => {
      const vinculos: { miembro_id: string; discipulado_id: string }[] = [];
      const limite = 500;
      for (let inicio = 0; ; inicio += limite) {
        const { data, error } = await supabase.from("participaciones")
          .select("miembro_id, discipulado_id")
          .eq("activo", true)
          .order("id")
          .range(inicio, inicio + limite - 1);
        if (error) throw error;
        vinculos.push(...data);
        if (data.length < limite) return vinculos;
      }
    },
  });
}

// Lista de discípulos (participaciones) de un discipulado, con datos del miembro.
export function useParticipaciones(discipuladoId: string) {
  return useQuery({
    queryKey: participacionesKeys.byDiscipulado(discipuladoId),
    enabled: !!discipuladoId,
    queryFn: async (): Promise<Participacion[]> => {
      const { data, error } = await supabase
        .from("participaciones")
        .select("*, miembro:miembros!inner(*)")
        .eq("discipulado_id", discipuladoId)
        .eq("activo", true);
      if (error) throw error;
      return (data as Participacion[]).sort((a, b) =>
        (a.miembro?.nombre ?? "").localeCompare(b.miembro?.nombre ?? "")
      );
    },
  });
}

// Buscar en el padrón a quién sumar (RPC `candidatos_para_discipulado`, 0028).
// Va por RPC porque la RLS de `miembros` (0014) solo deja leer al admin y al
// discipulador de esa persona: justo a nadie que todavía no la tenga en su
// grupo. La RPC exige 2 caracteres; acá se replica para no llamarla al primer
// tecleo.
export function useCandidatosDiscipulado(discipuladoId: string, texto = "") {
  const busqueda = texto.trim();
  return useQuery({
    queryKey: participacionesKeys.candidatos(discipuladoId, busqueda),
    enabled: !!discipuladoId && busqueda.length >= 2,
    queryFn: async (): Promise<CandidatoDiscipulado[]> => {
      const { data, error } = await supabase.rpc("candidatos_para_discipulado", {
        p_discipulado: discipuladoId,
        p_texto: busqueda,
      });
      if (error) throw error;
      return (data ?? []) as CandidatoDiscipulado[];
    },
  });
}

// Sumar un miembro existente al grupo. Insert directo: la policy `part_all`
// (0002) ya autoriza al líder del grupo, y el upsert reactiva a quien había
// sido desasociado en vez de chocar contra el unique.
export function useAgregarParticipacion(discipuladoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (miembroId: string) => {
      const { error } = await supabase
        .from("participaciones")
        .upsert(
          { discipulado_id: discipuladoId, miembro_id: miembroId, activo: true },
          { onConflict: "discipulado_id,miembro_id" }
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: participacionesKeys.padron });
      return qc.invalidateQueries({
        queryKey: participacionesKeys.byDiscipulado(discipuladoId),
      });
    },
  });
}

// Un solo upsert para las dos puntas del cambio. Si falla el alta, la baja
// también se revierte. El conflicto por grupo y miembro conserva el historial.
export function useCambiarDiscipulados(miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ quitar, sumar }: { quitar: string[]; sumar: string[] }) => {
      const filas = [
        ...quitar.map(discipulado_id => ({ discipulado_id, miembro_id: miembroId, activo: false })),
        ...sumar.map(discipulado_id => ({ discipulado_id, miembro_id: miembroId, activo: true })),
      ];
      if (!filas.length) return;
      const { error } = await supabase.from("participaciones")
        .upsert(filas, { onConflict: "discipulado_id,miembro_id" });
      if (error) throw error;
    },
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["participaciones"], refetchType: "all" }),
      qc.invalidateQueries({ queryKey: ["mi-grupo"] }),
    ]),
  });
}

export type ParticipacionDeMiembro = {
  id: string;
  discipulado_id: string;
  discipulado: {
    nombre: string | null;
    descripcion_etaria: string | null;
    discipulador_id: string | null;
  } | null;
};

// Participaciones activas de un miembro, con el nombre y el líder de cada
// grupo. El RLS ya filtra: un discipulador solo ve las de SUS grupos; el
// admin, todas.
export function useParticipacionesDeMiembro(miembroId: string) {
  return useQuery({
    queryKey: ["participaciones", "de-miembro", miembroId],
    enabled: !!miembroId,
    queryFn: async (): Promise<ParticipacionDeMiembro[]> => {
      const { data, error } = await supabase
        .from("participaciones")
        .select(
          "id, discipulado_id, discipulado:discipulados(nombre, descripcion_etaria, discipulador_id)"
        )
        .eq("miembro_id", miembroId)
        .eq("activo", true);
      if (error) throw error;
      return (data ?? []) as unknown as ParticipacionDeMiembro[];
    },
  });
}

// Desasociar (baja lógica) a alguien de un grupo: activo = false. Hay dos
// botones: en la ficha del miembro (app/miembro/[id].tsx), donde una persona
// puede estar en más de un grupo, y en el roster del grupo
// (app/discipulado/discipulos.tsx). Por eso la participación se elige en cada
// llamada y no al crear el hook.
//
// Invalida toda la rama `participaciones`: además del roster del grupo hay que
// rehacer la lista de grupos de esa persona. `refetchType: "all"` para que la
// pantalla del roster, que quedó atrás en el stack, ya esté al día al volver.
export function useDesasociarParticipacion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (participacionId: string) => {
      const { error } = await supabase
        .from("participaciones")
        .update({ activo: false })
        .eq("id", participacionId);
      if (error) throw error;
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["participaciones"], refetchType: "all" }),
  });
}

// Igual que useAgregarDiscipuloNuevo pero el discipulado se elige por llamada
// (para formularios donde el grupo es un campo más, ej. alta de miembro admin).
export function useCrearMiembroEnDiscipulado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      discipuladoId: string;
      nombre: string;
      apellido?: string | null;
      sexo: Sexo;
      telefono?: string | null;
      email?: string | null;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc("agregar_discipulo", {
        p_discipulado_id: input.discipuladoId,
        p_nombre: input.nombre,
        p_apellido: input.apellido ?? null,
        p_sexo: input.sexo,
        p_telefono: input.telefono ?? null,
        p_email: input.email ?? null,
      });
      if (error) throw error;
      return data as string; // miembro_id
    },
    onSuccess: (_id, { discipuladoId }) => {
      qc.invalidateQueries({
        queryKey: participacionesKeys.byDiscipulado(discipuladoId),
      });
      qc.invalidateQueries({ queryKey: participacionesKeys.padron });
      qc.invalidateQueries({ queryKey: ["miembros"] });
    },
  });
}

// Crear un discípulo nuevo (miembro + participación) vía RPC agregar_discipulo.
export function useAgregarDiscipuloNuevo(discipuladoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      nombre: string;
      apellido?: string | null;
      sexo: Sexo;
      telefono?: string | null;
      email?: string | null;
    }): Promise<string> => {
      const { data, error } = await supabase.rpc("agregar_discipulo", {
        p_discipulado_id: discipuladoId,
        p_nombre: input.nombre,
        p_apellido: input.apellido ?? null,
        p_sexo: input.sexo,
        p_telefono: input.telefono ?? null,
        p_email: input.email ?? null,
      });
      if (error) throw error;
      return data as string; // miembro_id
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: participacionesKeys.byDiscipulado(discipuladoId),
      });
      qc.invalidateQueries({ queryKey: participacionesKeys.padron });
      qc.invalidateQueries({ queryKey: ["miembros"] });
    },
  });
}
