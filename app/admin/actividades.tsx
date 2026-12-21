import Animated, { FadeOut, LinearTransition } from "react-native-reanimated";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Image, View } from "react-native";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Body, Button, Card, Chip, KeyboardScrollView, Label, Muted, Title } from "../../components/ui";
import { formatDiasSemana, formatHora } from "../../lib/date";
import { useActividadesAdmin, useDeleteActividad } from "../../lib/queries/actividades";
import { aTextoPlano } from "../../lib/richText";
import { colors } from "../../lib/theme";

// Listado de gestión de todas las actividades semanales (de la iglesia y de
// cada ministerio). El formulario vive en app/actividad-semanal/editar.tsx,
// fuera de `admin/`, porque también lo usan los líderes de ministerio (0044).
export default function AdminActividades() {
  const router = useRouter();
  const { data: actividades = [] } = useActividadesAdmin();
  const del = useDeleteActividad();

  const eliminar = (id: string) => {
    Alert.alert("Eliminar", "¿Eliminar esta actividad? Esta acción no se puede deshacer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          del.mutate(id, {
            onSuccess: () => confirmarGuardado("Actividad eliminada"),
            onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar la actividad."),
          }),
      },
    ]);
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Button title="+ Nueva actividad" onPress={() => router.push("/actividad-semanal/editar")} />

      <Label className="mb-2 mt-4">Actividades ({actividades.length})</Label>
      <View className="gap-2.5">
        {actividades.map((a) => (
          <Animated.View key={a.id} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(180)}>
            <Card>
              <View className="mb-2 flex-row items-center justify-between gap-2">
                <EtiquetaMinisterio ministerio={a.ministerio} audiencia={a.audiencia} className="flex-1" />
                {!a.activa && <Chip tone="neutral">inactiva</Chip>}
              </View>
              <View className="flex-row gap-3">
                {a.adjunto_url && a.adjunto_tipo === "imagen" ? (
                  <Image source={{ uri: a.adjunto_url }} style={{ width: 56, height: 56, borderRadius: 8 }} />
                ) : a.adjunto_url ? (
                  <View className="h-14 w-14 items-center justify-center rounded-lg bg-surface-mid">
                    <Ionicons name="document-text-outline" size={22} color={colors.primaryContainer} />
                  </View>
                ) : null}
                <View className="flex-1">
                  <Title numberOfLines={2} className="text-base">{a.titulo}</Title>
                  <Muted className="mt-1">
                    {formatDiasSemana(a.dias_semana)} · {formatHora(a.hora_inicio)}
                  </Muted>
                </View>
              </View>
              {a.descripcion ? (
                <Body className="mt-2" numberOfLines={2}>
                  {aTextoPlano(a.descripcion)}
                </Body>
              ) : null}
              <View className="mt-3 flex-row gap-2">
                <Button
                  title="Editar"
                  variant="outline"
                  size="sm"
                  onPress={() => router.push({ pathname: "/actividad-semanal/editar", params: { id: a.id } })}
                />
                <Button title="Eliminar" disabled={del.isPending} loading={del.isPending && del.variables === a.id} variant="danger" size="sm" onPress={() => eliminar(a.id)} />
              </View>
            </Card>
          </Animated.View>
        ))}
      </View>
    </KeyboardScrollView>
  );
}
