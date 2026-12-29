import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { FlatList, Keyboard, Modal, Pressable, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { colors } from "../lib/theme";
import { Pulsable, pulsoSeleccion } from "./Movimiento";
import { Body, Label, Muted, Title } from "./ui";

type Opcion = { id: string | null; nombre: string; detalle?: string };

export function SelectorSimple({ etiqueta, opciones, valor, alElegir, bloqueado = false, renderBoton }: {
  etiqueta: string;
  opciones: Opcion[];
  valor: string | null;
  alElegir: (id: string | null) => void;
  bloqueado?: boolean;
  renderBoton?: (abrir: () => void) => React.ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const reducido = useReducedMotion();
  const actual = opciones.find(op => op.id === valor);
  const abrir = () => { if (!bloqueado) { Keyboard.dismiss(); setAbierto(true); } };
  const cerrar = () => setAbierto(false);
  const texto = actual?.nombre ?? "Elegí otra opción";

  return (
    <>
      {renderBoton ? renderBoton(abrir) : (
        <View className="mb-4">
          <Label className="mb-1.5">{etiqueta}</Label>
          <Pulsable
            accessibilityRole="combobox"
            accessibilityLabel={etiqueta}
            accessibilityValue={{ text: actual?.detalle ? texto + ", " + actual.detalle : texto }}
            accessibilityState={{ expanded: abierto, disabled: bloqueado }}
            disabled={bloqueado}
            onPress={abrir}
            className="flex-row items-center gap-3 rounded-lg border border-black/10 bg-surface px-4 py-3"
          >
            <View className="flex-1">
              <Body className="text-ink">{texto}</Body>
              {actual?.detalle && <Muted>{actual.detalle}</Muted>}
            </View>
            <Ionicons name="chevron-down" size={18} color={colors.primary} />
          </Pulsable>
        </View>
      )}
      <Modal visible={abierto} transparent animationType={reducido ? "none" : "fade"} onRequestClose={cerrar}>
        <View className="flex-1 items-center justify-center bg-black/40 px-5">
          <Pressable accessible={false} onPress={cerrar} className="absolute inset-0" />
          <View accessibilityViewIsModal className="w-full overflow-hidden rounded-2xl bg-white"
            style={{ maxHeight: "75%", maxWidth: 480 }}>
            <View className="flex-row items-center gap-3 px-5 py-3">
              <Title className="flex-1">{etiqueta}</Title>
              <Pulsable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={cerrar} hitSlop={12}>
                <Ionicons name="close" size={22} color={colors.primary} />
              </Pulsable>
            </View>
            <FlatList
              data={opciones}
              extraData={valor}
              keyExtractor={op => op.id ?? "sin-asignar"}
              renderItem={({ item }) => {
                const elegido = item.id === valor;
                return (
                  <Pulsable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: elegido }}
                    onPress={() => {
                      if (!elegido) pulsoSeleccion();
                      alElegir(item.id);
                      cerrar();
                    }}
                    className="flex-row items-center gap-3 border-t border-black/5 px-5 py-3.5"
                    style={{ backgroundColor: elegido ? colors.surfaceContainerHigh : colors.surfaceContainerLowest }}
                  >
                    <View className="flex-1">
                      <Body className="text-ink">{item.nombre}</Body>
                      {item.detalle && <Muted>{item.detalle}</Muted>}
                    </View>
                    {elegido && <Ionicons name="checkmark" size={20} color={colors.primary} />}
                  </Pulsable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}
