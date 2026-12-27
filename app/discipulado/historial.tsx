import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Dato } from "../../components/Dato";
import { DescargarHistorial } from "../../components/DescargarHistorial";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FechaBloque } from "../../components/FechaBloque";
import { Pulsable } from "../../components/Movimiento";
import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import { Body, Card, Label, Muted, Screen, Skeleton, Title } from "../../components/ui";
import { porcentajePresentes, presentesDe } from "../../lib/asistencia";
import { formatMoneda } from "../../lib/date";
import { cardShadow, colors, fonts } from "../../lib/theme";
import { ReunionConAsistencia, useReunionesConAsistencia } from "../../lib/queries/reuniones";

// "2026-09" -> "Septiembre de 2026". Mayúscula solo en la primera letra: la
// clase `capitalize` de RN la pone en cada palabra ("Septiembre De 2026").
function labelMes(clave: string): string {
  const [y, m] = clave.split("-").map(Number);
  const texto = new Date(y, m - 1, 1).toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

type MesReuniones = {
  clave: string; // "YYYY-MM"
  total: number;
  reuniones: ReunionConAsistencia[];
};

// La flecha del mes gira en 220 ms al abrir o cerrar (mismo gesto que los
// contactos de líderes en Ministerio). Con movimiento reducido cambia directo.
function Flecha({ abierta }: { abierta: boolean }) {
  const giro = useSharedValue(abierta ? 1 : 0);
  useEffect(() => {
    giro.value = withTiming(abierta ? 1 : 0, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
  }, [abierta, giro]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ rotate: `${giro.value * 180}deg` }] }));
  return (
    <Animated.View style={estilo}>
      <Ionicons name="chevron-down" size={18} color={colors.outline} />
    </Animated.View>
  );
}

// Silueta de carga: las tres cifras y dos meses, con la misma separación que el
// contenido real para que no salte al llegar los datos.
function Cargando() {
  return (
    <View>
      <View className="flex-row gap-2.5">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="flex-1 px-3 py-3.5" style={cardShadow}>
            <Skeleton width="70%" height={22} />
            <Skeleton width="55%" height={11} style={{ marginTop: 8 }} />
          </Card>
        ))}
      </View>
      <Skeleton width={90} height={11} style={{ marginTop: 28, marginBottom: 10, marginLeft: 4 }} />
      <View className="gap-3">
        {[0, 1].map((i) => (
          <Card key={i} className="flex-row items-center gap-3 p-4">
            <View className="flex-1">
              <Skeleton width="50%" height={16} />
              <Skeleton width="35%" height={11} style={{ marginTop: 8 }} />
            </View>
            <Skeleton width={72} height={16} />
          </Card>
        ))}
      </View>
    </View>
  );
}

// Historial completo de un discipulado, agrupado por mes (más reciente primero),
// con la ofrenda y la asistencia de cada reunión. Se llega desde el resumen del
// grupo (discipulado/[id]); las cifras de arriba solo las ve quien puede leer
// las reuniones del grupo (RLS), que es quien llega hasta acá.
export default function HistorialDiscipulado() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    data: reuniones = [],
    isPending,
    isError,
    refetch,
  } = useReunionesConAsistencia(String(id));

  const meses = useMemo(() => {
    const mapa = new Map<string, MesReuniones>();
    for (const r of reuniones) {
      const clave = r.fecha.slice(0, 7); // "YYYY-MM"
      const g = mapa.get(clave) ?? { clave, total: 0, reuniones: [] };
      g.total += Number(r.ofrenda_total ?? 0);
      g.reuniones.push(r);
      mapa.set(clave, g);
    }
    return [...mapa.values()].sort((a, b) => b.clave.localeCompare(a.clave));
  }, [reuniones]);

  // Resumen del año en curso: lo que se compara mes a mes.
  const anio = String(new Date().getFullYear());
  const resumen = useMemo(() => {
    const delAnio = reuniones.filter((r) => r.fecha.startsWith(anio));
    return {
      reuniones: delAnio.length,
      asistencia: porcentajePresentes(delAnio),
      ofrenda: delAnio.reduce((t, r) => t + Number(r.ofrenda_total ?? 0), 0),
    };
  }, [reuniones, anio]);

  // Primer mes expandido por defecto.
  const [mesesAbiertos, setMesesAbiertos] = useState<Record<string, boolean>>({});
  const mesAbierto = (clave: string, idx: number) => mesesAbiertos[clave] ?? idx === 0;
  const toggleMes = (clave: string, idx: number) =>
    setMesesAbiertos((p) => ({ ...p, [clave]: !mesAbierto(clave, idx) }));

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: insets.bottom + 32 }}
      >
        {isPending ? (
          <Cargando />
        ) : isError && reuniones.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : meses.length === 0 ? (
          <EstadoVacio
            icono="calendar-clear-outline"
            titulo="Sin reuniones registradas"
            detalle="Cuando se registre la primera reunión del grupo, vas a ver acá la asistencia y la ofrenda de cada mes."
          />
        ) : (
          <View>
            <View className="flex-row gap-2.5">
              <Dato
                valor={resumen.reuniones}
                titulo={resumen.reuniones === 1 ? "Reunión" : "Reuniones"}
                detalle={`en ${anio}`}
              />
              <Dato
                valor={resumen.asistencia}
                formato="porcentaje"
                titulo="Asistencia"
                detalle={resumen.asistencia == null ? "sin datos" : "promedio"}
              />
              <Dato
                valor={resumen.reuniones > 0 ? resumen.ofrenda : null}
                formato="moneda"
                titulo="Ofrenda"
                detalle={`en ${anio}`}
              />
            </View>

            <View className="mt-4 gap-2">
              <DescargarHistorial id={String(id)} />
            </View>

            <View className="mb-2 mt-7 px-1">
              <Label>Por mes</Label>
            </View>

            <View className="gap-3">
              {meses.map((mes, idx) => {
                const abierto = mesAbierto(mes.clave, idx);
                const asistenciaMes = porcentajePresentes(mes.reuniones);
                const cantidad = `${mes.reuniones.length} ${mes.reuniones.length === 1 ? "reunión" : "reuniones"}`;
                return (
                  <Card key={mes.clave} className="overflow-hidden p-0">
                    <Pulsable
                      onPress={() => toggleMes(mes.clave, idx)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: abierto }}
                      accessibilityLabel={`${labelMes(mes.clave)}, ${cantidad}, ofrenda ${formatMoneda(mes.total)}`}
                      className="flex-row items-center gap-3 p-4"
                    >
                      <View className="flex-1">
                        <Title style={{ fontSize: 17, lineHeight: 22 }}>{labelMes(mes.clave)}</Title>
                        <Muted>
                          {cantidad}
                          {asistenciaMes != null ? ` · ${asistenciaMes}% asistencia` : ""}
                        </Muted>
                      </View>
                      <Text
                        style={{ fontFamily: fonts.serifBold, fontSize: 17, lineHeight: 22 }}
                        className="text-navy"
                      >
                        {formatMoneda(mes.total)}
                      </Text>
                      <Flecha abierta={abierto} />
                    </Pulsable>

                    <SeccionDesplegable abierta={abierto}>
                      <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
                        {mes.reuniones.map((r, i) => {
                          const { presentes, total } = presentesDe(r);
                          return (
                            <Pulsable
                              key={r.id}
                              onPress={() =>
                                router.push({ pathname: "/reunion/[id]", params: { id: r.id } })
                              }
                              accessibilityRole="button"
                              className="flex-row items-center gap-3 px-4 py-3"
                              style={
                                i > 0
                                  ? { borderTopWidth: 1, borderTopColor: colors.hairline }
                                  : undefined
                              }
                            >
                              <FechaBloque fecha={r.fecha} />
                              <View className="flex-1">
                                <Body className="text-ink" numberOfLines={1}>
                                  {r.tema || "Sin tema"}
                                </Body>
                                <Muted>
                                  {total
                                    ? `${presentes} de ${total} presentes`
                                    : "Sin asistencia cargada"}
                                </Muted>
                              </View>
                              <Text
                                style={{ fontFamily: fonts.sansSemibold }}
                                className="text-sm text-ink-variant"
                              >
                                {formatMoneda(r.ofrenda_total)}
                              </Text>
                              <Ionicons name="chevron-forward" size={16} color={colors.outline} />
                            </Pulsable>
                          );
                        })}
                      </View>
                    </SeccionDesplegable>
                  </Card>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
