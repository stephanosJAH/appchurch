import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { abrirWhatsApp, llamar } from "../lib/contacto";
import { diasHastaCumple, etiquetaCumple, formatCumple } from "../lib/date";
import { urlFotoPerfil } from "../lib/storage";
import { colors } from "../lib/theme";
import { Pulsable } from "./Movimiento";
import { Avatar, Body, Button, Chip, Muted, Title } from "./ui";

// Lo que necesita el modal. Sale de la vista `directorio` (subset seguro, RLS):
// `telefono` ya viene en null si la persona no quiere mostrar su contacto
// (`mostrar_contacto`), así que acá no se decide nada sobre privacidad.
export type PersonaContacto = {
  id: string;
  nombre: string;
  apellido: string | null;
  fecha_nacimiento: string | null;
  telefono?: string | null;
  foto_path?: string | null;
};

// Contacto de quien cumple años: foto, nombre, el día y cómo saludarlo. El día
// del cumpleaños, WhatsApp abre con el saludo precargado (se puede editar antes
// de enviar). Mismo armado de modal que SelectorSimple.
export function ContactoCumple({
  persona,
  onCerrar,
}: {
  persona: PersonaContacto | null;
  onCerrar: () => void;
}) {
  const reducido = useReducedMotion();
  const nombre = persona ? `${persona.nombre} ${persona.apellido ?? ""}`.trim() : "";
  const dias = persona ? diasHastaCumple(persona.fecha_nacimiento) : null;
  const hoy = dias === 0;
  const tel = persona?.telefono ?? null;
  const saludo = hoy ? `¡Feliz cumpleaños, ${persona?.nombre.split(" ")[0]}! 🎉` : undefined;

  return (
    <Modal
      visible={!!persona}
      transparent
      animationType={reducido ? "none" : "fade"}
      onRequestClose={onCerrar}
    >
      <View className="flex-1 items-center justify-center bg-black/40 px-5">
        <Pressable accessible={false} onPress={onCerrar} className="absolute inset-0" />
        {persona && (
          <View
            accessibilityViewIsModal
            className="w-full items-center rounded-2xl bg-white px-6 pb-6 pt-4"
            style={{ maxWidth: 420 }}
          >
            <View className="w-full flex-row justify-end">
              <Pulsable
                tipo="boton"
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={onCerrar}
                hitSlop={12}
              >
                <Ionicons name="close" size={22} color={colors.primary} />
              </Pulsable>
            </View>

            <View
              className="rounded-full p-1"
              style={{ backgroundColor: hoy ? colors.cumple : colors.surfaceContainerHigh }}
            >
              <Avatar name={nombre} foto={urlFotoPerfil(persona.foto_path ?? null)} size={76} tone="gold" />
            </View>

            <View accessible accessibilityRole="header" className="mt-3">
              <Title className="text-center" style={{ fontSize: 22, lineHeight: 28 }}>
                {nombre}
              </Title>
            </View>

            {persona.fecha_nacimiento ? (
              <View className="mt-1.5 flex-row items-center gap-1.5">
                <Ionicons name="gift-outline" size={15} color={colors.cumple} />
                <Muted className="capitalize">{formatCumple(persona.fecha_nacimiento)}</Muted>
                {dias != null && dias <= 60 ? (
                  <Chip tone={hoy ? "gold" : "neutral"}>{etiquetaCumple(dias)}</Chip>
                ) : null}
              </View>
            ) : null}

            {tel ? (
              <>
                <Body className="mt-4 text-ink" selectable>
                  {tel}
                </Body>
                <View className="mt-4 w-full gap-2.5">
                  <Button
                    title={hoy ? "Saludar por WhatsApp" : "Escribir por WhatsApp"}
                    icon="logo-whatsapp"
                    onPress={() => abrirWhatsApp(tel, saludo)}
                    accessibilityLabel={`${hoy ? "Saludar" : "Escribir"} a ${nombre} por WhatsApp`}
                  />
                  <Button
                    title="Llamar"
                    variant="outline"
                    icon="call-outline"
                    onPress={() => llamar(tel)}
                    accessibilityLabel={`Llamar a ${nombre}`}
                  />
                </View>
              </>
            ) : (
              <Muted className="mt-4 text-center">
                No compartió su teléfono en el directorio.
              </Muted>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}
