import { Ionicons } from "@expo/vector-icons";
import { View } from "react-native";
import { colors, fonts } from "../lib/theme";
import { Pulsable } from "./Movimiento";
import { Body, Card, Muted, Title } from "./ui";

type Props = {
  icono: keyof typeof Ionicons.glyphMap;
  titulo: string;
  detalle: string;
  accion?: { texto: string; ejecutar: () => void };
};

export function EstadoVacio({ icono, titulo, detalle, accion }: Props) {
  return (
    <Card className="items-center px-5 py-5">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ width: 88, height: 52, alignItems: "center", justifyContent: "center", marginBottom: 8 }}>
        <View style={{ position: "absolute", width: 48, height: 48, borderRadius: 24, backgroundColor: colors.background }} />
        <Ionicons name={icono} size={32} color={colors.primary} />
        <Ionicons name="sparkles" size={14} color={colors.tertiary} style={{ position: "absolute", top: 2, right: 9 }} />
        <View style={{ position: "absolute", left: 13, bottom: 10, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.tertiaryDim }} />
      </View>
      <View accessible accessibilityRole="header">
        <Title className="text-center">{titulo}</Title>
      </View>
      <Muted className="mt-1 text-center" style={{ maxWidth: 320, color: colors.onSurfaceVariant }}>{detalle}</Muted>
      {accion && (
        <Pulsable accessibilityRole="button" onPress={accion.ejecutar} hitSlop={6}
          className="mt-2 flex-row items-center justify-center gap-2 px-2 py-2">
          <Body className="shrink text-center" style={{ color: colors.primary, fontFamily: fonts.sansSemibold }}>
            {accion.texto}
          </Body>
          <Ionicons name="arrow-forward" size={16} color={colors.tertiary} />
        </Pulsable>
      )}
    </Card>
  );
}

export function ErrorCarga({ reintentar }: { reintentar: () => void }) {
  return <EstadoVacio icono="cloud-offline-outline" titulo="No pudimos cargar los datos"
    detalle="Revisá tu conexión y volvé a intentar."
    accion={{ texto: "Reintentar", ejecutar: reintentar }} />;
}

export function SinResultados({ limpiar }: { limpiar: () => void }) {
  return <EstadoVacio icono="search-outline" titulo="Sin coincidencias"
    detalle="Probá con otro nombre o cambiá los filtros."
    accion={{ texto: "Limpiar búsqueda y filtros", ejecutar: limpiar }} />;
}
