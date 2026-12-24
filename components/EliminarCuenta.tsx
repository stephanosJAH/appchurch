import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Alert, View } from "react-native";
import { useEliminarMiCuenta } from "../lib/queries/profiles";
import { colors } from "../lib/theme";
import { Pulsable } from "./Movimiento";
import { Body, Button, Card, Muted } from "./ui";

// Exigido por la App Store (guideline 5.1.1(v)): toda cuenta creada desde la
// app se tiene que poder borrar desde la app. Va en Mis datos (fila, al pie) y
// también en Pendiente (botón), porque una cuenta sin aprobar no llega a Perfil
// ni a Mis datos.
function useEliminarCuenta() {
  const eliminar = useEliminarMiCuenta();

  const ejecutar = () =>
    eliminar.mutate(undefined, {
      onError: (e: any) =>
        Alert.alert(
          "No se pudo eliminar",
          e?.message?.includes("ultimo_admin")
            ? "Sos el único administrador. Nombrá a otro antes de eliminar tu cuenta."
            : "Revisá tu conexión e intentá de nuevo."
        ),
    });

  const confirmar = () =>
    Alert.alert(
      "Eliminar mi cuenta",
      "Se borran tu usuario, tu contraseña y tu acceso a la app. No se puede deshacer.\n\n" +
        "Tu ficha en el padrón de la iglesia la sigue administrando la iglesia; si querés que " +
        "también la borren, pedíselo a un administrador.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Eliminar", style: "destructive", onPress: ejecutar },
      ]
    );

  return { confirmar, eliminando: eliminar.isPending };
}

// Botón suelto, para Pendiente.
export function EliminarCuentaButton() {
  const { confirmar, eliminando } = useEliminarCuenta();
  return (
    <Button
      title="Eliminar mi cuenta"
      variant="ghost"
      icon="trash-outline"
      onPress={confirmar}
      loading={eliminando}
    />
  );
}

// Fila al pie de Mis datos: misma forma que «Cambiar contraseña», en rojo y
// con la consecuencia a la vista antes de tocar.
export function EliminarCuentaFila() {
  const { confirmar, eliminando } = useEliminarCuenta();
  return (
    <Card className="mt-4">
      <Pulsable
        onPress={confirmar}
        disabled={eliminando}
        accessibilityRole="button"
        accessibilityLabel="Eliminar mi cuenta"
        accessibilityHint="Pide confirmación antes de borrar tu usuario"
        accessibilityState={{ busy: eliminando, disabled: eliminando }}
        className="flex-row items-center gap-3"
      >
        <View
          className="h-9 w-9 items-center justify-center rounded-full"
          style={{ backgroundColor: "rgba(186, 26, 26, 0.08)" }}
        >
          <Ionicons name="trash-outline" size={18} color={colors.error} />
        </View>
        <View className="flex-1">
          <Body className="text-danger">Eliminar mi cuenta</Body>
          <Muted>Borra tu usuario y tu acceso. No se puede deshacer.</Muted>
        </View>
        {eliminando ? (
          <ActivityIndicator color={colors.error} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={colors.outline} />
        )}
      </Pulsable>
    </Card>
  );
}
