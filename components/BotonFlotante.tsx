import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pulsable } from "./Movimiento";

// Botón flotante de alta (FAB): la única forma de crear algo desde un listado.
// La pantalla que lo usa reserva ~96 de espacio inferior para que no tape la
// última fila.
export function BotonFlotante({
  onPress,
  etiqueta,
  icono = "add",
}: {
  onPress: () => void;
  etiqueta: string;
  icono?: keyof typeof Ionicons.glyphMap;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Pulsable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      style={{
        bottom: 20 + bottom,
        shadowColor: "#04162e",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
        elevation: 6,
      }}
      className="absolute right-5 h-14 w-14 items-center justify-center rounded-full bg-navy active:opacity-90"
    >
      <Ionicons name={icono} size={28} color="#fff" />
    </Pulsable>
  );
}
