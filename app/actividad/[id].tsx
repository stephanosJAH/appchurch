import { useImagenDestino } from "../../components/Transiciones";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, View } from "react-native";
import { RichTextView } from "../../components/RichTextView";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Body, Button, Card, Chip, Muted, Screen, Title } from "../../components/ui";
import { formatFechaHoraCorta, formatHora, mismoDia } from "../../lib/date";
import { colors } from "../../lib/theme";
import { useAuth } from "../../lib/auth";
import { useEvento } from "../../lib/queries/eventos";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { abrirAdjunto } from "../../lib/storage";

const TONE: Record<string, "navy" | "gold" | "neutral"> = {
  general: "navy",
  discipulado: "gold",
  otro: "neutral",
};

function fechaLarga(iso: string): string {
  return new Date(iso).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function horaDe(iso: string): string {
  const d = new Date(iso);
  return formatHora(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
}

export default function ActividadDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { data: evento, isLoading } = useEvento(String(id));
  // Lo edita el admin o cualquier líder del ministerio dueño (0044). Solo
  // decide si se muestra el lápiz: el permiso real lo aplica la RLS.
  const { soyLider } = useSoyLiderDe(evento?.ministerio_id ?? undefined);
  const puedeEditar = isAdmin || soyLider;

  const fotoDetalle = useImagenDestino(evento?.adjunto_url, 16);
  if (isLoading) {
    return (
      <Screen className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </Screen>
    );
  }

  if (!evento) {
    return (
      <Screen className="items-center justify-center p-8">
        <Muted>No se encontró el evento.</Muted>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: puedeEditar
            ? () => (
                <Pressable
                  onPress={() => router.push({ pathname: "/actividad/editar", params: { id: evento.id } })}
                  hitSlop={10}
                  accessibilityLabel="Editar evento"
                  className="active:opacity-60"
                >
                  <Ionicons name="create-outline" size={22} color={colors.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Flyer / imagen */}
        {evento.adjunto_url && evento.adjunto_tipo === "imagen" ? (
          <Image
            ref={fotoDetalle} source={{ uri: evento.adjunto_url }}
            resizeMode="contain"
            style={{ width: "100%", height: 380, borderRadius: 16, backgroundColor: "#04162e0d" }}
            className="mb-4"
          />
        ) : null}

        {/* El alcance siempre; el tipo, solo en lo de la iglesia y si no es "general". */}
        <EtiquetaMinisterio ministerio={evento.ministerio} audiencia={evento.audiencia} className="mb-3" />
        {!evento.ministerio && evento.tipo !== "general" ? (
          <View className="mb-3 self-start">
            <Chip tone={TONE[evento.tipo] ?? "neutral"}>{evento.tipo}</Chip>
          </View>
        ) : null}

        <Title className="text-2xl">{evento.titulo}</Title>

        {/* Fecha y hora */}
        {mismoDia(evento.fecha_inicio, evento.fecha_fin) ? (
          <>
            <View className="mt-3 flex-row items-center gap-1.5">
              <Ionicons name="calendar-outline" size={16} color={colors.tertiary} />
              <Muted className="capitalize text-gold">{fechaLarga(evento.fecha_inicio)}</Muted>
            </View>
            <View className="mt-1.5 flex-row items-center gap-1.5">
              <Ionicons name="time-outline" size={16} color={colors.outline} />
              <Muted>
                {horaDe(evento.fecha_inicio)} – {horaDe(evento.fecha_fin)}
              </Muted>
            </View>
          </>
        ) : (
          <View className="mt-3 flex-row items-center gap-1.5">
            <Ionicons name="calendar-outline" size={16} color={colors.tertiary} />
            <Muted className="capitalize text-gold">
              {formatFechaHoraCorta(evento.fecha_inicio)} – {formatFechaHoraCorta(evento.fecha_fin)}
            </Muted>
          </View>
        )}
        {evento.ubicacion ? (
          <View className="mt-1.5 flex-row items-center gap-1.5">
            <Ionicons name="location-outline" size={16} color={colors.outline} />
            <Muted>{evento.ubicacion}</Muted>
          </View>
        ) : null}

        {/* Descripción */}
        {evento.descripcion ? (
          <Card className="mt-4">
            <RichTextView descripcion={evento.descripcion} />
          </Card>
        ) : null}

        {/* PDF adjunto */}
        {evento.adjunto_url && evento.adjunto_tipo === "pdf" ? (
          <Card className="mt-4 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface-mid">
              <Ionicons name="document-text-outline" size={24} color={colors.primaryContainer} />
            </View>
            <View className="flex-1">
              <Body className="text-ink">Documento adjunto</Body>
              <Muted>PDF</Muted>
            </View>
            <Button title="Abrir" size="sm" onPress={() => abrirAdjunto(evento.adjunto_url)} />
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
