import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { BotonFlotante } from "../../components/BotonFlotante";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Label, Muted, Screen } from "../../components/ui";
import { formatDiasSemana, formatHora } from "../../lib/date";
import { useActividadesAdmin, useDeleteActividad } from "../../lib/queries/actividades";
import { colors } from "../../lib/theme";
import { Actividad } from "../../lib/types";

// Listado de gestión de todas las actividades semanales (de la iglesia y de
// cada ministerio). El formulario vive en app/actividad-semanal/editar.tsx,
// fuera de `admin/`, porque también lo usan los líderes de ministerio (0044).

const salida = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const reacomodo = LinearTransition.duration(190).reduceMotion(ReduceMotion.System);

function horario(a: Actividad) {
  return `${formatDiasSemana(a.dias_semana)} · ${formatHora(a.hora_inicio)}${a.hora_fin ? ` – ${formatHora(a.hora_fin)}` : ""}`;
}

function Miniatura({ a }: { a: Actividad }) {
  if (a.adjunto_url && a.adjunto_tipo === "imagen") {
    return (
      <Image
        source={{ uri: a.adjunto_url }}
        style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surfaceContainerHigh }}
      />
    );
  }
  return (
    <View className="h-12 w-12 items-center justify-center rounded-xl bg-gold-container">
      <Ionicons name="repeat" size={22} color={colors.primary} />
    </View>
  );
}

export default function AdminActividades() {
  const router = useRouter();
  const consulta = useActividadesAdmin();
  const del = useDeleteActividad();
  const [errorDe, setErrorDe] = useState<string | null>(null);

  const { activas, inactivas } = useMemo(() => {
    const lista = consulta.data ?? [];
    return { activas: lista.filter((a) => a.activa), inactivas: lista.filter((a) => !a.activa) };
  }, [consulta.data]);

  const eliminar = (a: Actividad) => {
    Alert.alert("Eliminar actividad", `¿Eliminar «${a.titulo}»? Esta acción no se puede deshacer.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () => {
          setErrorDe(null);
          del.mutate(a.id, {
            onSuccess: () => confirmarGuardado("Actividad eliminada"),
            onError: () => setErrorDe(a.id),
          });
        },
      },
    ]);
  };

  const grupo = (titulo: string, actividades: Actividad[], apagadas?: boolean) =>
    actividades.length === 0 ? null : (
      <Animated.View layout={reacomodo} className="mb-6">
        <Label className="mb-2 px-1">{titulo} · {actividades.length}</Label>
        <BloqueLista>
          {actividades.map((a, i) => {
            const borrando = del.isPending && del.variables === a.id;
            return (
              <Animated.View key={a.id} exiting={salida} layout={reacomodo}>
                <FilaLista
                  primero={i === 0}
                  atenuada={borrando || apagadas}
                  inicio={<Miniatura a={a} />}
                  titulo={a.titulo}
                  detalle={horario(a)}
                  pie={
                    <>
                      <EtiquetaMinisterio ministerio={a.ministerio} audiencia={a.audiencia} className="mt-1" />
                      {errorDe === a.id ? (
                        <Muted className="mt-1 text-danger" accessibilityLiveRegion="polite">
                          No se pudo eliminar. Probá de nuevo.
                        </Muted>
                      ) : null}
                    </>
                  }
                  onPress={() => router.push({ pathname: "/actividad-semanal/editar", params: { id: a.id } })}
                  accessibilityLabel={`${a.titulo}. ${horario(a)}${apagadas ? ". Inactiva" : ""}`}
                  accessibilityHint="Abre el formulario para editarla"
                  fin={
                    <AccionFila
                      icono="trash-outline"
                      etiqueta={`Eliminar ${a.titulo}`}
                      peligro
                      disabled={del.isPending}
                      onPress={() => eliminar(a)}
                    />
                  }
                />
              </Animated.View>
            );
          })}
        </BloqueLista>
      </Animated.View>
    );

  let contenido;
  if (consulta.isPending) {
    contenido = <FilasCargando />;
  } else if (consulta.isError && !consulta.data) {
    contenido = <ErrorCarga reintentar={() => void consulta.refetch()} />;
  } else if (activas.length + inactivas.length === 0) {
    contenido = (
      <EstadoVacio
        icono="repeat-outline"
        titulo="Todavía no hay actividades"
        detalle="Creá una con el botón +. Se repite cada semana en el día y horario que elijas."
      />
    );
  } else {
    contenido = (
      <>
        {grupo("Activas", activas)}
        {grupo("Inactivas", inactivas, true)}
      </>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={consulta.isRefetching} onRefresh={() => void consulta.refetch()} />
        }
      >
        {contenido}
      </ScrollView>
      <BotonFlotante etiqueta="Nueva actividad" onPress={() => router.push("/actividad-semanal/editar")} />
    </Screen>
  );
}
