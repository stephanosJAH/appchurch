import Animated, { FadeOut, LinearTransition } from "react-native-reanimated";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Image, View } from "react-native";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Body, Button, Card, Chip, KeyboardScrollView, Label, Muted, Title } from "../../components/ui";
import { formatFechaLarga, formatRangoFechas, mismoDia } from "../../lib/date";
import { useDeleteEvento, useEventosAdmin } from "../../lib/queries/eventos";
import { aTextoPlano } from "../../lib/richText";
import { colors } from "../../lib/theme";

// Listado de gestión de todos los eventos (de la iglesia y de cada
// ministerio). El formulario vive en app/actividad/editar.tsx, fuera de
// `admin/`, porque también lo usan los líderes de ministerio (0044).
export default function AdminEventos() {
  const router = useRouter();
  const { data: eventos = [] } = useEventosAdmin();
  const del = useDeleteEvento();

  const eliminar = (id: string) => {
    Alert.alert("Eliminar", "¿Eliminar este evento? Esta acción no se puede deshacer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          del.mutate(id, {
            onSuccess: () => confirmarGuardado("Evento eliminado"),
            onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar el evento."),
          }),
      },
    ]);
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Button title="+ Nuevo evento" onPress={() => router.push("/actividad/editar")} />

      <Label className="mb-2 mt-4">Eventos ({eventos.length})</Label>
      <View className="gap-2.5">
        {eventos.map((e) => {
          const vigente = new Date(e.fecha_fin) >= new Date();
          return (
            <Animated.View key={e.id} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(180)}>
              <Card>
                <View className="mb-2 flex-row items-center justify-between gap-2">
                  <EtiquetaMinisterio ministerio={e.ministerio} audiencia={e.audiencia} className="flex-1" />
                  {!e.ministerio && e.tipo !== "general" ? <Chip tone="navy">{e.tipo}</Chip> : null}
                  {!vigente && <Chip tone="neutral">finalizado</Chip>}
                </View>
                <View className="flex-row gap-3">
                  {e.adjunto_url && e.adjunto_tipo === "imagen" ? (
                    <Image source={{ uri: e.adjunto_url }} style={{ width: 56, height: 56, borderRadius: 8 }} />
                  ) : e.adjunto_url ? (
                    <View className="h-14 w-14 items-center justify-center rounded-lg bg-surface-mid">
                      <Ionicons name="document-text-outline" size={22} color={colors.primaryContainer} />
                    </View>
                  ) : null}
                  <View className="flex-1">
                    <Title numberOfLines={2} className="text-base">{e.titulo}</Title>
                    <Muted className="mt-1 capitalize">
                      {mismoDia(e.fecha_inicio, e.fecha_fin)
                        ? formatFechaLarga(e.fecha_inicio)
                        : formatRangoFechas(e.fecha_inicio, e.fecha_fin)}
                    </Muted>
                  </View>
                </View>
                {e.descripcion ? (
                  <Body className="mt-2" numberOfLines={2}>
                    {aTextoPlano(e.descripcion)}
                  </Body>
                ) : null}
                <View className="mt-3 flex-row gap-2">
                  <Button
                    title="Editar"
                    variant="outline"
                    size="sm"
                    onPress={() => router.push({ pathname: "/actividad/editar", params: { id: e.id } })}
                  />
                  <Button title="Eliminar" disabled={del.isPending} loading={del.isPending && del.variables === e.id} variant="danger" size="sm" onPress={() => eliminar(e.id)} />
                </View>
              </Card>
            </Animated.View>
          );
        })}
      </View>
    </KeyboardScrollView>
  );
}
