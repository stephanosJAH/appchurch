import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, View } from "react-native";
import { RichTextView } from "../../components/RichTextView";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Body, Button, Card, Chip, Muted, Screen, Title } from "../../components/ui";
import { formatDiasSemana, formatHora } from "../../lib/date";
import { colors } from "../../lib/theme";
import { useAuth } from "../../lib/auth";
import { useActividad } from "../../lib/queries/actividades";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { abrirAdjunto } from "../../lib/storage";

export default function ActividadSemanalDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { data: actividad, isLoading } = useActividad(String(id));
  // Ver app/actividad/[id].tsx: el lápiz es para el admin o un líder del
  // ministerio dueño; el permiso real lo aplica la RLS.
  const { soyLider } = useSoyLiderDe(actividad?.ministerio_id ?? undefined);
  const puedeEditar = isAdmin || soyLider;

  if (isLoading) {
    return (
      <Screen className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </Screen>
    );
  }

  if (!actividad) {
    return (
      <Screen className="items-center justify-center p-8">
        <Muted>No se encontró la actividad.</Muted>
      </Screen>
    );
  }

  const horario = `${formatHora(actividad.hora_inicio)}${
    actividad.hora_fin ? ` – ${formatHora(actividad.hora_fin)}` : ""
  }`;

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: puedeEditar
            ? () => (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: "/actividad-semanal/editar", params: { id: actividad.id } })
                  }
                  hitSlop={10}
                  accessibilityLabel="Editar actividad"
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
        {actividad.adjunto_url && actividad.adjunto_tipo === "imagen" ? (
          <Image
            source={{ uri: actividad.adjunto_url }}
            resizeMode="contain"
            style={{ width: "100%", height: 380, borderRadius: 16, backgroundColor: "#04162e0d" }}
            className="mb-4"
          />
        ) : null}

        <View className="mb-3 flex-row flex-wrap items-center gap-2.5">
          <Chip tone="success">Actividad semanal</Chip>
          {!actividad.activa ? <Chip tone="neutral">Inactiva</Chip> : null}
          <EtiquetaMinisterio ministerio={actividad.ministerio} audiencia={actividad.audiencia} />
        </View>

        <Title className="text-2xl">{actividad.titulo}</Title>

        {/* Días y horario */}
        <View className="mt-3 flex-row items-center gap-1.5">
          <Ionicons name="repeat-outline" size={16} color={colors.tertiary} />
          <Muted className="text-gold">{formatDiasSemana(actividad.dias_semana)}</Muted>
        </View>
        <View className="mt-1.5 flex-row items-center gap-1.5">
          <Ionicons name="time-outline" size={16} color={colors.outline} />
          <Muted>{horario}</Muted>
        </View>
        <View className="mt-1.5 flex-row items-center gap-1.5">
          <Ionicons name="ellipse-outline" size={16} color={colors.outline} />
          <Muted className="capitalize">{actividad.modalidad}</Muted>
        </View>
        {actividad.ubicacion ? (
          <View className="mt-1.5 flex-row items-center gap-1.5">
            <Ionicons name="location-outline" size={16} color={colors.outline} />
            <Muted>{actividad.ubicacion}</Muted>
          </View>
        ) : null}

        {/* Descripción */}
        {actividad.descripcion ? (
          <Card className="mt-4">
            <RichTextView descripcion={actividad.descripcion} />
          </Card>
        ) : null}

        {/* Enlace virtual */}
        {actividad.enlace_virtual ? (
          <Card className="mt-4 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface-mid">
              <Ionicons name="videocam-outline" size={24} color={colors.primaryContainer} />
            </View>
            <View className="flex-1">
              <Body className="text-ink">Enlace virtual</Body>
              <Muted numberOfLines={1}>{actividad.enlace_virtual}</Muted>
            </View>
            <Button title="Abrir" size="sm" onPress={() => abrirAdjunto(actividad.enlace_virtual)} />
          </Card>
        ) : null}

        {/* PDF adjunto */}
        {actividad.adjunto_url && actividad.adjunto_tipo === "pdf" ? (
          <Card className="mt-4 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface-mid">
              <Ionicons name="document-text-outline" size={24} color={colors.primaryContainer} />
            </View>
            <View className="flex-1">
              <Body className="text-ink">Documento adjunto</Body>
              <Muted>PDF</Muted>
            </View>
            <Button title="Abrir" size="sm" onPress={() => abrirAdjunto(actividad.adjunto_url)} />
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
