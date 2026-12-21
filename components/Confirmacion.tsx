import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Text } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "../lib/theme";

// Vive sobre el navegador para que guardar no demore la vuelta al listado.
let mostrar: ((mensaje: string) => void) | undefined;

export function confirmarGuardado(mensaje: string) {
  mostrar?.(mensaje);
}

export function Confirmacion() {
  const { bottom } = useSafeAreaInsets();
  const [mensaje, setMensaje] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    mostrar = texto => {
      clearTimeout(timer);
      setMensaje(texto);
      AccessibilityInfo.announceForAccessibility(texto);
      timer = setTimeout(() => setMensaje(""), 1900);
    };
    return () => {
      mostrar = undefined;
      clearTimeout(timer);
    };
  }, []);
  if (!mensaje) return null;
  return (
    <Animated.View pointerEvents="none" entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)}
      style={{ position: "absolute", bottom: bottom + 78, alignSelf: "center", flexDirection: "row",
        alignItems: "center", gap: 8, backgroundColor: colors.primary, paddingHorizontal: 18,
        paddingVertical: 12, borderRadius: 16, maxWidth: "92%" }}>
      <Ionicons name="checkmark-circle" size={20} color={colors.tertiaryContainer} />
      <Text style={{ color: "white", fontFamily: fonts.sansSemibold, flexShrink: 1 }}>{mensaje}</Text>
    </Animated.View>
  );
}
