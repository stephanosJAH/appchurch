import { Ionicons } from "@expo/vector-icons";
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Image, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBarraDetalle } from "../../components/BarraCompacta";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { Pulsable } from "../../components/Movimiento";
import { RichTextView } from "../../components/RichTextView";
import { ScrollPortada } from "../../components/ScrollPortada";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { useImagenDestino } from "../../components/Transiciones";
import { Body, Button, Card, Chip, Muted, Screen, Skeleton } from "../../components/ui";
import { formatFechaHoraCorta, formatHora, mismoDia } from "../../lib/date";
import { cardShadow, colors, fonts } from "../../lib/theme";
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
  const texto = new Date(iso).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function horaDe(iso: string): string {
  const d = new Date(iso);
  return formatHora(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
}

function capitalizar(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Mismo renglón que el detalle de actividad semanal: icono en círculo dorado
// claro y el dato en azul, con separador tenue entre filas.
function DatoEvento({ icono, texto, primero }: {
  icono: keyof typeof Ionicons.glyphMap;
  texto: string;
  primero?: boolean;
}) {
  return (
    <View
      className="flex-row items-center gap-3 py-4"
      style={primero ? undefined : { borderTopWidth: 1, borderTopColor: colors.hairline }}
    >
      <View className="h-10 w-10 items-center justify-center rounded-full bg-gold-container">
        <Ionicons name={icono} size={20} color={colors.primary} />
      </View>
      <Body className="flex-1" style={{ fontFamily: fonts.sansBold, color: colors.primary, lineHeight: 23 }}>
        {texto}
      </Body>
    </View>
  );
}

function BotonCircular({ icono, etiqueta, onPress }: {
  icono: keyof typeof Ionicons.glyphMap;
  etiqueta: string;
  onPress: () => void;
}) {
  return (
    <Pulsable
      tipo="boton"
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={onPress}
      hitSlop={8}
      className="h-10 w-10 items-center justify-center rounded-full bg-cream"
    >
      <Ionicons name={icono} size={icono === "chevron-back" ? 20 : 21} color={colors.primary} />
    </Pulsable>
  );
}

export default function ActividadDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const enFoco = useIsFocused();
  const [imagenFallida, setImagenFallida] = useState<string | null>(null);
  const { isAdmin } = useAuth();
  const { data: evento, isPending, isError, error, refetch } = useEvento(String(id));
  // Lo edita el admin o cualquier líder del ministerio dueño (0044). Solo
  // decide si se muestra el lápiz: el permiso real lo aplica la RLS.
  const { soyLider } = useSoyLiderDe(evento?.ministerio_id ?? undefined);
  const puedeEditar = isAdmin || soyLider;

  const imagen = evento?.adjunto_tipo === "imagen" && evento.adjunto_url !== imagenFallida
    ? evento.adjunto_url : null;
  const barra = useBarraDetalle(evento?.titulo ?? "", imagen ? 252 : 126, imagen ? 106 : 58);
  const fotoDetalle = useImagenDestino(imagen, 20);

  const volver = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/actividades"));

  // `.single()` responde PGRST116 cuando no hay fila: el evento se borró o la
  // RLS no lo deja ver. Eso es "no encontrado", no un fallo de conexión.
  const noEncontrado = isError && (error as { code?: string } | null)?.code === "PGRST116";

  if (!evento) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "" }} />
        {isPending ? (
          <View className="p-5">
            <Skeleton height={112} width={112} radius={20} />
            <Skeleton width={120} height={22} radius={11} style={{ marginTop: 20 }} />
            <Skeleton width="80%" height={28} style={{ marginTop: 14 }} />
            <Skeleton height={200} radius={16} style={{ marginTop: 20 }} />
          </View>
        ) : (
          <View className="p-4 pt-6">
            {noEncontrado ? (
              <EstadoVacio
                icono="calendar-clear-outline"
                titulo="No encontramos el evento"
                detalle="Puede que lo hayan borrado o que ya no esté disponible para vos."
                accion={{ texto: "Volver", ejecutar: volver }}
              />
            ) : (
              <ErrorCarga reintentar={() => void refetch()} />
            )}
          </View>
        )}
      </Screen>
    );
  }

  const unDia = mismoDia(evento.fecha_inicio, evento.fecha_fin);
  const ahora = Date.now();
  const finalizado = new Date(evento.fecha_fin).getTime() < ahora;
  const enCurso = !finalizado && new Date(evento.fecha_inicio).getTime() <= ahora;
  const alto = insets.top + (imagen ? 218 : 134);

  return (
    <Screen>
      <Stack.Screen options={{
        headerTransparent: true,
        headerStyle: { backgroundColor: "transparent" },
        ...barra.opciones,
        headerShadowVisible: false,
        headerBackVisible: false,
        headerLeft: () => <BotonCircular icono="chevron-back" etiqueta="Volver" onPress={volver} />,
        headerRight: puedeEditar ? () => (
          <BotonCircular
            icono="create-outline"
            etiqueta="Editar evento"
            onPress={() => router.push({ pathname: "/actividad/editar", params: { id: evento.id } })}
          />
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
            <Pulsable
              accessibilityRole="button"
              accessibilityLabel="Abrir el flyer completo del evento"
              onPress={() => abrirAdjunto(imagen)}
              className="self-start rounded-3xl bg-white p-1"
            >
              <Image ref={fotoDetalle} source={{ uri: imagen }} resizeMode="contain"
                onError={() => setImagenFallida(imagen)}
                style={{ width: 112, height: 112, borderRadius: 20 }} />
            </Pulsable>
          )}

          {/* El alcance siempre; el tipo, solo en lo de la iglesia y si no es "general". */}
          <View className="mb-3 mt-5 flex-row flex-wrap items-center gap-2.5">
            <Chip tone="navy">Evento</Chip>
            {!evento.ministerio && evento.tipo !== "general" ? (
              <Chip tone={TONE[evento.tipo] ?? "neutral"}>{capitalizar(evento.tipo)}</Chip>
            ) : null}
            {finalizado ? <Chip tone="neutral">Finalizado</Chip> : null}
            {enCurso ? <Chip tone="success">En curso</Chip> : null}
            <EtiquetaMinisterio ministerio={evento.ministerio} audiencia={evento.audiencia} />
          </View>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.serifBold, fontSize: 28, lineHeight: 34, color: colors.primary }}>
            {evento.titulo}
          </Text>

          <View className="mt-5 rounded-2xl bg-white px-4" style={cardShadow}>
            {unDia ? (
              <>
                <DatoEvento primero icono="calendar-outline" texto={fechaLarga(evento.fecha_inicio)} />
                <DatoEvento icono="time-outline" texto={`${horaDe(evento.fecha_inicio)} – ${horaDe(evento.fecha_fin)}`} />
              </>
            ) : (
              <>
                <DatoEvento primero icono="calendar-outline"
                  texto={`Desde el ${capitalizar(formatFechaHoraCorta(evento.fecha_inicio))}`} />
                <DatoEvento icono="calendar-number-outline"
                  texto={`Hasta el ${capitalizar(formatFechaHoraCorta(evento.fecha_fin))}`} />
              </>
            )}
            {evento.ubicacion ? <DatoEvento icono="location-outline" texto={evento.ubicacion} /> : null}
          </View>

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
        </View>
      </ScrollPortada>
    </Screen>
  );
}
