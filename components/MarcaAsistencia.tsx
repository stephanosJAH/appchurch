import { Ionicons } from "@expo/vector-icons";
import { Text } from "react-native";
import Motion, { ZoomIn, useReducedMotion } from "react-native-reanimated";
import { colors } from "../lib/theme";

export function MarcaAsistencia({ presente, nombre }: { presente: boolean; nombre?: string | null }) {
  const reducido = useReducedMotion();
  return (
    <Motion.View accessible={false} importantForAccessibility="no-hide-descendants"
    style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center",
      justifyContent: "center", backgroundColor: presente ? colors.primary : colors.surfaceContainerHigh,
      transitionProperty: "backgroundColor", transitionDuration: reducido ? 0 : 170 }}>
    {presente ? (
      <Motion.View entering={ZoomIn.duration(160)}>
        <Ionicons name="checkmark" size={19} color={colors.tertiaryContainer} />
      </Motion.View>
    ) : (
      <Text style={{ color: colors.primary }}>{nombre?.trim().charAt(0).toUpperCase()}</Text>
    )}
  </Motion.View>
  );
}
