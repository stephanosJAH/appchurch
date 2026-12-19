import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, Text, View } from "react-native";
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
  icon: keyof typeof Ionicons.glyphMap;
  href: Href;
};

export const TITULO_GRUPOS = "Mis grupos";

export const PESTANAS: Pestana[] = [
  { name: "index", title: "Inicio", icon: "grid-outline", href: "/(tabs)" },
  { name: "calendario", title: "Calendario", icon: "calendar-outline", href: "/(tabs)/calendario" },
  { name: "discipulado", title: TITULO_GRUPOS, icon: "people-outline", href: "/(tabs)/discipulado" },
  { name: "actividades", title: "Actividades", icon: "megaphone-outline", href: "/(tabs)/actividades" },
  { name: "perfil", title: "Perfil", icon: "person-outline", href: "/(tabs)/perfil" },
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

  // Con el teclado abierto la barra solo resta lugar al formulario.
  if (teclado) return null;

  const ir = (p: Pestana) => {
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
        const color = on ? colors.primary : colors.outline;
        return (
          <Pressable
            key={p.name}
            onPress={() => ir(p)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={p.title}
            style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
          >
            <Ionicons name={p.icon} size={22} color={color} />
            <Text
              numberOfLines={1}
              style={{ color, fontFamily: fonts.sansMedium, fontSize: 11 }}
            >
              {p.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
