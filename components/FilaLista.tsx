import { Ionicons } from "@expo/vector-icons";
import { PropsWithChildren, ReactNode } from "react";
import { Text, View } from "react-native";
import { Card, Skeleton } from "./ui";
import { Pulsable } from "./Movimiento";
import { colors, fonts } from "../lib/theme";

// Filas de un listado de gestión (Administración): una sola superficie blanca
// por conjunto y separadores tenues entre filas, como en Miembros o Perfil.
// La fila entera abre el detalle; las acciones propias (`fin`) quedan fuera
// del área táctil principal para que un toque no dispare las dos cosas.

export function BloqueLista({ children }: PropsWithChildren) {
  return <Card className="overflow-hidden px-4 py-0">{children}</Card>;
}

export function FilaLista({
  primero,
  onPress,
  inicio,
  titulo,
  detalle,
  pie,
  fin,
  atenuada,
  accessibilityLabel,
  accessibilityHint,
}: {
  primero?: boolean;
  onPress?: () => void;
  inicio?: ReactNode;
  titulo: string;
  detalle?: ReactNode;
  pie?: ReactNode;
  fin?: ReactNode;
  atenuada?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const contenido = (
    <>
      {inicio}
      <View className="flex-1">
        <Text
          numberOfLines={2}
          style={{ fontFamily: fonts.sansSemibold, fontSize: 16, lineHeight: 21, color: colors.onSurface }}
        >
          {titulo}
        </Text>
        {typeof detalle === "string" ? (
          <Text
            numberOfLines={2}
            style={{ fontFamily: fonts.sans, fontSize: 13, lineHeight: 18, color: colors.onSurfaceVariant, marginTop: 2 }}
          >
            {detalle}
          </Text>
        ) : (
          detalle
        )}
        {pie}
      </View>
    </>
  );
  return (
    <View
      className="flex-row items-center gap-2"
      style={[
        primero ? undefined : { borderTopWidth: 1, borderTopColor: colors.hairline },
        atenuada ? { opacity: 0.6 } : undefined,
      ]}
    >
      {onPress ? (
        <Pulsable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          className="flex-1 flex-row items-center gap-3 py-3.5"
        >
          {contenido}
          {!fin && <Ionicons name="chevron-forward" size={18} color={colors.outline} />}
        </Pulsable>
      ) : (
        <View className="flex-1 flex-row items-center gap-3 py-3.5">{contenido}</View>
      )}
      {fin}
    </View>
  );
}

// Acción con icono al final de la fila (editar, eliminar). Área táctil de 40.
export function AccionFila({
  icono,
  etiqueta,
  onPress,
  peligro,
  disabled,
}: {
  icono: keyof typeof Ionicons.glyphMap;
  etiqueta: string;
  onPress: () => void;
  peligro?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pulsable
      tipo="boton"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      className="h-10 w-10 items-center justify-center rounded-full"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <Ionicons name={icono} size={20} color={peligro ? colors.error : colors.primary} />
    </Pulsable>
  );
}

export function FilasCargando({ filas = 5, avatar = true }: { filas?: number; avatar?: boolean }) {
  return (
    <BloqueLista>
      {Array.from({ length: filas }, (_, i) => (
        <View
          key={i}
          className="flex-row items-center gap-3 py-3.5"
          style={i ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
        >
          {avatar && <Skeleton width={44} height={44} radius={22} />}
          <View className="flex-1">
            <Skeleton width="62%" height={14} />
            <Skeleton width="40%" height={11} style={{ marginTop: 8 }} />
          </View>
        </View>
      ))}
    </BloqueLista>
  );
}
