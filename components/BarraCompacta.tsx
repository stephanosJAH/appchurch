import { ReactNode, useMemo } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import Animated, { Extrapolation, interpolate, SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { acuarela, colors, fonts } from "../lib/theme";

// Los umbrales se expresan en puntos de scroll, sin incluir la barra de estado.
function useAparicion(y: SharedValue<number>, fin: number, invertir = false, alternar = false) {
  const reducido = useReducedMotion();
  return useAnimatedStyle(() => {
    const p = reducido ? Number(y.value >= fin)
      : interpolate(y.value, [Math.max(0, fin - 44), fin], [0, 1], Extrapolation.CLAMP);
    // En el cambio de texto, primero sale el anterior para evitar superposiciones.
    const valor = invertir ? 1 - p : p;
    return { opacity: alternar ? Math.max(0, 2 * valor - 1) : valor };
  });
}

function Fondo({ y, fin }: { y: SharedValue<number>; fin: number }) {
  const estilo = useAparicion(y, fin);
  return <Animated.View pointerEvents="none" style={[{ flex: 1, backgroundColor: acuarela.medianoche }, estilo]} />;
}

type TituloProps = {
  y: SharedValue<number>;
  titulo: string;
  inicial?: string;
  fin: number;
  claro?: boolean;
};

function Titulo({ y, titulo, inicial, fin, claro }: TituloProps) {
  const entrada = useAparicion(y, fin, false, !!inicial);
  const salida = useAparicion(y, fin, true, true);
  const { width } = useWindowDimensions();
  const texto = { fontFamily: fonts.sansBold, fontSize: 16, color: claro ? colors.onSurface : colors.onPrimary };
  return (
    <View style={{ width: Math.max(100, width - 164), justifyContent: "center" }}>
      {inicial && <Animated.Text accessible={false} numberOfLines={1}
        style={[texto, { position: "absolute", width: "100%" }, salida]}>{inicial}</Animated.Text>}
      <Animated.Text accessibilityRole="header" numberOfLines={1} style={[texto, entrada]}>{titulo}</Animated.Text>
    </View>
  );
}

// El Stack conserva los botones nativos y sus gestos. Solo cambia el centro
// de la barra y, cuando la portada pasa por debajo, el fondo transparente.
export function useBarraDetalle(titulo: string, fin: number, fondo?: number, inicial?: string, claro = false) {
  const y = useSharedValue(0);
  return useMemo(() => ({
    y,
    opciones: {
      headerTitle: () => <Titulo {...{ y, titulo, fin, inicial, claro }} />,
      ...(fondo != null ? { headerBackground: () => <Fondo y={y} fin={fondo} /> } : {}),
    },
  }), [y, titulo, fin, fondo, inicial, claro]);
}

export type BarraTab = { titulo: string; fin: number; imagen?: ReactNode; superior?: number };

export function BarraCompacta({ y, titulo, fin, imagen, superior = 0 }: BarraTab & { y: SharedValue<number> }) {
  const entrada = useAparicion(y, fin);
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: "absolute", top: 0, left: 0, right: 0, paddingTop: superior + 10,
        paddingBottom: 10, minHeight: superior + 48, paddingHorizontal: 16, flexDirection: "row",
        alignItems: "center", gap: 10, backgroundColor: acuarela.medianoche }, entrada]}>
      {imagen}
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.sansBold, fontSize: 16, color: colors.onPrimary }}>
        {titulo}
      </Text>
    </Animated.View>
  );
}
