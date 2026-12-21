import { useNavigation } from "expo-router";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import { createContext, PropsWithChildren, useContext, useEffect, useRef, useState } from "react";
import { Dimensions, Image, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

type Caja = { x: number; y: number; w: number; h: number; radio: number };
type Origen = { uri: string; caja: Caja; inicio: number; ancho: number };
type Viaje = { uri: string; desde: Caja; hasta: Caja };
type Puente = {
  pendiente?: Origen;
  animar: (viaje: Viaje) => void;
};
const Contexto = createContext<Puente | null>(null);

function Recorrido({ viaje, terminar }: { viaje: Viaje; terminar: () => void }) {
  const { desde, hasta, uri } = viaje;
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 310, easing: Easing.out(Easing.cubic) }, fin => {
      if (fin) runOnJS(terminar)();
    });
  }, [t, terminar]);
  const estilo = useAnimatedStyle(() => {
    const mezclar = (a: number, b: number) => a + (b - a) * t.value;
    return {
      left: mezclar(desde.x, hasta.x), top: mezclar(desde.y, hasta.y),
      width: mezclar(desde.w, hasta.w), height: mezclar(desde.h, hasta.h),
      borderRadius: mezclar(desde.radio, hasta.radio),
      opacity: Math.min(1, (1 - t.value) * 12),
    };
  });
  return <Animated.Image accessible={false} source={{ uri }} fadeDuration={0}
    style={[{ position: "absolute" }, estilo]} />;
}

// El navegador y la imagen comparten coordenadas incluso con barras del sistema.
export function Transiciones({ children }: PropsWithChildren) {
  const capa = useRef<React.ComponentRef<typeof View>>(null);
  const [actual, cambiar] = useState<{ viaje: Viaje; id: number; terminar: () => void }>();
  const [puente] = useState<Puente>(() => {
    let id = 0;
    return {
      animar(viaje) {
        const turno = ++id;
        if (!capa.current) return;
        const { x, y } = capa.current.getBoundingClientRect();
        const local = (c: Caja) => ({ ...c, x: c.x - x, y: c.y - y });
        cambiar({
          id: turno, viaje: { ...viaje, desde: local(viaje.desde), hasta: local(viaje.hasta) },
          terminar: () => cambiar(v => v?.id === turno ? undefined : v),
        });
      },
    };
  });
  return (
    <Contexto.Provider value={puente}>
      {children}
      <View ref={capa} collapsable={false} pointerEvents="none"
        style={{ position: "absolute", inset: 0 }}>
        {actual && <Recorrido key={actual.id} viaje={actual.viaje} terminar={actual.terminar} />}
      </View>
    </Contexto.Provider>
  );
}

export function useMiniatura(uri: string | null | undefined, radio: number, abrir: () => void) {
  const ref = useRef<React.ComponentRef<typeof Image>>(null);
  const puente = useContext(Contexto);
  const reducido = useReducedMotion();
  const navegar = () => {
    if (puente) puente.pendiente = undefined;
    if (puente && uri && !reducido && ref.current) {
      const inicio = Date.now();
      const { x, y, width: w, height: h } = ref.current.getBoundingClientRect();
      if (w > 0 && h > 0) {
        puente.pendiente = { uri, caja: { x, y, w, h, radio }, inicio, ancho: Dimensions.get("window").width };
      }
    }
    abrir();
  };
  return { ref, navegar };
}

export function useImagenDestino(uri: string | null | undefined, radio: number) {
  const ref = useRef<React.ComponentRef<typeof Image>>(null);
  const origen = useRef<Origen | undefined>(undefined);
  const puente = useContext(Contexto);
  const reducido = useReducedMotion();
  const nav = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  useEffect(() => {
    if (!puente || !uri || reducido) return;
    const mover = (volver: boolean) => {
      const foto = volver ? origen.current : puente.pendiente;
      const { width, height } = Dimensions.get("window");
      if (!foto || foto.uri !== uri || foto.ancho !== width) return;
      if (!volver && Date.now() - foto.inicio > 650) return;
      if (!ref.current) return;
      const { x, y, width: w, height: h } = ref.current.getBoundingClientRect();
      if (!w || !h || y < 0 || y + h > height) return;
      const detalle = { x, y, w, h, radio };
      if (!volver) {
        if (!nav.isFocused()) return;
        origen.current = foto;
        puente.pendiente = undefined;
      }
      puente.animar({ uri, desde: volver ? detalle : foto.caja, hasta: volver ? foto.caja : detalle });
    };
    const frame = requestAnimationFrame(() => mover(false));
    const salir = nav.addListener("transitionStart", e => {
      if (e.data.closing) mover(true);
    });
    return () => { cancelAnimationFrame(frame); salir(); };
  }, [nav, puente, radio, reducido, uri]);
  return ref;
}
