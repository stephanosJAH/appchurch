import { useContext, useEffect, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import Animated, {
  FadeIn, ReduceMotion, measure, runOnJS, useAnimatedReaction, useAnimatedRef,
  useReducedMotion, useSharedValue,
} from "react-native-reanimated";
import { formatMoneda } from "../lib/date";
import { colors, fonts } from "../lib/theme";
import { Desplazamiento } from "./ScrollPortada";

export type FormatoCifra = "cantidad" | "porcentaje" | "moneda";

const DURACION = 520;
const aparecer = FadeIn.duration(280).reduceMotion(ReduceMotion.System);

// Una cifra fuera de pantalla (por ejemplo en Perfil) espera su primera aparición.
export function useVisible(activa: boolean) {
  const scroll = useContext(Desplazamiento);
  const ref = useAnimatedRef<Animated.View>();
  const { height } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const listo = useSharedValue(false);
  useAnimatedReaction(
    () => {
      if (!scroll || !activa || visible || !listo.value) return null;
      return scroll.value;
    },
    offset => {
      if (offset == null) return;
      const caja = measure(ref);
      if (caja && caja.pageY < height - 80 && caja.pageY + caja.height > 0) {
        runOnJS(setVisible)(true);
      }
    },
    [activa, visible, height, scroll, ref, listo]
  );
  return { ref, listo, visible: visible || (activa && !scroll) };
}

// Un único recorrido por montaje. Las actualizaciones posteriores muestran
// el dato nuevo directamente, sin volver a contar desde cero.
export function useConteo(valor: number | null, iniciar: boolean) {
  const [progreso, setProgreso] = useState(0);
  const pendiente = iniciar && valor != null && progreso < 1;
  useEffect(() => {
    if (!pendiente) return;
    let frame: number;
    const inicio = performance.now();
    const avanzar = () => {
      const t = Math.min(1, (performance.now() - inicio) / DURACION);
      setProgreso(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(avanzar);
    };
    frame = requestAnimationFrame(avanzar);
    return () => cancelAnimationFrame(frame);
  }, [pendiente]);
  return pendiente && valor != null ? Math.round(valor * progreso) : valor;
}

export function Cifra({
  valor, formato = "cantidad", compacta = false, clara = false, activa = true,
}: {
  valor: number | null;
  formato?: FormatoCifra;
  compacta?: boolean;
  clara?: boolean;
  activa?: boolean;
}) {
  const reducido = useReducedMotion();
  const { ref, listo, visible } = useVisible(activa);
  const animar = visible && !reducido;
  const numero = useConteo(valor, animar && formato !== "moneda");
  const mostrar = (n: number | null) => n == null ? "—"
    : formato === "moneda" ? formatMoneda(n)
    : formato === "porcentaje" ? n + "%" : String(n);

  return (
    <Animated.View ref={ref} collapsable={false} onLayout={() => { listo.value = true; }}>
      <Animated.View
        key={animar && formato === "moneda" && valor != null ? "importe" : "dato"}
        entering={animar && formato === "moneda" && valor != null ? aparecer : undefined}
      >
        <Text
          accessibilityLabel={mostrar(valor)}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            fontFamily: fonts.serifBold, fontSize: compacta ? 22 : 32, lineHeight: compacta ? 28 : 40,
            color: clara ? colors.background : compacta ? colors.primary : colors.onSurface,
          }}
        >
          {mostrar(numero)}
        </Text>
      </Animated.View>
      {formato === "porcentaje" && numero != null && (
        <View style={{ height: 4, marginVertical: 4, backgroundColor: colors.surfaceContainerHigh, borderRadius: 2 }}>
          <View style={{ width: `${Math.max(0, Math.min(100, numero))}%`,
            height: 4, borderRadius: 2, backgroundColor: colors.tertiary }} />
        </View>
      )}
    </Animated.View>
  );
}
