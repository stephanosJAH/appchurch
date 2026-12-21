import { MensajePortada } from "./ScrollPortada";
import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { saludoDelDia } from "../lib/saludos";
import { colors, fonts } from "../lib/theme";
import { FondoEncabezado } from "./FondoEncabezado";

export function SaludoCard({ nombre, conReunion }: { nombre: string; conReunion: boolean }) {
  const ahora = new Date();
  const hora = ahora.getHours();
  const bienvenida = hora < 12 ? "Buen día" : hora < 20 ? "Buenas tardes" : "Buenas noches";
  const saludo = saludoDelDia(null, ahora);

  return (
    <View style={{ overflow: "hidden", borderBottomLeftRadius: 28, borderBottomRightRadius: 28 }}>
      <FondoEncabezado>
        <View className="px-5 pt-6" style={{ paddingBottom: conReunion ? 78 : 30 }}>
          <MensajePortada>
            <Text className="text-base text-white" style={{ fontFamily: fonts.sansSemibold }}>
              {bienvenida}, {nombre}
            </Text>
            <Text className="mt-3 text-white" style={{ fontFamily: fonts.serifSemibold, fontSize: 26, lineHeight: 33 }}>
              {saludo.texto}
            </Text>
            <View className="mt-4 flex-row items-center gap-2">
              <Ionicons name="book-outline" size={18} color={colors.tertiaryDim} />
              <Text className="flex-1 text-base text-white" style={{ fontFamily: fonts.sans }}>{saludo.cita}</Text>
            </View>
          </MensajePortada>
        </View>
      </FondoEncabezado>
    </View>
  );
}
