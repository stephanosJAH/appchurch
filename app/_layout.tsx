import { useReducedMotion } from "react-native-reanimated";
import { Transiciones } from "../components/Transiciones";
import "../global.css";

import { Ionicons } from "@expo/vector-icons";
import {
  SourceSans3_400Regular,
  SourceSans3_500Medium,
  SourceSans3_600SemiBold,
  SourceSans3_700Bold,
} from "@expo-google-fonts/source-sans-3";
import {
  SourceSerif4_600SemiBold,
  SourceSerif4_700Bold,
  useFonts,
} from "@expo-google-fonts/source-serif-4";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import { Confirmacion } from "../components/Confirmacion";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Image,
  ImageBackground,
  Platform,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { BarraNavegacion } from "../components/BarraNavegacion";
import { Body, Button, Screen } from "../components/ui";
import { AuthProvider, useAuth } from "../lib/auth";
import { attachQueryLogger } from "../lib/query-logger";
import { colors, fonts } from "../lib/theme";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

// Logger de tiempos de queries (solo en desarrollo).
if (__DEV__) attachQueryLogger(queryClient);

// React Query detecta el foco con las APIs del navegador, que en React Native
// no existen: sin esto `refetchOnWindowFocus` nunca se dispara y al volver la
// app a primer plano el feed —y el badge de anuncios— siguen mostrando lo que
// había al irse. `staleTime` (30s) sigue cortando los refetch de ida y vuelta.
function onAppStateChange(status: AppStateStatus) {
  if (Platform.OS !== "web") focusManager.setFocused(status === "active");
}

function Loader() {
  return (
    // El fondo es 1920x1080 apaisado: con `cover` en vertical queda la franja
    // central, donde se cruzan el azul claro y el oscuro.
    <ImageBackground
      source={require("../assets/images-2/FONDO.jpg")}
      resizeMode="cover"
      style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 24 }}
    >
      {/* Fondo oscuro: íconos de la barra de estado en blanco mientras carga. */}
      <StatusBar style="light" />
      {/* Mismo recorte que el ícono de la app. Cuadrado redondeado y no
          círculo: el logo ocupa ~2/3 del ancho y un círculo le come las puntas. */}
      <Image
        source={require("../assets/logo-pda-centro.jpg")}
        style={{ width: 128, height: 128, borderRadius: 28 }}
        resizeMode="cover"
      />
      <ActivityIndicator size="large" color={colors.onPrimary} />
    </ImageBackground>
  );
}

// Se muestra en vez de quedar con el spinner para siempre cuando el perfil no
// carga por un error real (red, servidor) y ya se agotaron los reintentos.
function ProfileErrorScreen({ onRetry, onSignOut }: { onRetry: () => void; onSignOut: () => void }) {
  return (
    <Screen className="items-center justify-center gap-4 px-8">
      <Ionicons name="cloud-offline-outline" size={40} color={colors.outline} />
      <Body className="text-center text-ink">
        No pudimos cargar tu perfil. Revisá tu conexión e intentá de nuevo.
      </Body>
      <View className="w-full gap-2.5">
        <Button title="Reintentar" onPress={onRetry} />
        <Button title="Cerrar sesión" variant="outline" onPress={onSignOut} />
      </View>
    </Screen>
  );
}

// Redirige según haya o no sesión: protege las rutas autenticadas
// y saca al usuario logueado de la pantalla de login.
function AuthGate() {
  const animacionFoto = useReducedMotion() ? "none" : "fade";
  const { session, loading, profile, profileError, signOut, refreshProfile } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  const insets = useSafeAreaInsets();

  const esPendiente = !!session && profile?.rol === "pendiente";
  // Entró con una contraseña temporal que le dio un admin (0051): primero
  // elige la suya. Pendiente gana: sin cuenta habilitada no hay nada que cuidar.
  const debeCambiar = !!session && !esPendiente && !!profile?.debe_cambiar_password;

  useEffect(() => {
    if (loading || profileError) return; // no decidir a medias ni con el perfil roto
    // Con sesión pero sin perfil cargado aún: esperar (no decidir a medias).
    if (session && !profile) return;

    const inAuthGroup = segments[0] === "(auth)";
    const enPendiente = segments[0] === "pendiente";
    const enCambio = segments[0] === "cambiar-password";

    if (!session) {
      if (!inAuthGroup) router.replace("/(auth)/login");
    } else if (esPendiente) {
      if (!enPendiente) router.replace("/pendiente");
    } else if (debeCambiar) {
      if (!enCambio) router.replace("/cambiar-password");
    } else if (inAuthGroup || enPendiente || enCambio) {
      router.replace("/(tabs)");
    }
  }, [session, loading, profile, profileError, esPendiente, debeCambiar, segments]);

  if (loading) return <Loader />;
  if (session && profileError) {
    return <ProfileErrorScreen onRetry={refreshProfile} onSignOut={signOut} />;
  }
  // Sesión iniciada pero perfil todavía cargando (post-login): evita mostrar la
  // pantalla equivocada por un instante.
  if (session && !profile) return <Loader />;

  // La barra de pestañas va en todas las pantallas con sesión activa, no solo
  // en `(tabs)`: ver `components/BarraNavegacion.tsx`.
  const conBarra =
    !!session &&
    !esPendiente &&
    !debeCambiar &&
    segments[0] !== "(auth)" &&
    segments[0] !== "pendiente" &&
    segments[0] !== "cambiar-password";

  const stack = (
    <Stack
      screenOptions={{
        // Blanco, no crema: el header continúa el arranque del degradado de
        // las pantallas (`FondoDegradado`) en vez de cortarlo con un escalón.
        headerStyle: { backgroundColor: colors.surfaceContainerLowest },
        headerShadowVisible: false,
        // Misma tipografía que el selector Inicio/Nosotros del AppBar.
        headerTitleStyle: { color: colors.onSurface, fontFamily: fonts.sansBold, fontSize: 16 },
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="pendiente" options={{ headerShown: false }} />
      <Stack.Screen name="cambiar-password" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="aprobaciones" options={{ title: "Aprobar cuentas" }} />
      <Stack.Screen name="directorio" options={{ title: "Directorio" }} />
      <Stack.Screen name="cumpleanos" options={{ title: "Cumpleaños" }} />
      <Stack.Screen name="contenido" options={{ title: "Prédicas" }} />
      <Stack.Screen name="predica/[id]" options={{ animation: animacionFoto, title: "Prédica" }} />
      <Stack.Screen name="predica/editar" options={{ title: "Prédica" }} />
      <Stack.Screen name="mis-datos" options={{ title: "Mis datos" }} />
      <Stack.Screen name="ofrendas" options={{ title: "Ofrendas" }} />
      <Stack.Screen name="anuncios" options={{ title: "Anuncios" }} />
      <Stack.Screen name="actividad/[id]" options={{ animation: animacionFoto, title: "Evento" }} />
      <Stack.Screen name="actividad/editar" options={{ title: "Evento" }} />
      <Stack.Screen name="actividad-semanal/[id]" options={{ animation: animacionFoto, title: "Actividad" }} />
      <Stack.Screen name="actividad-semanal/editar" options={{ title: "Actividad" }} />
      <Stack.Screen name="discipulado/[id]" options={{ title: "Discipulado" }} />
      <Stack.Screen name="discipulado/editar" options={{ title: "Discipulado" }} />
      <Stack.Screen name="discipulado/discipulos" options={{ title: "Discípulos" }} />
      <Stack.Screen name="discipulado/historial" options={{ title: "Historial" }} />
      <Stack.Screen name="discipulado/pausa" options={{ title: "Pausa" }} />
      <Stack.Screen name="mi-grupo/[id]" options={{ title: "Mi discipulado" }} />
      <Stack.Screen name="ministerio/[id]" options={{ animation: animacionFoto, title: "Ministerio" }} />
      <Stack.Screen name="ministerio/editar" options={{ title: "Ministerio" }} />
      <Stack.Screen name="ministerio/integrantes" options={{ title: "Integrantes" }} />
      <Stack.Screen name="ministerio/grupos" options={{ title: "Grupos de trabajo" }} />
      <Stack.Screen name="ministerio/grupo" options={{ title: "Grupo" }} />
      <Stack.Screen name="ministerio/inventario" options={{ title: "Inventario" }} />
      <Stack.Screen name="ministerio/item" options={{ title: "Ítem" }} />
      <Stack.Screen name="ministerio/zonas" options={{ title: "Zonas" }} />
      <Stack.Screen name="ministerio/mi-clase" options={{ title: "Tu clase" }} />
      <Stack.Screen name="ministerio/zona" options={{ title: "Zona" }} />
      <Stack.Screen name="ministerio/zona-editar" options={{ title: "Zona" }} />
      <Stack.Screen name="ministerio/alumnos" options={{ title: "Alumnos" }} />
      <Stack.Screen name="ministerio/alumno-editar" options={{ title: "Editar alumno" }} />
      <Stack.Screen name="ministerio/alumno" options={{ title: "Alumno" }} />
      <Stack.Screen name="ministerio/alumno-contacto" options={{ title: "Contacto" }} />
      <Stack.Screen name="ministerio/alumno-cuidados" options={{ title: "Alergias y cuidados" }} />
      <Stack.Screen name="ministerio/alumno-gustos" options={{ title: "Hobbies y gustos" }} />
      <Stack.Screen name="ministerio/alumno-nuevo" options={{ title: "Agregar alumno" }} />
      <Stack.Screen name="ministerio/lista" options={{ title: "Registro de clase" }} />
      <Stack.Screen name="ministerio/clases" options={{ title: "Clases" }} />
      <Stack.Screen name="ministerio/clase" options={{ title: "Clase" }} />
      <Stack.Screen name="ministerio/premio" options={{ title: "Premio" }} />
      <Stack.Screen
        name="reunion/nueva"
        options={{ title: "Registrar reunión", presentation: "modal" }}
      />
      <Stack.Screen name="reunion/[id]" options={{ title: "Reunión" }} />
      <Stack.Screen name="miembro/[id]" options={{ title: "Miembro" }} />
      <Stack.Screen name="admin" options={{ headerShown: false }} />
    </Stack>
  );

  // Mismo árbol con o sin barra: cambiar la forma remontaría el navegador
  // (y perdería su estado) justo al iniciar sesión.
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Con barra, el borde inferior del dispositivo lo cubre ella: las
          pantallas no deben sumar `insets.bottom` otra vez (FABs, listas). */}
      <Transiciones>
        <SafeAreaInsetsContext.Provider value={conBarra ? { ...insets, bottom: 0 } : insets}>
          <View style={{ flex: 1 }}>{stack}</View>
        </SafeAreaInsetsContext.Provider>
        {conBarra ? <BarraNavegacion /> : null}
      </Transiciones>
      <Confirmacion />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    SourceSerif4_600SemiBold,
    SourceSerif4_700Bold,
    SourceSans3_400Regular,
    SourceSans3_500Medium,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold,
  });

  useEffect(() => {
    const sub = AppState.addEventListener("change", onAppStateChange);
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <StatusBar style="dark" />
            {fontsLoaded ? <AuthGate /> : <Loader />}
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
