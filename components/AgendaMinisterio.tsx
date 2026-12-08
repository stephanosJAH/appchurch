import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleProp, View, ViewStyle } from "react-native";
import { formatDiasSemana, formatFechaLarga, formatHora, formatRangoFechas, mismoDia } from "../lib/date";
import { useActividadesDeMinisterio } from "../lib/queries/actividades";
import { useEventosDeMinisterio } from "../lib/queries/eventos";
import { colors } from "../lib/theme";
import { Actividad, Evento } from "../lib/types";
import { Body, Card, Chip, Label, Muted } from "./ui";

// Agenda de un ministerio (0044), en la solapa Inicio de su detalle: sus
// actividades activas y sus próximos eventos, solo para ver. Qué filas llegan
// lo decide la RLS: quien no participa ve solo lo que es "para toda la
// iglesia"; quien participa, también lo "solo integrantes". La gestión (altas,
// inactivas, pasados) vive en la solapa Publicaciones
// (components/PublicacionesMinisterio.tsx).
export function AgendaMinisterio({
  ministerioId,
  tarjeta,
}: {
  ministerioId: string;
  tarjeta?: StyleProp<ViewStyle>;
}) {
  const router = useRouter();
  const { data: todas = [] } = useActividadesDeMinisterio(ministerioId);
  const { data: eventos = [] } = useEventosDeMinisterio(ministerioId);
  // A los líderes la RLS también les devuelve las dadas de baja.
  const actividades = todas.filter((a) => a.activa);

  if (actividades.length === 0 && eventos.length === 0) return null;

  return (
    <View>
      <View className="mb-2 mt-6 px-1">
        <Label>Agenda</Label>
      </View>
      <Card style={tarjeta} className="py-1">
        {actividades.map((a, i) => (
          <FilaActividad
            key={a.id}
            a={a}
            separador={i > 0}
            onPress={() => router.push({ pathname: "/actividad-semanal/[id]", params: { id: a.id } })}
          />
        ))}
        {eventos.map((e, i) => (
          <FilaEvento
            key={e.id}
            e={e}
            separador={actividades.length > 0 || i > 0}
            onPress={() => router.push({ pathname: "/actividad/[id]", params: { id: e.id } })}
          />
        ))}
      </Card>
    </View>
  );
}

export function FilaActividad({
  a,
  separador,
  onPress,
  icono = "chevron-forward",
}: {
  a: Actividad;
  separador: boolean;
  onPress: () => void;
  icono?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Fila
      icono="repeat"
      tinta={colors.success}
      titulo={a.titulo}
      detalle={`${formatDiasSemana(a.dias_semana)} · ${formatHora(a.hora_inicio)}`}
      soloIntegrantes={a.audiencia === "integrantes"}
      chip={!a.activa ? "Inactiva" : undefined}
      separador={separador}
      onPress={onPress}
      accion={icono}
    />
  );
}

export function FilaEvento({
  e,
  separador,
  onPress,
  icono = "chevron-forward",
}: {
  e: Evento;
  separador: boolean;
  onPress: () => void;
  icono?: keyof typeof Ionicons.glyphMap;
}) {
  const terminado = new Date(e.fecha_fin) < new Date();
  return (
    <Fila
      icono="calendar-outline"
      tinta={colors.primaryContainer}
      titulo={e.titulo}
      detalle={
        mismoDia(e.fecha_inicio, e.fecha_fin)
          ? formatFechaLarga(e.fecha_inicio)
          : formatRangoFechas(e.fecha_inicio, e.fecha_fin)
      }
      soloIntegrantes={e.audiencia === "integrantes"}
      chip={terminado ? "Finalizado" : undefined}
      separador={separador}
      onPress={onPress}
      accion={icono}
    />
  );
}

export function Fila({
  icono,
  tinta,
  titulo,
  detalle,
  soloIntegrantes,
  chip,
  separador,
  onPress,
  accion = "chevron-forward",
}: {
  icono: keyof typeof Ionicons.glyphMap;
  tinta: string;
  titulo: string;
  detalle: string;
  soloIntegrantes?: boolean;
  chip?: string;
  separador: boolean;
  onPress: () => void;
  accion?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-3 py-3 active:opacity-70"
      style={separador ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
    >
      <Ionicons name={icono} size={20} color={tinta} />
      <View className="flex-1">
        <Body className="text-ink" numberOfLines={1}>
          {titulo}
        </Body>
        <Muted className="capitalize" numberOfLines={1}>
          {detalle}
        </Muted>
      </View>
      {chip ? <Chip tone="neutral">{chip}</Chip> : null}
      {soloIntegrantes ? (
        <Ionicons name="lock-closed-outline" size={15} color={colors.outline} accessibilityLabel="Solo integrantes" />
      ) : null}
      <Ionicons name={accion} size={16} color={colors.outline} />
    </Pressable>
  );
}
