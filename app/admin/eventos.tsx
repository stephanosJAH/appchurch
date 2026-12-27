import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Image, RefreshControl, ScrollView, Text, View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { BotonFlotante } from "../../components/BotonFlotante";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { Chip, Label, Muted, Screen } from "../../components/ui";
import { formatRangoFechas, mismoDia } from "../../lib/date";
import { useDeleteEvento, useEventosAdmin } from "../../lib/queries/eventos";
import { colors, fonts } from "../../lib/theme";
import { Evento } from "../../lib/types";

// Listado de gestión de todos los eventos (de la iglesia y de cada
// ministerio). El formulario vive en app/actividad/editar.tsx, fuera de
// `admin/`, porque también lo usan los líderes de ministerio (0044).

const salida = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const reacomodo = LinearTransition.duration(190).reduceMotion(ReduceMotion.System);

function capitalizar(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function fechaEvento(e: Evento) {
  if (!mismoDia(e.fecha_inicio, e.fecha_fin)) return capitalizar(formatRangoFechas(e.fecha_inicio, e.fecha_fin));
  const d = new Date(e.fecha_inicio);
  const dia = d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
  const hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${capitalizar(dia)} · ${hora}`;
}

// Flyer si hay; si no, el día en bloque, igual que la tarjeta de la pestaña Eventos.
function Miniatura({ e }: { e: Evento }) {
  if (e.adjunto_url && e.adjunto_tipo === "imagen") {
    return (
      <Image
        source={{ uri: e.adjunto_url }}
        style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surfaceContainerHigh }}
      />
    );
  }
  const d = new Date(e.fecha_inicio);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-12 w-12 items-center justify-center rounded-xl bg-gold-container"
    >
      <Text style={{ fontFamily: fonts.serifBold, fontSize: 18, lineHeight: 21, color: colors.primary }}>
        {d.getDate()}
      </Text>
      <Text
        className="uppercase"
        style={{ fontFamily: fonts.sansBold, fontSize: 9, letterSpacing: 0.6, color: colors.onTertiaryContainer }}
      >
        {d.toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}
      </Text>
    </View>
  );
}

export default function AdminEventos() {
  const router = useRouter();
  const consulta = useEventosAdmin();
  const del = useDeleteEvento();
  const [errorDe, setErrorDe] = useState<string | null>(null);

  const { proximos, pasados } = useMemo(() => {
    const ahora = Date.now();
    const lista = consulta.data ?? [];
    return {
      proximos: lista
        .filter((e) => new Date(e.fecha_fin).getTime() >= ahora)
        .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio)),
      pasados: lista
        .filter((e) => new Date(e.fecha_fin).getTime() < ahora)
        .sort((a, b) => b.fecha_inicio.localeCompare(a.fecha_inicio)),
    };
  }, [consulta.data]);

  const eliminar = (e: Evento) => {
    Alert.alert("Eliminar evento", `¿Eliminar «${e.titulo}»? Esta acción no se puede deshacer.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () => {
          setErrorDe(null);
          del.mutate(e.id, {
            onSuccess: () => confirmarGuardado("Evento eliminado"),
            onError: () => setErrorDe(e.id),
          });
        },
      },
    ]);
  };

  const editar = (id: string) => router.push({ pathname: "/actividad/editar", params: { id } });

  const grupo = (titulo: string, eventos: Evento[], finalizados?: boolean) =>
    eventos.length === 0 ? null : (
      <Animated.View layout={reacomodo} className="mb-6">
        <Label className="mb-2 px-1">{titulo} · {eventos.length}</Label>
        <BloqueLista>
          {eventos.map((e, i) => {
            const borrando = del.isPending && del.variables === e.id;
            return (
              <Animated.View key={e.id} exiting={salida} layout={reacomodo}>
                <FilaLista
                  primero={i === 0}
                  atenuada={borrando}
                  inicio={<Miniatura e={e} />}
                  titulo={e.titulo}
                  detalle={fechaEvento(e)}
                  pie={
                    <>
                      <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                        <EtiquetaMinisterio ministerio={e.ministerio} audiencia={e.audiencia} />
                        {!e.ministerio && e.tipo !== "general" ? <Chip tone="navy">{capitalizar(e.tipo)}</Chip> : null}
                        {finalizados ? <Chip tone="neutral">Finalizado</Chip> : null}
                      </View>
                      {errorDe === e.id ? (
                        <Muted className="mt-1 text-danger" accessibilityLiveRegion="polite">
                          No se pudo eliminar. Probá de nuevo.
                        </Muted>
                      ) : null}
                    </>
                  }
                  onPress={() => editar(e.id)}
                  accessibilityLabel={`${e.titulo}. ${fechaEvento(e)}`}
                  accessibilityHint="Abre el formulario para editarlo"
                  fin={
                    <AccionFila
                      icono="trash-outline"
                      etiqueta={`Eliminar ${e.titulo}`}
                      peligro
                      disabled={del.isPending}
                      onPress={() => eliminar(e)}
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
  } else if (proximos.length + pasados.length === 0) {
    contenido = (
      <EstadoVacio
        icono="calendar-outline"
        titulo="Todavía no hay eventos"
        detalle="Creá uno con el botón +. Va a aparecer en el calendario y en la pestaña Eventos."
      />
    );
  } else {
    contenido = (
      <>
        {grupo("Próximos", proximos)}
        {grupo("Finalizados", pasados, true)}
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
      <BotonFlotante etiqueta="Nuevo evento" onPress={() => router.push("/actividad/editar")} />
    </Screen>
  );
}
