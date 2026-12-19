// Pausa de un discipulado (0048): un rango de fechas sin reuniones esperadas
// —vacaciones, receso— sin dar de baja el grupo. La regla vive solo acá; las
// pantallas preguntan con estas funciones en vez de comparar fechas a mano.

import { addDays, fechaToDate, proximaReunion, toISODate } from "./date";

export type ConPausa = {
  pausa_desde: string | null;
  pausa_hasta: string | null;
  pausa_motivo?: string | null;
};

// ¿La fecha "YYYY-MM-DD" cae dentro de la pausa? `pausa_hasta` es inclusive;
// sin `pausa_hasta` la pausa sigue abierta.
export function enPausaEl(g: ConPausa, fechaISO: string): boolean {
  if (!g.pausa_desde) return false;
  if (fechaISO < g.pausa_desde) return false;
  return !g.pausa_hasta || fechaISO <= g.pausa_hasta;
}

export function enPausaHoy(g: ConPausa): boolean {
  return enPausaEl(g, toISODate(new Date()));
}

// Una pausa cargada que todavía no empezó (ej. la de enero, cargada en diciembre).
export function pausaProgramada(g: ConPausa): boolean {
  return !!g.pausa_desde && g.pausa_desde > toISODate(new Date());
}

// ¿Hay una pausa vigente o por venir? Las ya terminadas no cuentan: quedan en
// la fila hasta la próxima, pero no dicen nada.
export function tienePausaPendiente(g: ConPausa): boolean {
  return enPausaHoy(g) || pausaProgramada(g);
}

function fechaCorta(iso: string): string {
  return fechaToDate(iso).toLocaleDateString("es-AR", { day: "numeric", month: "long" });
}

// "Hasta el 2 de febrero" / "Sin fecha de regreso" / "Desde el 5 de enero hasta el 2 de febrero".
export function rangoPausa(g: ConPausa): string {
  if (!g.pausa_desde) return "";
  const hasta = g.pausa_hasta ? `hasta el ${fechaCorta(g.pausa_hasta)}` : "sin fecha de regreso";
  const texto = enPausaHoy(g) ? hasta : `desde el ${fechaCorta(g.pausa_desde)} ${hasta}`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

type GrupoConDia = ConPausa & { dia_semana: number };

// Próxima reunión de un discipulado teniendo en cuenta la pausa. Si la que
// tocaba cae en la pausa, salta a la primera después de `pausa_hasta`; si la
// pausa no tiene fecha de regreso, no hay próxima reunión que mostrar.
// `enPausa` avisa que la fecha devuelta no es la de la semana normal.
export function proximaReunionDelGrupo(g: GrupoConDia, fechasCargadas: string[]) {
  const normal = proximaReunion(g.dia_semana, fechasCargadas);
  if (!enPausaEl(g, normal.fechaISO)) return { ...normal, enPausa: false };
  if (!g.pausa_hasta) {
    return {
      fechaISO: null,
      titulo: "En pausa",
      cuando: g.pausa_motivo?.trim() || "Sin fecha de regreso",
      enPausa: true,
    };
  }
  const vuelta = proximaReunion(
    g.dia_semana,
    fechasCargadas,
    addDays(fechaToDate(g.pausa_hasta), 1)
  );
  return { ...vuelta, cuando: `${vuelta.cuando} · vuelve de la pausa`, enPausa: true };
}
