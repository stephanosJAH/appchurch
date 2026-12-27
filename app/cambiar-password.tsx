import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Image, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmarGuardado } from "../components/Confirmacion";
import { FondoEncabezado } from "../components/FondoEncabezado";
import { Body, Button, Field, Headline, KeyboardScrollView, Muted } from "../components/ui";
import { useAuth } from "../lib/auth";
import { passwordProblem, useElegirPasswordNueva } from "../lib/password";
import { acuarela, colors } from "../lib/theme";

// Cuánto se mete la hoja crema sobre la acuarela (igual que en el login).
const SOLAPA = 28;

// Después de un blanqueo (0051): la persona entró con la contraseña temporal
// que le dictó un admin y el AuthGate (app/_layout.tsx) la retiene acá hasta
// que elija una propia. Misma portada que el login y `pendiente`, que es de
// donde viene.
export default function CambiarPasswordObligatorio() {
  const insets = useSafeAreaInsets();
  const { profile, signOut } = useAuth();
  const elegir = useElegirPasswordNueva();
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ver, setVer] = useState(false);
  const [validar, setValidar] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const errorNueva = !validar
    ? undefined
    : !nueva ? "Escribí tu contraseña nueva." : passwordProblem(nueva) ?? undefined;
  const errorRepetir = validar && nueva && nueva !== repetir ? "Las contraseñas no coinciden." : undefined;

  const guardar = async () => {
    setValidar(true);
    setErrorServidor(null);
    if (!nueva || passwordProblem(nueva) || nueva !== repetir) return;
    try {
      // Al recargarse el perfil sin la marca, el AuthGate lleva al inicio.
      await elegir.mutateAsync(nueva);
      confirmarGuardado("Contraseña guardada");
    } catch (e: any) {
      setErrorServidor(e?.message ?? "No se pudo guardar la contraseña. Probá de nuevo.");
    }
  };

  const ojo = {
    rightIcon: (ver ? "eye-off-outline" : "eye-outline") as keyof typeof Ionicons.glyphMap,
    onRightIconPress: () => setVer((v) => !v),
    secureTextEntry: !ver,
    autoCapitalize: "none" as const,
    autoCorrect: false,
    autoComplete: "new-password" as const,
    textContentType: "newPassword" as const,
  };

  const nombre = profile?.nombre_completo?.trim().split(" ")[0];

  return (
    <View className="flex-1" style={{ backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <KeyboardScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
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
            <Headline>{nombre ? `Hola, ${nombre}` : "Elegí tu contraseña"}</Headline>
          </View>
          <Body className="mt-1 mb-6">
            Entraste con una contraseña temporal. Elegí una nueva, que solo sepas vos, para seguir.
          </Body>

          <Field
            label="Contraseña nueva"
            icon="key-outline"
            value={nueva}
            onChangeText={setNueva}
            placeholder="••••••••"
            error={errorNueva}
            accessibilityLabel="Contraseña nueva"
            {...ojo}
          />
          <Field
            label="Repetir contraseña"
            icon="key-outline"
            value={repetir}
            onChangeText={setRepetir}
            placeholder="••••••••"
            error={errorRepetir}
            accessibilityLabel="Repetir contraseña"
            returnKeyType="done"
            onSubmitEditing={guardar}
            {...ojo}
          />
          {!errorNueva && <Muted className="-mt-2 mb-4">Mínimo 8 caracteres, no solo números.</Muted>}
          {errorServidor ? (
            <Muted className="mb-3 text-danger" accessibilityLiveRegion="polite">
              {errorServidor}
            </Muted>
          ) : null}

          <Button title="Guardar contraseña" onPress={guardar} loading={elegir.isPending} />

          <View className="flex-1" />

          <View className="mt-6">
            <Button
              title="Cerrar sesión"
              variant="ghost"
              icon="log-out-outline"
              onPress={() => signOut()}
              disabled={elegir.isPending}
            />
          </View>
        </View>
      </KeyboardScrollView>
    </View>
  );
}
