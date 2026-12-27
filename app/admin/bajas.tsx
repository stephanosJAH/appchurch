import { useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, Label, Muted, Screen } from "../../components/ui";
import { formatHora } from "../../lib/date";
import { colors, fonts } from "../../lib/theme";
import { DIAS_SEMANA, Discipulado } from "../../lib/types";
import {
  useDiscipuladosInactivos,
  useReactivarDiscipulado,
} from "../../lib/queries/discipulados";

const salida = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const reacomodo = LinearTransition.duration(190).reduceMotion(ReduceMotion.System);

function fechaBaja(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });
}

export default function AdminBajas() {
  const consulta = useDiscipuladosInactivos();
  const inactivos = consulta.data ?? [];
  const reactivar = useReactivarDiscipulado();
  // Un fallo al reactivar queda junto a su fila, no en un diálogo.
  const [errorDe, setErrorDe] = useState<string | null>(null);

  const onReactivar = (d: Discipulado) => {
    Alert.alert(
      "Reactivar discipulado",
      `«${d.nombre ?? d.descripcion_etaria ?? "Discipulado"}» vuelve a estar activo, sin discipulador asignado.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Reactivar",
          onPress: () => {
            setErrorDe(null);
            reactivar.mutate(d.id, {
              onSuccess: () => confirmarGuardado("Discipulado reactivado"),
              onError: () => setErrorDe(d.id),
            });
          },
        },
      ]
    );
  };

  let contenido;
  if (consulta.isPending) {
    contenido = <FilasCargando avatar={false} />;
  } else if (consulta.isError && !consulta.data) {
    contenido = <ErrorCarga reintentar={() => void consulta.refetch()} />;
  } else if (inactivos.length === 0) {
    contenido = (
      <EstadoVacio
        icono="archive-outline"
        titulo="No hay discipulados dados de baja"
        detalle="Cuando des de baja un grupo, vas a poder consultar el motivo y reactivarlo desde acá."
      />
    );
  } else {
    contenido = (
      <>
        <Label className="mb-2 px-1">Dados de baja · {inactivos.length}</Label>
        <BloqueLista>
          {inactivos.map((d, i) => {
            const nombre = d.nombre ?? d.descripcion_etaria ?? "Discipulado";
            const enCurso = reactivar.isPending && reactivar.variables === d.id;
            return (
              <Animated.View key={d.id} exiting={salida} layout={reacomodo}>
                <FilaLista
                  primero={i === 0}
                  titulo={nombre}
                  detalle={`${DIAS_SEMANA[d.dia_semana]} · ${formatHora(d.hora_inicio)}`}
                  pie={
                    <>
                      <View className="mt-2 rounded-lg bg-surface-low px-3 py-2">
                        <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 12, color: colors.onSurfaceVariant }}>
                          Motivo{d.fecha_baja ? ` · ${fechaBaja(d.fecha_baja)}` : ""}
                        </Text>
                        <Text style={{ fontFamily: fonts.sans, fontSize: 14, lineHeight: 19, color: colors.onSurface, marginTop: 2 }}>
                          {d.motivo_baja ?? "Sin motivo cargado"}
                        </Text>
                      </View>
                      {errorDe === d.id ? (
                        <Muted className="mt-1.5 text-danger" accessibilityLiveRegion="polite">
                          No se pudo reactivar. Probá de nuevo.
                        </Muted>
                      ) : null}
                      <View className="mt-2.5 self-start">
                        <Button
                          title="Reactivar"
                          variant="outline"
                          size="sm"
                          onPress={() => onReactivar(d)}
                          disabled={reactivar.isPending}
                          loading={enCurso}
                        />
                      </View>
                    </>
                  }
                />
              </Animated.View>
            );
          })}
        </BloqueLista>
      </>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={consulta.isRefetching} onRefresh={() => void consulta.refetch()} />
        }
      >
        {contenido}
      </ScrollView>
    </Screen>
  );
}
