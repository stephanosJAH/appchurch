import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { BotonFlotante } from "../../components/BotonFlotante";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { FotoMinisterio } from "../../components/FotoMinisterio";
import { Button, Label, Muted, Screen } from "../../components/ui";
import {
  useMinisterios,
  useMinisteriosInactivos,
  useReactivarMinisterio,
} from "../../lib/queries/ministerios";
import { colors } from "../../lib/theme";
import { Ministerio } from "../../lib/types";

// ABM de ministerios — espejo de admin/discipulados.tsx. A diferencia de los
// discipulados, los dados de baja se administran acá mismo y no en una pantalla
// aparte (admin/bajas.tsx): son pocos y la lista entra cómoda.

const salida = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const reacomodo = LinearTransition.duration(190).reduceMotion(ReduceMotion.System);

function fechaBaja(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function nombresLideres(m: Ministerio): string {
  const nombres = (m.lideres ?? []).map((l) => l.nombre_completo ?? "Sin nombre");
  return nombres.length ? nombres.join(" · ") : "Sin líderes asignados";
}

export default function AdminMinisterios() {
  const router = useRouter();
  const activos = useMinisterios();
  const inactivos = useMinisteriosInactivos();
  const reactivar = useReactivarMinisterio();
  const ministerios = activos.data ?? [];
  const dadosDeBaja = inactivos.data ?? [];
  // Un fallo al reactivar queda junto a su fila, no en un diálogo.
  const [errorDe, setErrorDe] = useState<string | null>(null);

  const onReactivar = (m: Ministerio) => {
    Alert.alert(
      "Reactivar ministerio",
      `«${m.nombre}» vuelve a estar activo, con los líderes y los integrantes que tenía.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Reactivar",
          onPress: () => {
            setErrorDe(null);
            reactivar.mutate(m.id, {
              onSuccess: () => confirmarGuardado("Ministerio reactivado"),
              onError: () => setErrorDe(m.id),
            });
          },
        },
      ]
    );
  };

  const refrescar = () => {
    void activos.refetch();
    void inactivos.refetch();
  };

  let lista;
  if (activos.isPending) {
    lista = <FilasCargando />;
  } else if (activos.isError && !activos.data) {
    lista = <ErrorCarga reintentar={() => void activos.refetch()} />;
  } else if (ministerios.length === 0) {
    lista = (
      <EstadoVacio
        icono="sparkles-outline"
        titulo="Todavía no hay ministerios"
        detalle="Creá el primero con el botón + y asignale sus líderes."
      />
    );
  } else {
    lista = (
      <BloqueLista>
        {ministerios.map((m, i) => (
          <Animated.View key={m.id} layout={reacomodo}>
            <FilaLista
              primero={i === 0}
              inicio={<FotoMinisterio nombre={m.nombre} imagenUrl={m.imagen_url} size={44} />}
              titulo={m.nombre}
              detalle={nombresLideres(m)}
              onPress={() => router.push({ pathname: "/ministerio/[id]", params: { id: m.id } })}
              accessibilityLabel={`${m.nombre}. Líderes: ${nombresLideres(m)}`}
            />
          </Animated.View>
        ))}
      </BloqueLista>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={activos.isRefetching || inactivos.isRefetching} onRefresh={refrescar} />
        }
      >
        {!activos.isPending && ministerios.length > 0 && (
          <Label className="mb-2 px-1">Ministerios activos · {ministerios.length}</Label>
        )}
        {lista}

        {dadosDeBaja.length > 0 && (
          <Animated.View layout={reacomodo} className="mt-7">
            <Label className="mb-2 px-1">Dados de baja · {dadosDeBaja.length}</Label>
            <BloqueLista>
              {dadosDeBaja.map((m, i) => {
                const enCurso = reactivar.isPending && reactivar.variables === m.id;
                return (
                  <Animated.View key={m.id} exiting={salida} layout={reacomodo}>
                    <FilaLista
                      primero={i === 0}
                      inicio={<FotoMinisterio nombre={m.nombre} imagenUrl={m.imagen_url} size={44} />}
                      titulo={m.nombre}
                      detalle={`${m.motivo_baja ?? "Sin motivo cargado"}${m.fecha_baja ? ` · Baja: ${fechaBaja(m.fecha_baja)}` : ""}`}
                      pie={
                        errorDe === m.id ? (
                          <Muted className="mt-1 text-danger" accessibilityLiveRegion="polite">
                            No se pudo reactivar. Probá de nuevo.
                          </Muted>
                        ) : null
                      }
                      fin={
                        <View>
                          <Button
                            title="Reactivar"
                            variant="outline"
                            size="sm"
                            onPress={() => onReactivar(m)}
                            disabled={reactivar.isPending}
                            loading={enCurso}
                          />
                        </View>
                      }
                    />
                  </Animated.View>
                );
              })}
            </BloqueLista>
          </Animated.View>
        )}
        {inactivos.isError && !inactivos.data && !activos.isPending && (
          <Muted className="mt-6 px-1" style={{ color: colors.onSurfaceVariant }}>
            No pudimos cargar los ministerios dados de baja. Deslizá hacia abajo para reintentar.
          </Muted>
        )}
      </ScrollView>
      <BotonFlotante etiqueta="Nuevo ministerio" onPress={() => router.push("/ministerio/editar")} />
    </Screen>
  );
}
