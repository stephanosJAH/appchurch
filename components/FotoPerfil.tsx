import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Image, View } from "react-native";
import Animated, {
  Easing, FadeIn, FadeOut, cancelAnimation, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";
import { Pulsable } from "./Movimiento";
import { useGuardarFotoPerfil } from "../lib/queries/profiles";
import { elegirFotoPerfil, urlFotoPerfil } from "../lib/storage";
import { colors } from "../lib/theme";
import { Avatar } from "./ui";

const TAMANO = 96;

export function FotoPerfil({ nombre, fotoPath, size }: {
  nombre?: string | null; fotoPath?: string | null; size: number;
}) {
  const uri = urlFotoPerfil(fotoPath);
  const [actual, mostrar] = useState(uri);
  // Mantener la imagen anterior mientras se descarga la nueva.
  useEffect(() => {
    if (uri === actual) return;
    if (!uri) {
      mostrar(null);
      return;
    }
    let vigente = true;
    Image.prefetch(uri).then(ok => {
      if (vigente) mostrar(ok ? uri : null);
    }).catch(() => { if (vigente) mostrar(null); });
    return () => { vigente = false; };
  }, [uri, actual]);
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View key={actual ?? "inicial"} entering={FadeIn.duration(220)}
        exiting={FadeOut.duration(220)} style={{ position: "absolute", inset: 0 }}>
        <Avatar name={nombre} foto={actual} size={size} />
      </Animated.View>
    </View>
  );
}

function AroCarga() {
  const reducido = useReducedMotion();
  const giro = useSharedValue(0);
  useEffect(() => {
    if (reducido) return;
    giro.value = withRepeat(withTiming(360, { duration: 950, easing: Easing.linear }), -1);
    return () => cancelAnimation(giro);
  }, [giro, reducido]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ rotate: giro.value + "deg" }] }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", inset: 0, alignItems: "center",
      justifyContent: "center", borderRadius: TAMANO / 2, backgroundColor: "rgba(4,22,46,0.48)" }}>
      <Animated.View style={[{ position: "absolute", inset: -2, borderRadius: TAMANO / 2 + 2,
        borderWidth: 3, borderColor: colors.tertiaryContainer, borderRightColor: "transparent" }, estilo]} />
      <Ionicons name="cloud-upload-outline" size={26} color="white" />
    </View>
  );
}

// El avatar de la pantalla de Perfil, editable: tocarlo elige una foto o, si ya
// hay una, ofrece cambiarla o quitarla.
export function FotoPerfilEditable({
  userId,
  nombre,
  fotoPath,
}: {
  userId: string;
  nombre?: string | null;
  fotoPath: string | null;
}) {
  const guardar = useGuardarFotoPerfil();

  const avisarError = () =>
    Alert.alert("No se pudo guardar la foto", "Revisá tu conexión e intentá de nuevo.");

  const cambiar = async () => {
    try {
      const foto = await elegirFotoPerfil();
      if (foto) guardar.mutate({ userId, foto }, { onError: avisarError });
    } catch {
      Alert.alert("No se pudo abrir la foto", "Probá con otra imagen.");
    }
  };

  const quitar = () => guardar.mutate({ userId, foto: null }, { onError: avisarError });

  const alTocar = () => {
    if (!fotoPath) {
      cambiar();
      return;
    }
    Alert.alert("Foto de perfil", undefined, [
      { text: "Cambiar foto", onPress: cambiar },
      { text: "Quitar foto", style: "destructive", onPress: quitar },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  return (
    <Pulsable
      onPress={alTocar}
      disabled={guardar.isPending}
      accessibilityState={{ busy: guardar.isPending }}
      accessibilityRole="button"
      accessibilityLabel={fotoPath ? "Cambiar o quitar foto de perfil" : "Agregar foto de perfil"}
      className="active:opacity-80"
    >
      <FotoPerfil nombre={nombre} fotoPath={fotoPath} size={TAMANO} />
      {guardar.isPending && <AroCarga />}
      <View
        className="absolute -bottom-0.5 -right-0.5 h-8 w-8 items-center justify-center rounded-full border-2 border-white"
        style={{ backgroundColor: colors.primary }}
      >
        <Ionicons name="camera" size={15} color="#fff" />
      </View>
    </Pulsable>
  );
}
