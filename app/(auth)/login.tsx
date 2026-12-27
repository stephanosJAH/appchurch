import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Pressable, ScrollView, Text, type TextInputInstance, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { EnlacesAyuda } from "../../components/EnlacesAyuda";
import { Indicador, pulsoSeleccion, useIndicador } from "../../components/Movimiento";
import { Body, Button, Field, Headline, Label, Muted } from "../../components/ui";
import { identifierToEmail, isValidIdentifier, normalizeIdentifier } from "../../lib/authIdentity";
import { passwordProblem } from "../../lib/password";
import { supabase } from "../../lib/supabase";
import { acuarela, colors, fonts } from "../../lib/theme";

type Mode = "login" | "signup";
type Errores = { nombre?: string; identificador?: string; password?: string; confirmacion?: string };

const PESTANAS: readonly { key: Mode; label: string }[] = [
  { key: "login", label: "Ingresar" },
  { key: "signup", label: "Crear cuenta" },
];

// Cuánto se mete la hoja crema sobre la acuarela (mismo radio que Ministerio).
const SOLAPA = 28;

// Traduce errores de Supabase (que hablan de "email") a algo entendible: acá el
// identificador es un usuario/teléfono, no un correo.
function traducirError(msg?: string): string {
  if (!msg) return "No se pudo completar la operación. Probá de nuevo.";
  const m = msg.toLowerCase();
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Ese dato ya tiene una cuenta. Si es el teléfono de tu familia y ya lo usó otra persona, escribí otro dato (por ejemplo tu nombre y apellido).";
  if (m.includes("invalid login credentials")) return "Usuario o contraseña incorrectos.";
  if (m.includes("network") || m.includes("fetch")) return "No hay conexión. Revisá internet y probá de nuevo.";
  if (m.includes("weak") || m.includes("password")) return "La contraseña no cumple los requisitos mínimos.";
  return msg;
}

export default function Login() {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>("login");
  const [identificador, setIdentificador] = useState("");
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [nombre, setNombre] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const { medir, medida } = useIndicador(mode);
  // «Siguiente» en el teclado pasa al campo de abajo.
  const refIdentificador = useRef<TextInputInstance>(null);
  const refPassword = useRef<TextInputInstance>(null);
  const refConfirmacion = useRef<TextInputInstance>(null);

  const isLogin = mode === "login";

  const cambiarModo = (nuevo: Mode) => {
    if (nuevo === mode) return;
    pulsoSeleccion();
    setMode(nuevo);
    setErrores({});
    setErrorGeneral(null);
  };

  // Al escribir se borra el error de ese campo: el aviso ya cumplió.
  const editar = (campo: keyof Errores, set: (v: string) => void) => (v: string) => {
    set(v);
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }));
    if (errorGeneral) setErrorGeneral(null);
  };

  const validar = (): Errores => {
    const id = identificador.trim();
    const e: Errores = {};
    if (!isLogin && !nombre.trim()) e.nombre = "Escribí tu nombre.";
    if (!id) e.identificador = isLogin ? "Escribí tu teléfono o usuario." : "Escribí tu teléfono.";
    else if (!isLogin && !isValidIdentifier(id)) e.identificador = "Usá un teléfono válido, o al menos 3 letras o números.";
    if (!password) e.password = "Escribí tu contraseña.";
    else if (!isLogin) {
      const problema = passwordProblem(password);
      if (problema) e.password = problema;
    }
    // Se compara solo si la contraseña ya es válida: un error por campo.
    if (!isLogin && !e.password) {
      if (!confirmacion) e.confirmacion = "Repetí la contraseña.";
      else if (confirmacion !== password) e.confirmacion = "Las contraseñas no coinciden.";
    }
    return e;
  };

  const submit = async () => {
    if (loading) return;
    const e = validar();
    setErrores(e);
    setErrorGeneral(null);
    if (Object.values(e).some(Boolean)) return;

    const id = identificador.trim();
    setLoading(true);
    try {
      const emailSintetico = identifierToEmail(id);
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email: emailSintetico, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: emailSintetico,
          password,
          options: { data: { nombre_completo: nombre.trim(), username: normalizeIdentifier(id) } },
        });
        if (error) throw error;
        // Sin verificación de email: si no vino sesión, iniciamos sesión directo.
        if (!data.session) {
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email: emailSintetico,
            password,
          });
          if (signInError) throw signInError;
        }
      }
    } catch (err: any) {
      setErrorGeneral(traducirError(err?.message));
    } finally {
      setLoading(false);
    }
  };

  const forgotPassword = () => {
    Alert.alert("Recuperá tu contraseña", "Pedíselo a un administrador de la iglesia: puede asignarte una nueva.");
  };

  return (
    <KeyboardAvoidingView className="flex-1" style={{ backgroundColor: colors.background }} behavior="padding">
      {/* Fondo oscuro arriba: íconos de la barra de estado en blanco. */}
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {/* Si se tira hacia abajo en iOS, se ve azul y no crema por encima de la portada. */}
        <View
          pointerEvents="none"
          style={{ position: "absolute", top: -1000, left: 0, right: 0, height: 1000, backgroundColor: acuarela.medianoche }}
        />

        {/* Portada: misma acuarela que la pantalla de carga. La marca es una
            sola imagen (assets/logo-login.png): el logo blanco de PDA con
            «Nuestro espacio digital» debajo, en Source Sans 3. */}
        <FondoEncabezado>
          <View style={{ paddingTop: insets.top + 48 }} className="items-center px-6">
            <Image
              source={require("../../assets/logo-login.png")}
              accessibilityRole="header"
              accessibilityLabel="PDA, Puertas de Adoración. Nuestro espacio digital"
              resizeMode="contain"
              // Alto explícito: con `aspectRatio` Android la dibujaba al tamaño
              // natural del PNG, más ancha que la pantalla.
              style={{ width: 220, height: Math.round((220 * 319) / 642) }}
            />
          </View>

          {/* Pestañas blancas con subrayado dorado, como el selector del feed. */}
          <View
            accessibilityRole="tablist"
            className="mt-8 flex-row justify-center gap-8"
            style={{ paddingBottom: SOLAPA + 20 }}
          >
            {PESTANAS.map((p) => {
              const activa = mode === p.key;
              return (
                <Pressable
                  key={p.key}
                  onLayout={medir(p.key)}
                  onPress={() => cambiarModo(p.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activa }}
                  hitSlop={10}
                  className="active:opacity-70"
                >
                  <Text
                    style={{ fontFamily: activa ? fonts.sansBold : fonts.sansMedium, color: activa ? "#fff" : "#dce4f3" }}
                    className="text-[16px] leading-6"
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
            <Indicador medida={medida} abajo={SOLAPA + 12} />
          </View>
        </FondoEncabezado>

        {/* Hoja crema superpuesta: un solo bloque, sin tarjeta adentro. */}
        <View
          className="flex-1 px-6"
          style={{
            marginTop: -SOLAPA,
            borderTopLeftRadius: SOLAPA,
            borderTopRightRadius: SOLAPA,
            backgroundColor: colors.background,
            paddingTop: 28,
            paddingBottom: insets.bottom + 24,
          }}
        >
          <Headline>{isLogin ? "Bienvenido de nuevo" : "Sumate al espacio digital de PDA"}</Headline>
          <Body className="mb-6 mt-1">
            {isLogin
              ? "Ingresá con tu teléfono y tu contraseña."
              : "Un administrador va a aprobar tu cuenta antes de que puedas usarla."}
          </Body>

          {!isLogin && (
            <Field
              label="Nombre completo"
              icon="person-outline"
              value={nombre}
              onChangeText={editar("nombre", setNombre)}
              placeholder="Como figurás en tu discipulado"
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => refIdentificador.current?.focus()}
              error={errores.nombre}
            />
          )}

          {/* Sin keyboardType="phone-pad": si no hay teléfono propio, o el
              familiar ya tiene cuenta, esta misma caja acepta otro dato
              (ver isValidIdentifier / traducirError). */}
          <Field
            ref={refIdentificador}
            label={isLogin ? "Teléfono o usuario" : "Teléfono"}
            icon="call-outline"
            value={identificador}
            onChangeText={editar("identificador", setIdentificador)}
            placeholder="Tu número de teléfono"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => refPassword.current?.focus()}
            error={errores.identificador}
          />
          {!isLogin && !errores.identificador && (
            <Muted className="-mt-2 mb-4">
              ¿No tenés teléfono propio, o el de tu familia ya tiene cuenta? Escribí tu nombre y apellido.
            </Muted>
          )}

          {/* Contraseña con label + enlace de recuperación */}
          <View className="mb-1.5 flex-row items-center justify-between">
            <Label>Contraseña</Label>
            {isLogin ? (
              <Pressable onPress={forgotPassword} hitSlop={8} accessibilityRole="button" className="active:opacity-70">
                <Text style={{ fontFamily: fonts.sansSemibold, color: colors.primary }} className="text-sm">
                  ¿Olvidaste tu contraseña?
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Field
            ref={refPassword}
            icon="lock-closed-outline"
            rightIcon={showPassword ? "eye-off-outline" : "eye-outline"}
            onRightIconPress={() => setShowPassword((v) => !v)}
            value={password}
            onChangeText={editar("password", setPassword)}
            placeholder="••••••••"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoComplete={isLogin ? "current-password" : "new-password"}
            textContentType={isLogin ? "password" : "newPassword"}
            onSubmitEditing={isLogin ? submit : () => refConfirmacion.current?.focus()}
            returnKeyType={isLogin ? "go" : "next"}
            submitBehavior={isLogin ? "blurAndSubmit" : "submit"}
            accessibilityLabel="Contraseña"
            error={errores.password}
          />
          {!isLogin && !errores.password && <Muted className="-mt-2 mb-4">Mínimo 8 caracteres, no solo números.</Muted>}

          {!isLogin && (
            <Field
              ref={refConfirmacion}
              label="Repetir contraseña"
              icon="lock-closed-outline"
              value={confirmacion}
              onChangeText={editar("confirmacion", setConfirmacion)}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={submit}
              returnKeyType="go"
              error={errores.confirmacion}
            />
          )}

          {errorGeneral ? (
            <Animated.View
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(100)}
              accessibilityLiveRegion="polite"
              className="mb-4 flex-row items-start rounded-lg px-3.5 py-3"
              style={{ backgroundColor: colors.errorContainer }}
            >
              <Ionicons name="alert-circle-outline" size={18} color={colors.onErrorContainer} style={{ marginTop: 1 }} />
              <Text style={{ fontFamily: fonts.sans, color: colors.onErrorContainer }} className="ml-2 flex-1 text-sm leading-5">
                {errorGeneral}
              </Text>
            </Animated.View>
          ) : null}

          <View className="mt-2">
            <Button
              title={isLogin ? "Ingresar" : "Crear cuenta"}
              icon="arrow-forward"
              onPress={submit}
              loading={loading}
            />
          </View>

          <View className="flex-1" />

          <EnlacesAyuda />
          <Muted className="mt-10 text-center text-xs">© 2026 AMPIUP. Todos los derechos reservados.</Muted>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
