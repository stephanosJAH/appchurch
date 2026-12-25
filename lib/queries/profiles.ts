import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "../auth";
import { borrarFotosPerfil, subirFotoPerfil } from "../storage";
import { supabase } from "../supabase";
import { Profile, RolApp, Sexo } from "../types";

export const profilesKeys = {
  all: ["profiles"] as const,
  pendientes: ["profiles", "pendientes"] as const,
  candidatos: (profileId: string) => ["profiles", "candidatos", profileId] as const,
  miembrosConCuenta: ["profiles", "miembros-con-cuenta"] as const,
  deMiembro: (miembroId: string) => ["profiles", "de-miembro", miembroId] as const,
};

// Lo mínimo que hace falta para resolver el nombre: sirve tanto para un
// `Profile` entero como para el embed `discipulador:profiles(...)`.
export type PerfilConNombre = {
  nombre_completo: string | null;
  miembro?: { nombre: string; apellido: string | null } | null;
};

// El nombre que hay que mostrar de una cuenta: el de su ficha del padrón
// (`miembros`), que es el dato que mantiene la iglesia. `nombre_completo` es lo
// que la persona tipeó al registrarse — queda de fallback para las cuentas sin
// ficha enlazada (o cuando la consulta no pidió el embed).
export function nombreDePerfil(p: PerfilConNombre | null | undefined): string | null {
  if (!p) return null;
  const m = p.miembro;
  if (m) return `${m.nombre} ${m.apellido ?? ""}`.trim();
  return p.nombre_completo;
}

// Lista de perfiles (solo admin por RLS). Útil para asignar discipulador.
// Trae embebida la ficha del padrón enlazada (nombre y apellido, nada de PII):
// la RLS de `miembros` (0014) se la muestra al admin, que es quien usa esto.
export function useProfiles() {
  return useQuery({
    queryKey: profilesKeys.all,
    queryFn: async (): Promise<Profile[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*, miembro:miembros(nombre, apellido)")
        .order("nombre_completo", { nullsFirst: false });
      if (error) throw error;
      return data as Profile[];
    },
  });
}

// Qué fichas del padrón ya están enlazadas a una cuenta de la app
// (`profiles.miembro_id`, unique desde 0018). Es la versión en lote de la RPC
// `miembro_tiene_cuenta` (0021), que resuelve de a una ficha: acá se lee
// `profiles` directo para no disparar una llamada por fila de la lista.
//
// Solo tiene sentido para admin: `prof_select` (0002) deja a los demás ver
// únicamente su propio perfil, así que para un obrero el mapa vendría casi
// vacío. Es una omisión, no una fuga — igual usalo solo en pantallas de admin.
export function useMiembrosConCuenta() {
  return useQuery({
    queryKey: profilesKeys.miembrosConCuenta,
    queryFn: async (): Promise<Map<string, string | null>> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("miembro_id, foto_path")
        .not("miembro_id", "is", null);
      if (error) throw error;
      return new Map((data ?? []).map((p) => [p.miembro_id as string, p.foto_path]));
    },
  });
}

// La cuenta enlazada a una ficha del padrón, o null si esa persona todavía no
// entra a la app. Devuelve el perfil entero (rol incluido), así que es para
// admin: `prof_select` (0002) no le muestra a nadie más el perfil ajeno, y de
// hecho un obrero recibiría null incluso para alguien de su grupo — para "¿tiene
// cuenta?" a secas está `useMiembroTieneCuenta`, que va por RPC definer (0021).
// Pasá `enabled` para no disparar una consulta que la RLS va a vaciar.
export function useCuentaDeMiembro(miembroId: string, enabled = true) {
  return useQuery({
    queryKey: profilesKeys.deMiembro(miembroId),
    enabled: enabled && !!miembroId,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("miembro_id", miembroId)
        .maybeSingle();
      if (error) throw error;
      return (data as Profile) ?? null;
    },
  });
}

// Cambiar el rol de un usuario (solo admin, RLS lo exige).
export function useUpdateRol() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, rol }: { id: string; rol: RolApp }) => {
      const { error } = await supabase.from("profiles").update({ rol }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: profilesKeys.all, refetchType: "all" });
      qc.invalidateQueries({ queryKey: profilesKeys.pendientes, refetchType: "all" });
    },
  });
}

// Cuentas recién registradas, a la espera de que un obrero/admin las habilite.
// Visible para obrero/admin por RLS (prof_obrero_ve_pendientes / prof_admin).
export function usePendientes(enabled = true) {
  return useQuery({
    queryKey: profilesKeys.pendientes,
    enabled,
    queryFn: async (): Promise<Profile[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("rol", "pendiente")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as Profile[];
    },
  });
}

// Candidato del padrón para enlazar una cuenta pendiente (RPC candidatos_para_perfil,
// 0018). Rankeados por similitud de nombre + teléfono; teléfono ya viene enmascarado
// (últimos 4 dígitos) desde el server.
export type CandidatoMiembro = {
  id: string;
  nombre: string;
  apellido: string | null;
  telefono_parcial: string | null;
  similitud: number;
};

// Busca en el padrón quién podría ser esta cuenta pendiente. Solo obrero/admin
// (lo exige la RPC). Se dispara al abrir una cuenta en la aprobación, no en la lista.
export function useCandidatosParaPerfil(profileId: string | null, enabled = true) {
  return useQuery({
    queryKey: profilesKeys.candidatos(profileId ?? ""),
    enabled: enabled && !!profileId,
    queryFn: async (): Promise<CandidatoMiembro[]> => {
      const { data, error } = await supabase.rpc("candidatos_para_perfil", {
        p_profile_id: profileId,
      });
      if (error) throw error;
      return (data ?? []) as CandidatoMiembro[];
    },
  });
}

// Búsqueda libre en el padrón al aprobar (RPC buscar_padron_para_aprobar, 0049):
// para cuando la ficha no salió entre los candidatos automáticos. Incluye a los
// dados de baja (`activo = false`) a propósito, como 0018. La RPC exige 2
// caracteres; acá se replica para no disparar la llamada al primer tecleo.
export type ResultadoPadron = Omit<CandidatoMiembro, "similitud"> & {
  activo: boolean;
  similitud: number;
};

export function useBuscarPadronParaAprobar(texto: string) {
  const busqueda = texto.trim();
  return useQuery({
    queryKey: [...profilesKeys.all, "buscar-padron", busqueda] as const,
    enabled: busqueda.length >= 2,
    // Mientras llega la respuesta de la tecla nueva se ven los resultados de la
    // anterior, atenuados, en vez de un parpadeo de carga por cada letra.
    placeholderData: (anterior) => anterior,
    queryFn: async (): Promise<ResultadoPadron[]> => {
      const { data, error } = await supabase.rpc("buscar_padron_para_aprobar", {
        p_texto: busqueda,
      });
      if (error) throw error;
      return (data ?? []) as ResultadoPadron[];
    },
  });
}

export type ResolverIdentidadInput =
  | { profileId: string; miembroId: string }
  | {
      profileId: string;
      nuevaFicha: {
        nombre: string;
        apellido: string | null;
        sexo: Sexo;
        fecha_nacimiento: string | null;
        telefono: string | null;
      };
    };

// Resuelve la identidad de una cuenta pendiente (enlaza a una ficha existente
// del padrón, o crea una nueva) y la activa a 'miembro' en el mismo paso
// atómico (RPC resolver_identidad_pendiente, 0018). Reemplaza el viejo
// "activar" que solo cambiaba el rol sin tocar profiles.miembro_id.
export function useResolverIdentidad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ResolverIdentidadInput) => {
      const { error } = await supabase.rpc("resolver_identidad_pendiente", {
        p_profile_id: input.profileId,
        p_miembro_id: "miembroId" in input ? input.miembroId : null,
        p_nombre: "nuevaFicha" in input ? input.nuevaFicha.nombre : null,
        p_apellido: "nuevaFicha" in input ? input.nuevaFicha.apellido : null,
        p_sexo: "nuevaFicha" in input ? input.nuevaFicha.sexo : null,
        p_fecha_nacimiento: "nuevaFicha" in input ? input.nuevaFicha.fecha_nacimiento : null,
        p_telefono: "nuevaFicha" in input ? input.nuevaFicha.telefono : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: profilesKeys.pendientes, refetchType: "all" });
      qc.invalidateQueries({ queryKey: profilesKeys.all, refetchType: "all" });
      // El nuevo miembro (enlazado o creado) puede aparecer en el directorio.
      qc.invalidateQueries({ queryKey: ["directorio"] });
    },
  });
}

// Borra la cuenta de quien llama (RPC eliminar_mi_cuenta, 0037): login y
// perfil. La ficha del padrón queda, es de la iglesia. No hay `onSuccess` de
// caché: el signOut dispara SIGNED_OUT y `lib/auth.tsx` borra todas las
// queries. `scope: "local"` porque las sesiones del servidor ya se fueron con
// el usuario y un signOut global devolvería error.
//
// La foto se borra ANTES: el bucket es público y sin sesión ya no se podría
// (Storage no se limpia con el cascade). Si falla no se sigue, para no dejar
// la cara de alguien publicada con la cuenta ya borrada. A cambio, si después
// la RPC rechaza el borrado (último admin), la persona se queda sin foto.
export function useEliminarMiCuenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (userId) {
        const { error: errorFoto } = await supabase
          .from("profiles")
          .update({ foto_path: null })
          .eq("id", userId);
        if (errorFoto) throw errorFoto;
        await borrarFotosPerfil(userId);
      }
      const { error } = await supabase.rpc("eliminar_mi_cuenta");
      if (error) throw error;
      await supabase.auth.signOut({ scope: "local" });
    },
    onError: () => {
      qc.invalidateQueries({ queryKey: ["auth", "profile"] });
    },
  });
}

// Pone (`foto`) o quita (null) la foto de perfil de la propia cuenta. Primero
// sube y guarda, y recién después borra la anterior: si algo falla en el medio,
// la persona conserva la foto que tenía. Al reemplazar, un borrado fallido solo
// deja un archivo viejo que se lleva el próximo cambio; al quitar, sí es un
// error, porque pidió que la foto deje de estar publicada.
export function useGuardarFotoPerfil() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, foto }: { userId: string; foto: ArrayBuffer | null }) => {
      const path = foto ? await subirFotoPerfil(userId, foto) : null;
      const { error } = await supabase
        .from("profiles")
        .update({ foto_path: path })
        .eq("id", userId);
      if (error) throw error;
      if (path) await borrarFotosPerfil(userId, path).catch(() => {});
      else await borrarFotosPerfil(userId);
    },
    onSuccess: (_data, { userId }) => {
      qc.invalidateQueries({ queryKey: authKeys.profile(userId) });
      qc.invalidateQueries({ queryKey: ["directorio"] });
    },
  });
}
