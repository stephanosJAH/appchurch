import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { ContactoAlumno, CuidadosAlumno, FichaAlumno, ImagenAlumno, Sexo } from "../types";

// Ficha individual de un alumno de junior (0057, UPA-36). Los contactos y
// cuidados son datos reservados de un menor: se piden de a un alumno y solo
// desde su ficha. No sumarlos a `personas_de_zonas` ni a ningún listado.

export const fichaKeys = {
  alumno: (ministerioId: string, miembroId: string) =>
    ["ministerios", ministerioId, "alumno", miembroId] as const,
};

export type DatosAlumno = {
  nombre: string;
  apellido: string | null;
  sexo: Sexo;
  fecha_nacimiento: string | null;
};

export type InscripcionAlumno = { ministerioId: string; zonaId: string; miembroId: string };

export function useEdicionAlumno({ ministerioId, zonaId, miembroId }: InscripcionAlumno, enabled: boolean) {
  const qc = useQueryClient();
  const params = { p_ministerio: ministerioId, p_zona: zonaId, p_miembro: miembroId };
  const datos = useQuery({
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "edicion", zonaId],
    enabled,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<DatosAlumno | null> => {
      const { data, error } = await supabase.rpc("datos_alumno_edicion", params).maybeSingle();
      if (error) throw error;
      return data as DatosAlumno | null;
    },
  });
  const guardar = useMutation({
    mutationFn: async (alumno: DatosAlumno) => {
      const { error } = await supabase.rpc("editar_alumno_zona", {
        ...params,
        p_nombre: alumno.nombre.trim(),
        p_apellido: alumno.apellido?.trim() || null,
        p_sexo: alumno.sexo,
        p_nacimiento: alumno.fecha_nacimiento,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ministerios", ministerioId, "zonas-personas"] }),
        qc.invalidateQueries({ queryKey: fichaKeys.alumno(ministerioId, miembroId), refetchType: "none" }),
        qc.invalidateQueries({ queryKey: ["miembros"] }),
        qc.invalidateQueries({ queryKey: ["participaciones"] }),
        qc.invalidateQueries({ queryKey: ["zonas"] }),
      ]);
    },
  });
  return { datos, guardar };
}

// Se pide siempre al entrar: la mueven listas, premios y traslados.
const FRESCA = { refetchOnMount: "always" } as const;

export function useFichaAlumno(ministerioId: string, miembroId: string, enabled: boolean) {
  return useQuery({
    ...FRESCA,
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "resumen"],
    enabled,
    queryFn: async (): Promise<FichaAlumno> => {
      const { data, error } = await supabase.rpc("ficha_alumno_zona", {
        p_ministerio: ministerioId,
        p_miembro: miembroId,
      });
      if (error) throw error;
      return data as FichaAlumno;
    },
  });
}

export function useContactosAlumno(ministerioId: string, miembroId: string, enabled: boolean) {
  return useQuery({
    ...FRESCA,
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "contactos"],
    enabled,
    queryFn: async (): Promise<ContactoAlumno[]> => {
      const { data, error } = await supabase
        .from("alumno_contactos")
        .select("id, ministerio_id, miembro_id, nombre, vinculo, telefono, es_responsable, es_emergencia, puede_retirar")
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .order("es_responsable", { ascending: false })
        .order("nombre");
      if (error) throw error;
      return (data ?? []) as ContactoAlumno[];
    },
  });
}

export function useCuidadosAlumno(ministerioId: string, miembroId: string, enabled: boolean) {
  return useQuery({
    ...FRESCA,
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "cuidados"],
    enabled,
    queryFn: async (): Promise<CuidadosAlumno | null> => {
      const { data, error } = await supabase
        .from("alumno_cuidados")
        .select("alergias, cuidados")
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .maybeSingle();
      if (error) throw error;
      return data as CuidadosAlumno | null;
    },
  });
}

export function useImagenAlumno(ministerioId: string, miembroId: string, enabled: boolean) {
  return useQuery({
    ...FRESCA,
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "imagen"],
    enabled,
    queryFn: async (): Promise<ImagenAlumno | null> => {
      const { data, error } = await supabase
        .from("alumno_imagen")
        .select("autorizado, updated_at")
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .maybeSingle();
      if (error) throw error;
      return data as ImagenAlumno | null;
    },
  });
}

// Hobbies y actividades que le gustan (0065). Null = sin cargar.
export function useGustosAlumno(ministerioId: string, miembroId: string, enabled: boolean) {
  return useQuery({
    ...FRESCA,
    queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "gustos"],
    enabled,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from("alumno_gustos")
        .select("gustos")
        .eq("ministerio_id", ministerioId)
        .eq("miembro_id", miembroId)
        .maybeSingle();
      if (error) throw error;
      return (data?.gustos as string | null | undefined) ?? null;
    },
  });
}

function sinPermiso(error: { code?: string }) {
  return error.code === "42501"
    ? new Error("Solo el maestro titular de su zona y los líderes pueden cambiar estos datos.")
    : error;
}

export function useGuardarContacto(ministerioId: string, miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...campos }: Omit<ContactoAlumno, "id" | "ministerio_id" | "miembro_id"> & { id?: string }) => {
      const tabla = supabase.from("alumno_contactos");
      const { error } = await (id
        ? tabla.update(campos).eq("id", id)
        : tabla.insert({ ...campos, ministerio_id: ministerioId, miembro_id: miembroId })
      ).select("id").single();
      if (error) throw sinPermiso(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: fichaKeys.alumno(ministerioId, miembroId), refetchType: "all" }),
  });
}

export function useEliminarContacto(ministerioId: string, miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumno_contactos").delete().eq("id", id).select("id").single();
      if (error) throw sinPermiso(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: fichaKeys.alumno(ministerioId, miembroId), refetchType: "all" }),
  });
}

export function useGuardarGustos(ministerioId: string, miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (gustos: string | null) => {
      const { error } = await supabase
        .from("alumno_gustos")
        .upsert(
          { gustos, ministerio_id: ministerioId, miembro_id: miembroId },
          { onConflict: "ministerio_id,miembro_id" }
        );
      if (error) throw sinPermiso(error);
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "gustos"], refetchType: "all" }),
  });
}

export function useGuardarImagen(ministerioId: string, miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (autorizado: boolean) => {
      const { error } = await supabase
        .from("alumno_imagen")
        .upsert(
          { autorizado, ministerio_id: ministerioId, miembro_id: miembroId },
          { onConflict: "ministerio_id,miembro_id" }
        );
      if (error) throw sinPermiso(error);
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: [...fichaKeys.alumno(ministerioId, miembroId), "imagen"], refetchType: "all" }),
  });
}

export function useGuardarCuidados(ministerioId: string, miembroId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (campos: CuidadosAlumno) => {
      const { error } = await supabase
        .from("alumno_cuidados")
        .upsert(
          { ...campos, ministerio_id: ministerioId, miembro_id: miembroId },
          { onConflict: "ministerio_id,miembro_id" }
        );
      if (error) throw sinPermiso(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: fichaKeys.alumno(ministerioId, miembroId), refetchType: "all" }),
  });
}
