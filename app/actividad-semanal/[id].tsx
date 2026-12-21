import { useBarraDetalle } from "../../components/BarraCompacta";
import { useImagenDestino } from "../../components/Transiciones";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { RichTextView } from "../../components/RichTextView";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Body, Button, Card, Chip, Muted, Screen } from "../../components/ui";
import { formatDiasSemana, formatHora } from "../../lib/date";
import { MODALIDAD_LABEL } from "../../lib/types";
import { cardShadow, colors, fonts } from "../../lib/theme";
import { useAuth } from "../../lib/auth";
import { useActividad } from "../../lib/queries/actividades";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { abrirAdjunto } from "../../lib/storage";

function DatoActividad({ icono, texto, primero }: {
  icono: keyof typeof Ionicons.glyphMap;
  texto: string;
  primero?: boolean;
}) {
  return (
    <View className={`flex-row items-center gap-3 py-4 ${primero ? "" : "border-t border-black/5"}`}>
      <View className="h-10 w-10 items-center justify-center rounded-full bg-gold-container">
        <Ionicons name={icono} size={20} color={colors.primary} />
      </View>
      <Body className="flex-1" style={{ fontFamily: fonts.sansBold, color: colors.primary, lineHeight: 23 }}>
        {texto}
      </Body>
    </View>
  );
}

export default function ActividadSemanalDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const enFoco = useIsFocused();
  const [imagenFallida, setImagenFallida] = useState<string | null>(null);
  const { isAdmin } = useAuth();
  const { data: actividad, isLoading } = useActividad(String(id));
  // Ver app/actividad/[id].tsx: el lápiz es para el admin o un líder del
  // ministerio dueño; el permiso real lo aplica la RLS.
  const { soyLider } = useSoyLiderDe(actividad?.ministerio_id ?? undefined);
  const puedeEditar = isAdmin || soyLider;

  const imagen = actividad?.adjunto_tipo === "imagen" && actividad.adjunto_url !== imagenFallida
    ? actividad.adjunto_url : null;
  const barra = useBarraDetalle(actividad?.titulo ?? "", imagen ? 252 : 126, imagen ? 106 : 58);
  const fotoDetalle = useImagenDestino(imagen, 20);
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

  const dias = formatDiasSemana(actividad.dias_semana);
  const frecuencia = actividad.dias_semana.length === 1
    ? "Todos los " + dias.toLowerCase().replace(/o$/, "os")
    : dias;
  const alto = insets.top + (imagen ? 218 : 134);

  return (
    <Screen>
      <Stack.Screen options={{
        headerTransparent: true,
        headerStyle: { backgroundColor: "transparent" },
        ...barra.opciones,
        headerShadowVisible: false,
        headerBackVisible: false,
        headerLeft: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver"
            onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/actividades")}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center rounded-full bg-cream active:opacity-70"
          >
            <Ionicons name="chevron-back" size={20} color={colors.primary} />
          </Pressable>
        ),
        headerRight: puedeEditar ? () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Editar actividad"
            onPress={() => router.push({ pathname: "/actividad-semanal/editar", params: { id: actividad.id } })}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center rounded-full bg-cream active:opacity-70"
          >
            <Ionicons name="create-outline" size={21} color={colors.primary} />
          </Pressable>
        ) : undefined,
      }} />
      {enFoco && <StatusBar style="light" />}
      <ScrollPortada desplazamiento={barra.y} style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentInsetAdjustmentBehavior="never">
        <FondoEncabezado velo={false} imagen={imagen ?? undefined}>
          <View style={{ height: alto }} />
        </FondoEncabezado>
        <View className="px-5" style={{ marginTop: imagen ? -84 : -28, paddingBottom: insets.bottom + 32 }}>
          <View pointerEvents="none" className="absolute inset-x-0 bottom-0 rounded-t-[28px] bg-cream"
            style={{ top: imagen ? 56 : 0 }} />
          {imagen && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Abrir imagen completa de la actividad"
              onPress={() => abrirAdjunto(imagen)}
              className="self-start rounded-3xl bg-white p-1 active:opacity-80"
            >
              <Image ref={fotoDetalle} source={{ uri: imagen }} resizeMode="contain"
                onError={() => setImagenFallida(imagen)}
                style={{ width: 112, height: 112, borderRadius: 20 }} />
            </Pressable>
          )}
          <View className="mb-3 mt-5 flex-row flex-wrap items-center gap-2.5">
            <Chip tone="success">Actividad semanal</Chip>
            {!actividad.activa ? <Chip tone="neutral">Inactiva</Chip> : null}
            <EtiquetaMinisterio ministerio={actividad.ministerio} audiencia={actividad.audiencia} />
          </View>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.serifBold, fontSize: 28, lineHeight: 34, color: colors.primary }}>
            {actividad.titulo}
          </Text>
          <View className="mt-5 rounded-2xl bg-white px-4" style={cardShadow}>
            <DatoActividad primero icono="calendar-outline" texto={frecuencia} />
            <DatoActividad icono="time-outline" texto={horario} />
            <DatoActividad icono={actividad.modalidad === "virtual" ? "videocam-outline" : "people-outline"}
              texto={MODALIDAD_LABEL[actividad.modalidad]} />
            {actividad.ubicacion ? <DatoActividad icono="location-outline" texto={actividad.ubicacion} /> : null}
          </View>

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
        </View>
      </ScrollPortada>
    </Screen>
  );
}
