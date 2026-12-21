import Animated, { interpolateColor, useAnimatedStyle } from "react-native-reanimated";
import { Indicador, pulsoSeleccion, useIndicador, useSeleccionAnimada } from "./Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "../lib/theme";

// Barra inferior de la app. Vive en el layout raíz —no en `(tabs)`— para que
// se vea también en las pantallas de detalle (discipulado, ministerio, admin…),
// que se apilan en el Stack raíz por encima de las pestañas.
//
// `(tabs)/_layout.tsx` oculta su barra propia (`tabBar={() => null}`) y deja
// esta como la única: el `Tabs` sigue manejando qué pestaña está montada.

type Pestana = {
  name: "index" | "calendario" | "discipulado" | "actividades" | "perfil";
  title: string;
  filled: keyof typeof Ionicons.glyphMap;
  icon: keyof typeof Ionicons.glyphMap;
  href: Href;
};

export const TITULO_GRUPOS = "Mis grupos";

export const PESTANAS: Pestana[] = [
  { name: "index", title: "Inicio", icon: "grid-outline", filled: "grid", href: "/(tabs)" },
  { name: "calendario", title: "Calendario", icon: "calendar-outline", filled: "calendar", href: "/(tabs)/calendario" },
  { name: "discipulado", title: TITULO_GRUPOS, icon: "people-outline", filled: "people", href: "/(tabs)/discipulado" },
  { name: "actividades", title: "Actividades", icon: "megaphone-outline", filled: "megaphone", href: "/(tabs)/actividades" },
  { name: "perfil", title: "Perfil", icon: "person-outline", filled: "person", href: "/(tabs)/perfil" },
];

// Alto de la barra sin el inset inferior del dispositivo.
export const ALTO_BARRA = 54;

function useTecladoVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // iOS avisa antes de animar; Android solo tiene los eventos "did".
    const show = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hide = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(show, () => setVisible(true));
    const s2 = Keyboard.addListener(hide, () => setVisible(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);
  return visible;
}

function ContenidoTab({ tab, activa }: { tab: Pestana; activa: boolean }) {
  const progreso = useSeleccionAnimada(activa);
  const icono = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + progreso.value * 0.08 }],
  }));
  const contorno = useAnimatedStyle(() => ({ opacity: 1 - progreso.value }));
  const relleno = useAnimatedStyle(() => ({ opacity: progreso.value }));
  const texto = useAnimatedStyle(() => ({
    color: interpolateColor(progreso.value, [0, 1], [colors.outline, colors.primary]),
  }));
  return (
    <>
      <Animated.View style={icono} pointerEvents="none"
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={contorno}>
          <Ionicons name={tab.icon} size={22} color={colors.outline} />
        </Animated.View>
        <Animated.View style={[{ position: "absolute", inset: 0, alignItems: "center" }, relleno]}>
          <Ionicons name={tab.filled} size={22} color={colors.primary} />
        </Animated.View>
      </Animated.View>
      <Animated.Text numberOfLines={1} style={[{ fontFamily: fonts.sansMedium, fontSize: 11 }, texto]}>
        {tab.title}
      </Animated.Text>
    </>
  );
}

export function BarraNavegacion() {
  const router = useRouter();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const teclado = useTecladoVisible();
  const bottomPad = Math.max(insets.bottom, 8);

  const enTabs = segments[0] === "(tabs)";
  const actualEnTabs = enTabs ? ((segments[1] as Pestana["name"]) ?? "index") : null;

  // En una pantalla de detalle queda marcada la pestaña desde la que se llegó.
  const [ultima, setUltima] = useState<Pestana["name"]>("index");
  useEffect(() => {
    if (actualEnTabs) setUltima(actualEnTabs);
  }, [actualEnTabs]);
  const activa = actualEnTabs ?? ultima;
  const { medir, medida } = useIndicador(activa);

  // Con el teclado abierto la barra solo resta lugar al formulario.
  if (teclado) return null;

  const ir = (p: Pestana) => {
    if (p.name !== activa) pulsoSeleccion();
    if (enTabs) {
      if (p.name !== actualEnTabs) router.navigate(p.href);
    } else {
      // Desde una pantalla apilada: cerrar la pila hasta las pestañas y elegir
      // esa, en vez de apilar otra copia de `(tabs)` encima.
      router.dismissTo(p.href);
    }
  };

  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.surfaceContainerLowest,
        borderTopWidth: 1,
        borderTopColor: "rgba(26,43,68,0.08)",
        height: ALTO_BARRA + bottomPad,
        paddingTop: 6,
        paddingBottom: bottomPad,
      }}
    >
      {PESTANAS.map((p) => {
        const on = p.name === activa;
        return (
          <Pressable
            key={p.name}
            onLayout={medir(p.name)}
            onPress={() => ir(p)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={p.title}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
          >
            <ContenidoTab tab={p} activa={on} />
          </Pressable>
        );
      })}
      <Indicador medida={medida} ancho={28} abajo={bottomPad - 5} />
    </View>
  );
}
