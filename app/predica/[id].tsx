import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, TextInput, View } from "react-native";
import { PortadaPredica } from "../../components/Predicaciones";
import { RichTextView } from "../../components/RichTextView";
import {
  Body,
  Button,
  Card,
  Chip,
  Headline,
  KeyboardScrollView,
  Label,
  Muted,
  Screen,
} from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { fechaLabel } from "../../lib/date";
import { useGuardarNota, useMiNota, usePredica, usePuedoPublicarPredicas } from "../../lib/queries/predicas";
import { estaVacio } from "../../lib/richText";
import { abrirAdjunto, urlPdfPredica } from "../../lib/storage";
import { colors, fonts } from "../../lib/theme";
import { abrirVideo } from "../../lib/youtube";

// Detalle de una prédica (0046): video, resumen, PDF y las notas propias.
// Las notas son privadas: solo las lee quien las escribe (RLS de
// `notas_predica`), ni siquiera un admin.

export default function PredicaDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: predica, isLoading } = usePredica(id);
  const { puedoPublicar } = usePuedoPublicarPredicas();

  if (isLoading) {
    return (
      <Screen className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </Screen>
    );
  }
  if (!predica) {
    return (
      <Screen className="items-center justify-center p-8">
        <Muted>No se encontró la prédica.</Muted>
      </Screen>
    );
  }

  const pdf = urlPdfPredica(predica.pdf_path);

  return (
    <KeyboardScrollView>
      <Stack.Screen
        options={{
          title: "Prédica",
          headerRight: puedoPublicar
            ? () => (
                <Pressable
                  onPress={() => router.push({ pathname: "/predica/editar", params: { id: predica.id } })}
                  hitSlop={10}
                  className="active:opacity-60"
                  accessibilityLabel="Editar reunión"
                >
                  <Ionicons name="create-outline" size={22} color={colors.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />

      {/* Video: la miniatura abre YouTube (abrirVideo rearma la URL desde el ID). */}
      {predica.video_id ? (
        <Pressable
          onPress={() => abrirVideo(predica.video_id as string)}
          className="mb-4 overflow-hidden rounded-2xl active:opacity-90"
          accessibilityRole="button"
          accessibilityLabel="Ver la prédica en YouTube"
        >
          <PortadaPredica videoId={predica.video_id}>
            <View className="absolute inset-0 items-center justify-center">
              <View
                className="items-center justify-center rounded-full"
                style={{ width: 56, height: 56, backgroundColor: "rgba(4,22,46,0.72)" }}
              >
                <Ionicons name="play" size={26} color="#ffffff" style={{ marginLeft: 3 }} />
              </View>
            </View>
          </PortadaPredica>
        </Pressable>
      ) : (
        // No usa `Card`: la portada llega a los bordes (ver `Marco` en
        // components/Predicaciones.tsx).
        <View className="mb-4 overflow-hidden rounded-2xl bg-surface">
          <PortadaPredica videoId={null} />
          <View className="p-4">
            <View className="flex-row items-center gap-3">
              <Ionicons name="videocam-outline" size={20} color={colors.onSurfaceVariant} />
              <Muted className="flex-1">El video todavía no está disponible.</Muted>
            </View>
            {/* El link llega después de la reunión: atajo directo para medios. */}
            {puedoPublicar && (
              <View className="mt-3 self-start">
                <Button
                  title="Cargar link del video"
                  icon="logo-youtube"
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: "/predica/editar", params: { id: predica.id } })}
                />
              </View>
            )}
          </View>
        </View>
      )}

      {!predica.publicada && (
        <View className="mb-2 flex-row">
          <Chip tone="neutral">Borrador: solo lo ve el equipo que publica</Chip>
        </View>
      )}

      <Headline>{predica.titulo}</Headline>
      <Muted className="mt-1 capitalize">{fechaLabel(predica.fecha)}</Muted>
      {(predica.predicador || predica.cita_biblica) && (
        <View className="mt-3 gap-1.5">
          {predica.predicador && (
            <View className="flex-row items-center gap-2">
              <Ionicons name="person-outline" size={15} color={colors.onSurfaceVariant} />
              <Body>{predica.predicador}</Body>
            </View>
          )}
          {predica.cita_biblica && (
            <View className="flex-row items-center gap-2">
              <Ionicons name="book-outline" size={15} color={colors.onSurfaceVariant} />
              <Body>{predica.cita_biblica}</Body>
            </View>
          )}
        </View>
      )}

      {pdf && (
        <View className="mt-4 self-start">
          <Button
            title="Abrir resumen en PDF"
            icon="document-text-outline"
            variant="outline"
            onPress={() => abrirAdjunto(pdf)}
          />
        </View>
      )}

      {!estaVacio(predica.resumen ?? "") && (
        <Card className="mt-5">
          <Label className="mb-2">Resumen</Label>
          <RichTextView descripcion={predica.resumen} />
        </Card>
      )}

      <MisNotas predicaId={predica.id} />
    </KeyboardScrollView>
  );
}

/* ============================ Mis notas ============================ */

// Cuánto se espera después de la última tecla para guardar en la base.
const ESPERA_GUARDADO = 1500;
const REINTENTO_SIN_CONEXION = 15000;

type Estado = "cargando" | "listo" | "pendiente" | "guardando" | "guardado" | "sin-conexion";

// Autoguardado con dos capas: cada cambio queda al instante en el teléfono
// (AsyncStorage) y, un rato después de dejar de escribir, en la base. El
// borrador local se borra recién cuando la base confirmó ese mismo texto.
// La gente escribe durante el culto, con mala señal: perder una nota es el
// error que no se perdona. Al reabrir con un borrador sin subir, el borrador
// manda y se reintenta.
function MisNotas({ predicaId }: { predicaId: string }) {
  const { session } = useAuth();
  const userId = session?.user?.id ?? "";
  const claveBorrador = `nota-borrador:${userId}:${predicaId}`;
  const { data: nota, isLoading, isError } = useMiNota(predicaId);
  const guardar = useGuardarNota(predicaId);

  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<Estado>("cargando");
  const ultimoGuardado = useRef<string | null>(null);
  const textoActual = useRef("");
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enVuelo = useRef(false);
  const inicializado = useRef(false);

  const subir = useCallback(async () => {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
    const valor = textoActual.current;
    if (enVuelo.current || valor === ultimoGuardado.current) return;
    enVuelo.current = true;
    setEstado("guardando");
    try {
      await guardar.mutateAsync(valor);
      ultimoGuardado.current = valor;
      if (textoActual.current === valor) {
        await AsyncStorage.removeItem(claveBorrador).catch(() => {});
        setEstado("guardado");
      }
    } catch {
      // El texto ya está en el teléfono. Se reintenta solo, sin apuro, para no
      // martillar la red mientras no hay señal.
      enVuelo.current = false;
      setEstado("sin-conexion");
      temporizador.current = setTimeout(() => void subir(), REINTENTO_SIN_CONEXION);
      return;
    }
    enVuelo.current = false;
    // Si se siguió escribiendo mientras subía, va otra vuelta.
    if (textoActual.current !== ultimoGuardado.current) programar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveBorrador, guardar.mutateAsync]);

  const programar = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => void subir(), ESPERA_GUARDADO);
  };

  // Carga inicial, una sola vez: borrador del teléfono si quedó uno sin subir,
  // si no la nota de la base.
  useEffect(() => {
    if (inicializado.current || isLoading || !userId) return;
    inicializado.current = true;
    void (async () => {
      const borrador = await AsyncStorage.getItem(claveBorrador).catch(() => null);
      const guardado = nota?.texto ?? "";
      // Si la consulta falló, no sabemos qué hay en la base: el borrador manda,
      // y sin borrador no se sube nada hasta que la persona escriba.
      ultimoGuardado.current = isError ? null : guardado;
      const inicial = borrador ?? guardado;
      textoActual.current = inicial;
      setTexto(inicial);
      if (borrador !== null && borrador !== guardado) {
        setEstado("pendiente");
        programar();
      } else {
        setEstado("listo");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, userId]);

  // Al salir de la pantalla o pasar la app a segundo plano, se sube lo que haya.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") void subir();
    });
    return () => {
      sub.remove();
      void subir();
    };
  }, [subir]);

  const cambiar = (t: string) => {
    setTexto(t);
    textoActual.current = t;
    setEstado("pendiente");
    void AsyncStorage.setItem(claveBorrador, t).catch(() => {});
    programar();
  };

  const leyenda: Record<Estado, string> = {
    cargando: "",
    listo: "Se guardan solas mientras escribís.",
    pendiente: "Escribiendo…",
    guardando: "Guardando…",
    guardado: "Guardado",
    "sin-conexion": "Sin conexión: quedó guardado en el teléfono y se sube cuando vuelva la señal.",
  };

  return (
    <View className="mt-6">
      <View className="mb-1.5 flex-row items-center gap-2">
        <Ionicons name="lock-closed-outline" size={14} color={colors.onSurfaceVariant} />
        <Label>Mis notas</Label>
      </View>
      <Muted className="mb-2">Son privadas: solo vos las ves.</Muted>

      {estado === "cargando" ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <TextInput
            value={texto}
            onChangeText={cambiar}
            onBlur={() => void subir()}
            multiline
            maxLength={20000}
            placeholder="Lo que te habló, versículos para volver a leer, cosas por las que orar…"
            placeholderTextColor={colors.outline}
            textAlignVertical="top"
            style={{ fontFamily: fonts.sans, minHeight: 180 }}
            className="rounded-xl border border-outline bg-surface p-3 text-base text-ink"
          />
          <View className="mt-1.5 flex-row items-center gap-1.5">
            {estado === "guardado" && (
              <Ionicons name="checkmark-circle" size={14} color={colors.onSurfaceVariant} />
            )}
            {estado === "sin-conexion" && (
              <Ionicons name="cloud-offline-outline" size={14} color={colors.onSurfaceVariant} />
            )}
            <Muted className="flex-1 text-xs">{leyenda[estado]}</Muted>
          </View>
        </>
      )}
    </View>
  );
}
