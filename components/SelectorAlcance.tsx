import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useAuth } from "../lib/auth";
import { useMinisterios, useMisMinisterios } from "../lib/queries/ministerios";
import { colors, fonts } from "../lib/theme";
import { AudienciaAgenda } from "../lib/types";
import { Body, Label, Muted } from "./ui";

// Alcance de una actividad o evento (0044): de toda la iglesia o de un
// ministerio, y en ese caso quién lo ve. Mismo selector que el compositor de
// anuncios (app/anuncios.tsx).
//
// Qué se ofrece no es una autorización: la RLS (`gestiona_agenda_de`) ya corta
// lo que no corresponde. Acá solo se evita ofrecer lo que iría a fallar:
// "Toda la iglesia" y todos los ministerios activos al admin; al resto, un
// ministerio por cada uno que lidera.
// El gate es `useMisMinisterios()`, no el rol: un líder puede ser `miembro`.

export type OpcionAlcance = { id: string | null; nombre: string };

export function useAlcancesAgenda() {
  const { isAdmin } = useAuth();
  const { data: mios = [], isLoading: cargandoMios } = useMisMinisterios();
  // El admin publica en cualquier ministerio activo, lo lidere o no
  // (`gestiona_agenda_de` empieza por `es_admin()`). Sin esto, el "+ Actividad"
  // del detalle de un ministerio que el admin no lidera caía en "Toda la iglesia".
  const { data: todos = [], isLoading: cargandoTodos } = useMinisterios();
  const opciones = useMemo<OpcionAlcance[]>(() => {
    const ministerios = isAdmin
      ? todos.map((m) => ({ id: m.id as string | null, nombre: m.nombre }))
      : mios.filter((m) => m.soy_lider).map((m) => ({ id: m.id as string | null, nombre: m.nombre }));
    return [...(isAdmin ? [{ id: null, nombre: "Toda la iglesia" }] : []), ...ministerios];
  }, [isAdmin, mios, todos]);
  return {
    opciones,
    puedePublicar: opciones.length > 0,
    isLoading: cargandoMios || (isAdmin && cargandoTodos),
  };
}

export type OpcionAudiencia<A extends string> = {
  id: A;
  nombre: string;
  icono: keyof typeof Ionicons.glyphMap;
};

// La primera es la que se usa cuando el alcance es "Toda la iglesia".
const AUDIENCIAS: OpcionAudiencia<AudienciaAgenda>[] = [
  { id: "iglesia", nombre: "Toda la iglesia", icono: "people-outline" },
  { id: "integrantes", nombre: "Solo integrantes", icono: "lock-closed-outline" },
];

// Genérico en la audiencia: actividades/eventos usan iglesia/integrantes, los
// anuncios (app/anuncios.tsx) integrantes/líderes.
export function SelectorAlcance<A extends string = AudienciaAgenda>({
  opciones,
  alcance,
  onAlcance,
  audiencia,
  onAudiencia,
  fijo,
  nombreActual,
  motivoFijo,
  audiencias = AUDIENCIAS as unknown as OpcionAudiencia<A>[],
  etiqueta = "De quién es",
}: {
  opciones: OpcionAlcance[];
  alcance: string | null;
  onAlcance: (id: string | null) => void;
  audiencia: A;
  onAudiencia: (a: A) => void;
  // Se muestra, no se elige: al crear desde el detalle de un ministerio.
  fijo?: boolean;
  // Nombre a mostrar si el alcance actual no está entre las opciones (ej. al
  // editar algo de un ministerio dado de baja).
  nombreActual?: string;
  motivoFijo?: string;
  audiencias?: OpcionAudiencia<A>[];
  etiqueta?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const nombre =
    opciones.find((o) => o.id === alcance)?.nombre ??
    nombreActual ??
    (alcance ? "Ministerio" : "Toda la iglesia");
  // Con una sola opción no hay nada que elegir.
  const elegible = !fijo && opciones.length > 1;

  return (
    <View className="mb-4">
      <Label className="mb-1.5">{etiqueta}</Label>
      <Pressable
        disabled={!elegible}
        onPress={() => setAbierto(true)}
        accessibilityRole={elegible ? "button" : undefined}
        accessibilityHint={elegible ? "Elegir un ministerio o toda la iglesia" : undefined}
        className={`flex-row items-center gap-2.5 rounded-lg border px-3.5 py-3.5 active:opacity-70 ${
          elegible ? "border-black/10 bg-surface" : "border-black/5 bg-surface-mid"
        }`}
      >
        <Ionicons
          name={alcance ? "people-outline" : "business-outline"}
          size={18}
          color={elegible ? colors.primary : colors.outline}
        />
        <Body className="flex-1 text-ink" numberOfLines={1}>
          {nombre}
        </Body>
        <Ionicons name={elegible ? "chevron-down" : "lock-closed-outline"} size={16} color={colors.outline} />
      </Pressable>
      {fijo && motivoFijo ? <Muted className="mt-1.5">{motivoFijo}</Muted> : null}

      {/* Lo de un ministerio elige además quién lo ve. El corte es de lectura
          (RLS): "solo integrantes" no le llega a nadie más. */}
      {alcance ? (
        <View className="mt-3">
          <Muted className="mb-2">¿Quién lo ve?</Muted>
          <View className="flex-row flex-wrap gap-2">
            {audiencias.map((au) => {
              const on = audiencia === au.id;
              return (
                <Pressable
                  key={au.id}
                  onPress={() => onAudiencia(au.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  className={`flex-row items-center gap-1.5 rounded-full px-3 py-1.5 ${
                    on ? "bg-navy" : "bg-surface-mid"
                  }`}
                >
                  <Ionicons name={au.icono} size={14} color={on ? "#fff" : colors.outline} />
                  <Text
                    style={{ fontFamily: fonts.sansSemibold }}
                    className={`text-sm ${on ? "text-white" : "text-ink-variant"}`}
                  >
                    {au.nombre}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => setAbierto(false)}>
        <Pressable onPress={() => setAbierto(false)} className="flex-1 justify-end bg-black/40">
          {/* Este Pressable se queda con el toque para que la hoja no se cierre. */}
          <Pressable onPress={() => {}} className="max-h-[70%] rounded-t-2xl bg-surface pb-8 pt-3">
            <View className="mb-1 items-center">
              <View className="h-1 w-10 rounded-full bg-black/15" />
            </View>
            <View className="px-5 pb-2 pt-2">
              <Label>{etiqueta}</Label>
            </View>
            <ScrollView>
              {opciones.map((op, i) => {
                const sel = alcance === op.id;
                return (
                  <Pressable
                    key={op.id ?? "general"}
                    onPress={() => {
                      onAlcance(op.id);
                      if (!op.id) onAudiencia(audiencias[0].id);
                      setAbierto(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                    className="flex-row items-center gap-3 px-5 py-3.5 active:bg-black/5"
                    style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
                  >
                    <Ionicons
                      name={op.id ? "people-outline" : "business-outline"}
                      size={18}
                      color={sel ? colors.primary : colors.outline}
                    />
                    <Body className="flex-1 text-ink" numberOfLines={1}>
                      {op.nombre}
                    </Body>
                    {sel ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

// Etiqueta de alcance para listas y detalle: el nombre del ministerio, o
// "General" si es de toda la iglesia, y "solo integrantes" si corresponde.
export function EtiquetaMinisterio({
  ministerio,
  audiencia,
  className,
}: {
  ministerio?: { nombre: string } | null;
  audiencia?: AudienciaAgenda;
  className?: string;
}) {
  return (
    <Text
      numberOfLines={1}
      style={{ fontFamily: fonts.sansSemibold, color: colors.tertiary }}
      className={`shrink text-[12px] ${className ?? ""}`}
    >
      {ministerio?.nombre ?? "General"}
      {ministerio && audiencia === "integrantes" ? " · solo integrantes" : ""}
    </Text>
  );
}
