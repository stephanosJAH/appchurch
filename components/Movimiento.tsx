import { cssInterop } from "nativewind";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { LayoutChangeEvent, Platform, Pressable, PressableProps } from "react-native";
import Animated, {
  Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from "react-native-reanimated";
import { colors } from "../lib/theme";

const tiempos = { boton: 100, tarjeta: 120, soltar: 150, seleccion: 180, indicador: 220 };

function transicion(duration: number) {
  "worklet";
  return { duration, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };
}

const Tactil = Animated.createAnimatedComponent(Pressable);

export function Pulsable({
  tipo = "tarjeta", onPressIn, onPressOut, disabled, style, ...props
}: PressableProps & { tipo?: "boton" | "tarjeta" }) {
  const escala = useSharedValue(1);
  const reducido = useReducedMotion();
  const animacion = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  useEffect(() => {
    if (disabled || reducido) escala.value = 1;
  }, [disabled, reducido, escala]);

  return (
    <Tactil
      {...props}
      disabled={disabled}
      onPressIn={e => {
        if (!reducido) escala.value = withTiming(tipo === "boton" ? 0.97 : 0.98, transicion(tiempos[tipo]));
        onPressIn?.(e);
      }}
      onPressOut={e => {
        escala.value = withTiming(1, transicion(tiempos.soltar));
        onPressOut?.(e);
      }}
      style={typeof style === "function" ? style : [style, animacion]}
    />
  );
}

// Resolver las clases antes de añadir el estilo animado de Reanimated.
cssInterop(Pulsable, { className: "style" });

// Solo al elegir otra pestaña. La navegación no espera la respuesta del dispositivo.
export function pulsoSeleccion() {
  if (Platform.OS === "web") return;
  const pulso = Platform.OS === "android"
    ? Haptics.performAndroidHapticsAsync(
        Platform.Version >= 34 ? Haptics.AndroidHaptics.Segment_Tick : Haptics.AndroidHaptics.Clock_Tick
      )
    : Haptics.selectionAsync();
  void pulso.catch(() => {});
}

export function useSeleccionAnimada(activa: boolean) {
  const progreso = useSharedValue(activa ? 1 : 0);
  useEffect(() => {
    progreso.value = withTiming(activa ? 1 : 0, transicion(tiempos.seleccion));
  }, [activa, progreso]);
  return progreso;
}

type Medida = { x: number; width: number };

// Medir cada pestaña permite usar el mismo indicador con textos de ancho variable.
export function useIndicador(clave?: string) {
  const [medidas, setMedidas] = useState<Record<string, Medida>>({});
  const medir = (id: string) => ({ nativeEvent: { layout: { x, width } } }: LayoutChangeEvent) => {
    setMedidas(prev => prev[id]?.x === x && prev[id]?.width === width
      ? prev : { ...prev, [id]: { x, width } });
  };
  return { medir, medida: clave ? medidas[clave] : undefined };
}

export function Indicador({ medida, abajo = 0, ancho }: {
  medida?: Medida; abajo?: number; ancho?: number;
}) {
  const listo = useRef(false);
  const x = medida?.x ?? 0;
  const width = medida?.width ?? 0;
  const destino = x + (width - (ancho ?? width)) / 2;
  const posicion = useSharedValue(0);
  const largo = useSharedValue(0);
  useEffect(() => {
    if (!width) return;
    const config = transicion(listo.current ? tiempos.indicador : 0);
    posicion.value = withTiming(destino, config);
    largo.value = withTiming(ancho ?? width, config);
    listo.current = true;
  }, [ancho, destino, width, posicion, largo, listo]);
  const estilo = useAnimatedStyle(() => ({
    width: largo.value, transform: [{ translateX: posicion.value }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{
      position: "absolute", left: 0, bottom: abajo, height: 3, borderRadius: 2,
      backgroundColor: colors.tertiary,
    }, estilo]} />
  );
}
