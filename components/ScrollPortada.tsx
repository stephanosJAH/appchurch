import { BarraCompacta, type BarraTab } from "./BarraCompacta";
import { createContext, useContext, useRef, type ComponentProps, type PropsWithChildren } from "react";
import { View, Platform, type GestureResponderEvent } from "react-native";
import Animated, {
  Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle,
  useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from "react-native-reanimated";

export const Desplazamiento = createContext<SharedValue<number> | null>(null);
const recorrido = 240;
const desfase = 60;
const zoomMaximo = 1.08;

type Props = Omit<ComponentProps<typeof Animated.ScrollView>, "onScroll" | "scrollEventThrottle"> & { barra?: BarraTab; desplazamiento?: SharedValue<number> };

// Cada pantalla conserva su propio desplazamiento, incluso dentro de Paneles.
export function ScrollPortada({ children, barra, desplazamiento, ...props }: Props) {
  const local = useSharedValue(0);
  const y = desplazamiento ?? local;
  const reducido = useReducedMotion();
  const scroll = useAnimatedScrollHandler(event => {
    y.value = event.contentOffset.y;
  });

  const contenido = (
    <Animated.ScrollView
      {...props}
      onScroll={scroll}
      scrollEventThrottle={16}
    >
      {children}
    </Animated.ScrollView>
  );
  return (
    <Desplazamiento.Provider value={reducido ? null : y}>
      {barra ? (
        <View style={{ flex: 1 }}>
          {contenido}
          <BarraCompacta y={y} {...barra} />
        </View>
      ) : contenido}
    </Desplazamiento.Provider>
  );
}

// En Android el rebote suele informar offset cero. Observar el arrastre sobre
// la portada sin reclamar el gesto deja libres el refresco y el scroll nativo.
export function useArrastrePortada() {
  const y = useContext(Desplazamiento);
  const inicio = useRef<number | null>(null);
  const zoom = useSharedValue(1);
  const soltar = () => {
    inicio.current = null;
    zoom.value = withTiming(1, { duration: 180 });
  };
  const eventos = Platform.OS === "android" && y ? {
    onTouchStart: (e: GestureResponderEvent) => {
      inicio.current = y.value <= 0 ? e.nativeEvent.pageY : null;
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (inicio.current == null) return;
      const delta = e.nativeEvent.pageY - inicio.current;
      zoom.value = Math.min(zoomMaximo, 1 + Math.max(0, delta) / 1500);
    },
    onTouchEnd: soltar,
    onTouchCancel: soltar,
  } : {};

  const estilo = useAnimatedStyle(() => {
    const offset = y?.value ?? 0;
    const translateY = interpolate(offset, [0, recorrido], [0, desfase], Extrapolation.CLAMP);
    const escala = interpolate(offset, [-120, 0], [zoomMaximo, 1], Extrapolation.CLAMP);
    return { transform: [{ translateY }, { scale: Math.max(escala, zoom.value) }] };
  });
  return { estilo, eventos };
}

export function MensajePortada({ children }: PropsWithChildren) {
  const y = useContext(Desplazamiento);
  const alto = useSharedValue(0);
  const estilo = useAnimatedStyle(() => ({
    opacity: alto.value > 0
      ? interpolate(y?.value ?? 0, [alto.value * 0.5, alto.value], [1, 0], Extrapolation.CLAMP)
      : 1,
  }));
  return (
    <Animated.View style={estilo} onLayout={e => { alto.value = e.nativeEvent.layout.height; }}>
      {children}
    </Animated.View>
  );
}
