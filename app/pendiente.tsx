import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Image, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EliminarCuentaButton } from "../components/EliminarCuenta";
import { EnlacesAyuda } from "../components/EnlacesAyuda";
import { FondoEncabezado } from "../components/FondoEncabezado";
import { Body, Button, Headline, Muted } from "../components/ui";
import { useAuth } from "../lib/auth";
import { acuarela, colors, fonts } from "../lib/theme";

// Cuánto se mete la hoja crema sobre la acuarela (igual que en el login).
const SOLAPA = 28;

type Paso = { titulo: string; detalle: string; estado: "hecho" | "actual" | "pendiente" };

// Un paso del recorrido de la cuenta: hecho (check navy), el actual (reloj
// dorado) y lo que falta (círculo vacío). El estado va también en texto para
// el lector de pantalla.
function PasoCuenta({ paso, ultimo }: { paso: Paso; ultimo: boolean }) {
  const icono =
    paso.estado === "hecho" ? "checkmark" : paso.estado === "actual" ? "hourglass-outline" : null;
  return (
    <View
      className="flex-row gap-3"
      accessible
      accessibilityLabel={`${paso.titulo}. ${paso.detalle}. ${
        paso.estado === "hecho" ? "Listo" : paso.estado === "actual" ? "En curso" : "Falta"
      }`}
    >
      <View className="items-center">
        <View
          className="h-8 w-8 items-center justify-center rounded-full"
          style={
            paso.estado === "hecho"
              ? { backgroundColor: colors.primary }
              : paso.estado === "actual"
                ? { backgroundColor: colors.tertiaryContainer }
                : { borderWidth: 1.5, borderColor: colors.outlineVariant }
          }
        >
          {icono ? (
            <Ionicons
              name={icono}
              size={16}
              color={paso.estado === "hecho" ? "#fff" : colors.onTertiaryContainer}
            />
          ) : null}
        </View>
        {!ultimo && <View className="w-px flex-1" style={{ backgroundColor: colors.outlineVariant, minHeight: 18 }} />}
      </View>
      <View className="flex-1" style={{ paddingBottom: ultimo ? 0 : 18 }}>
        <Text
          style={{
            fontFamily: fonts.sansSemibold,
            fontSize: 16,
            lineHeight: 22,
            color: paso.estado === "pendiente" ? colors.onSurfaceVariant : colors.primary,
            marginTop: 4,
          }}
        >
          {paso.titulo}
        </Text>
        <Muted className="mt-0.5">{paso.detalle}</Muted>
      </View>
    </View>
  );
}

// Pantalla para cuentas recién registradas que aún no fueron habilitadas.
// El usuario está logueado pero con rol 'pendiente' (sin acceso): el AuthGate
// (app/_layout.tsx) lo trae acá hasta que un obrero/admin lo active a 'miembro'.
// Misma portada que el login, que es lo último que vio antes de llegar.
export default function Pendiente() {
  const insets = useSafeAreaInsets();
  const { profile, signOut, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);
  // Tras tocar «Actualizar estado» sin novedades se avisa junto al botón; si
  // la cuenta fue habilitada, el AuthGate saca de esta pantalla solo.
  const [sinNovedades, setSinNovedades] = useState(false);

  const actualizar = async () => {
    setChecking(true);
    setSinNovedades(false);
    try {
      await refreshProfile();
      setSinNovedades(true);
    } finally {
      setChecking(false);
    }
  };

  const nombre = profile?.nombre_completo?.trim().split(" ")[0];
  const pasos: Paso[] = [
    { titulo: "Cuenta creada", detalle: "Ya podés ingresar con tu teléfono o usuario.", estado: "hecho" },
    {
      titulo: "Revisión de un líder",
      detalle: "Un líder o administrador confirma quién sos y la vincula a tu ficha.",
      estado: "actual",
    },
    {
      titulo: "Acceso a la app",
      detalle: "Eventos, anuncios, calendario y el directorio de la iglesia.",
      estado: "pendiente",
    },
  ];

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
      >
        {/* Si se tira hacia abajo en iOS, se ve azul y no crema por encima de la portada. */}
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: -1000, left: 0, right: 0, height: 1000, backgroundColor: acuarela.medianoche }}
        />

        <FondoEncabezado>
          <View style={{ paddingTop: insets.top + 40, paddingBottom: SOLAPA + 32 }} className="items-center px-6">
            <Image
              source={require("../assets/logo-login.png")}
              accessibilityRole="image"
              accessibilityLabel="PDA, Puertas de Adoración. Nuestro espacio digital"
              resizeMode="contain"
              style={{ width: 180, height: Math.round((180 * 319) / 642) }}
            />
          </View>
        </FondoEncabezado>

        {/* Hoja crema superpuesta, como en el login */}
        <View
          className="flex-1 px-6"
          style={{
            marginTop: -SOLAPA,
            borderTopLeftRadius: SOLAPA,
            borderTopRightRadius: SOLAPA,
            backgroundColor: colors.background,
            paddingTop: 28,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <View accessibilityRole="header">
            <Headline>{nombre ? `Hola, ${nombre}` : "Tu cuenta está en revisión"}</Headline>
          </View>
          <Body className="mt-1">
            Tu cuenta se creó y está esperando que un líder o administrador la habilite.
          </Body>

          <View className="mt-7">
            {pasos.map((p, i) => (
              <PasoCuenta key={p.titulo} paso={p} ultimo={i === pasos.length - 1} />
            ))}
          </View>

          <View className="mt-8">
            <Button title="Actualizar estado" icon="refresh" onPress={actualizar} loading={checking} />
          </View>
          <View className="mt-2 min-h-[40px] items-center">
            {sinNovedades ? (
              <Animated.View
                entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
                exiting={FadeOut.duration(100).reduceMotion(ReduceMotion.System)}
                accessibilityLiveRegion="polite"
              >
                <Muted className="text-center">
                  Todavía está pendiente. Si ya te avisaron que te aprobaron, esperá unos minutos y
                  volvé a intentar.
                </Muted>
              </Animated.View>
            ) : (
              <Muted className="text-center">
                Si ya te avisaron que te aprobaron, tocá «Actualizar estado».
              </Muted>
            )}
          </View>

          <View className="flex-1" />

          <View className="mt-6">
            <Button
              title="Cerrar sesión"
              variant="ghost"
              icon="log-out-outline"
              onPress={() => signOut()}
            />
            <EliminarCuentaButton />
            <EnlacesAyuda />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
