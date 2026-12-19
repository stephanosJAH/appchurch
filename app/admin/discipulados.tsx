import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { Card, Chip, Label, Muted, Screen, Title } from "../../components/ui";
import { formatHora } from "../../lib/date";
import { enPausaHoy } from "../../lib/pausa";
import { colors } from "../../lib/theme";
import { DIAS_SEMANA } from "../../lib/types";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { nombreDePerfil, useProfiles } from "../../lib/queries/profiles";

export default function AdminDiscipulados() {
  const router = useRouter();
  const { data: discipulados = [] } = useDiscipulados();
  const { data: profiles = [] } = useProfiles();

  const nombreProfile = (id: string | null) =>
    nombreDePerfil(profiles.find((p) => p.id === id)) ?? "Sin asignar";

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 96 }}>
        <Label className="mb-2 mt-1">Discipulados ({discipulados.length})</Label>
        <View className="gap-2.5">
          {discipulados.map((d) => (
            <Pressable key={d.id} onPress={() => router.push(`/discipulado/${d.id}`)} className="active:opacity-80">
              <Card>
                <View className="flex-row items-start justify-between">
                  <Title numberOfLines={1} className="flex-1 pr-2">
                    {d.nombre ?? d.descripcion_etaria ?? "Discipulado"}
                  </Title>
                  <Ionicons name="chevron-forward" size={18} color={colors.outline} />
                </View>
                <Muted className="mt-1 text-gold">
                  {DIAS_SEMANA[d.dia_semana]} · {formatHora(d.hora_inicio)}
                </Muted>
                <View className="mt-3 flex-row flex-wrap items-center gap-2 border-t border-black/5 pt-3">
                  <Chip tone="navy">{d.sexo}</Chip>
                  {enPausaHoy(d) && <Chip tone="neutral">En pausa</Chip>}
                  <View className="flex-row items-center gap-1">
                    <Ionicons name="person-outline" size={13} color={colors.outline} />
                    <Muted>{nombreProfile(d.discipulador_id)}</Muted>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {/* FAB */}
      <Pressable
        onPress={() => router.push("/discipulado/editar")}
        style={{
          shadowColor: "#04162e",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.25,
          shadowRadius: 10,
          elevation: 6,
        }}
        className="absolute bottom-5 right-5 h-14 w-14 items-center justify-center rounded-full bg-navy active:opacity-90"
      >
        <Ionicons name="add" size={28} color="#fff" />
      </Pressable>
    </Screen>
  );
}
