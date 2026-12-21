import { useMemo } from "react";
import { formatHora } from "../date";
import { DIAS_SEMANA } from "../types";
import { useDiscipulados } from "./discipulados";

export function useOpcionesDiscipulado(enabled = true) {
  const { data, isLoading, isPending, isError, refetch } = useDiscipulados({ enabled });
  const opciones = useMemo(() => [
    { id: null, nombre: "Sin discipulado por ahora" },
    ...(data ?? []).map(d => ({
      id: d.id,
      nombre: d.nombre ?? d.descripcion_etaria ?? "Discipulado",
      detalle: DIAS_SEMANA[d.dia_semana] + " · " + formatHora(d.hora_inicio),
    })),
  ], [data]);
  return { opciones, isLoading, isPending, isError, refetch };
}
