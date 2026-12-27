import { View } from "react-native";
import { abrirAdjunto } from "../lib/storage";
import { colors, fonts } from "../lib/theme";
import { Pulsable } from "./Movimiento";
import { Body } from "./ui";

const enlaces = [
  { titulo: "Política de privacidad", url: process.env.EXPO_PUBLIC_PRIVACY_URL },
  { titulo: "Soporte", url: process.env.EXPO_PUBLIC_SUPPORT_URL },
].filter(({ url }) => url?.startsWith("https://"));

export function EnlacesAyuda() {
  if (!enlaces.length) return null;
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-x-4">
      {enlaces.map(({ titulo, url }) => (
        <Pulsable
          key={titulo}
          accessibilityRole="link"
          accessibilityLabel={titulo}
          className="min-h-12 justify-center px-1"
          onPress={() => abrirAdjunto(url)}
        >
          <Body style={{ fontFamily: fonts.sansSemibold, color: colors.primary }}>{titulo}</Body>
        </Pulsable>
      ))}
    </View>
  );
}
