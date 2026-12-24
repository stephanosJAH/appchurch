import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  ReduceMotion,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ContactoCumple } from "../components/ContactoCumple";
import { PersonaCumple, cumplesDelMes } from "../components/Cumples";
import { ErrorCarga, EstadoVacio } from "../components/EstadoVacio";
import { Pulsable } from "../components/Movimiento";
import { Avatar, Body, Card, Chip, Label, Screen, Skeleton } from "../components/ui";
import { addMonths, diasHastaCumple, etiquetaCumple, fechaToDate, formatMesAnio } from "../lib/date";
import { useDirectorio } from "../lib/queries/directorio";
import { urlFotoPerfil } from "../lib/storage";
import { colors, fonts } from "../lib/theme";

// Cumpleaños de todo un mes: a esto lleva el "Ver todos" del feed, que solo
// muestra los tres más próximos.
//
// El feed lista una ventana de días (30) que puede cruzar de mes, así que la
// pantalla trae flechas para cambiar de mes: sin ellas, un cumpleaños de los
// primeros días del mes que viene aparecía en el feed y no se podía encontrar
// acá. El mes entra desde el costado hacia el que se avanzó, como en el
// Calendario. Tocar a una persona abre su contacto (ContactoCumple).
//
// Fuente: la vista `directorio` (subset seguro, filtrado por RLS), la misma que
// usa el feed. Acá no se expone nada nuevo: nombre, día de cumpleaños, foto y
// —si la persona lo permitió— teléfono.

const avanzar = FadeInRight.duration(220).reduceMotion(ReduceMotion.System);
const retroceder = FadeInLeft.duration(220).reduceMotion(ReduceMotion.System);
const aparecer = FadeIn.duration(160).reduceMotion(ReduceMotion.System);

// "septiembre de 2026" -> "Septiembre de 2026" (la clase `capitalize` de RN
// pondría "De" también).
function tituloMes(d: Date): string {
  const t = formatMesAnio(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function Flecha({ paso, onPress }: { paso: -1 | 1; onPress: () => void }) {
  return (
    <Pulsable
      tipo="boton"
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={paso < 0 ? "Mes anterior" : "Mes siguiente"}
      className="h-10 w-10 items-center justify-center rounded-full bg-white"
      style={{ borderWidth: 1, borderColor: colors.hairline }}
    >
      <Ionicons name={paso < 0 ? "chevron-back" : "chevron-forward"} size={19} color={colors.primary} />
    </Pulsable>
  );
}

function Cargando() {
  return (
    <Card className="px-4 py-1">
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          className="flex-row items-center gap-3 py-3"
          style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
        >
          <Skeleton width={34} height={30} radius={6} />
          <Skeleton width={40} height={40} radius={20} />
          <Skeleton width="45%" height={13} />
        </View>
      ))}
    </Card>
  );
}

export default function Cumpleanos() {
  const insets = useSafeAreaInsets();
  const reducido = useReducedMotion();
  const { data: directorio = [], isPending, isError, refetch } = useDirectorio();
  const [refMes, setRefMes] = useState(() => new Date());
  // Hacia dónde se movió el último cambio de mes: decide de qué lado entra.
  const [direccion, setDireccion] = useState(0);
  const [elegida, setElegida] = useState<PersonaCumple | null>(null);

  const items = useMemo(() => cumplesDelMes(directorio, refMes), [directorio, refMes]);

  const hoy = new Date();
  // Meses entre el que se mira y el actual (negativo = uno que ya pasó).
  const mesRelativo =
    (refMes.getFullYear() - hoy.getFullYear()) * 12 + refMes.getMonth() - hoy.getMonth();
  const esEsteMes = mesRelativo === 0;

  const moverMes = (paso: -1 | 1) => {
    setDireccion(paso);
    setRefMes((m) => addMonths(m, paso));
  };
  const volverAEsteMes = () => {
    setDireccion(mesRelativo < 0 ? 1 : -1);
    setRefMes(new Date());
  };

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Navegación de mes, con el mismo gesto que la del calendario */}
        <View className="flex-row items-center gap-3">
          <Flecha paso={-1} onPress={() => moverMes(-1)} />
          <View className="flex-1 items-center">
            <Text
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
              style={{ fontFamily: fonts.serifBold, fontSize: 21, lineHeight: 26, color: colors.primary }}
            >
              {tituloMes(refMes)}
            </Text>
          </View>
          <Flecha paso={1} onPress={() => moverMes(1)} />
        </View>
        <View className="mb-5 mt-1 h-7 items-center justify-center">
          {!esEsteMes && (
            <Pulsable
              tipo="boton"
              onPress={volverAEsteMes}
              hitSlop={6}
              accessibilityRole="button"
              className="flex-row items-center gap-1 px-2 py-1"
            >
              <Ionicons name="return-up-back" size={14} color={colors.primary} />
              <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 13, color: colors.primary }}>
                Volver a este mes
              </Text>
            </Pulsable>
          )}
        </View>

        {isPending ? (
          <Cargando />
        ) : isError && directorio.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : (
          <Animated.View
            key={`${refMes.getFullYear()}-${refMes.getMonth()}`}
            entering={reducido ? undefined : direccion > 0 ? avanzar : direccion < 0 ? retroceder : aparecer}
          >
            {items.length === 0 ? (
              <EstadoVacio
                icono="gift-outline"
                titulo="Nadie cumple años este mes"
                detalle="Solo aparecen quienes cargaron su fecha de nacimiento en el directorio."
                accion={{ texto: "Ver el mes siguiente", ejecutar: () => moverMes(1) }}
              />
            ) : (
              <>
                <View className="mb-2 px-1">
                  <Label>{items.length === 1 ? "1 cumpleaños" : `${items.length} cumpleaños`}</Label>
                </View>
                <Card className="px-4 py-0">
                  {items.map((m, i) => {
                    const dias = diasHastaCumple(m.fecha_nacimiento) ?? 0;
                    const fecha = fechaToDate(m.fecha_nacimiento!);
                    const esHoy = esEsteMes && fecha.getDate() === hoy.getDate();
                    // Ya pasó este año: un mes anterior, o un día anterior de este mes.
                    const yaPaso =
                      mesRelativo < 0 || (mesRelativo === 0 && fecha.getDate() < hoy.getDate());
                    // El chip es una cuenta regresiva: sirve para lo que viene, no
                    // para lo que ya pasó. En un cumpleaños que ya fue,
                    // `diasHastaCumple` cuenta hasta el del año que viene y diría
                    // "En 340 días". Ahí se esconde, igual que si falta mucho:
                    // el día ya está en la fila.
                    const etiqueta = esHoy ? "Hoy" : yaPaso || dias > 60 ? null : etiquetaCumple(dias);
                    const nombre = `${m.nombre} ${m.apellido ?? ""}`.trim();
                    const diaSemana = fecha
                      .toLocaleDateString("es-AR", { weekday: "short" })
                      .replace(".", "");
                    return (
                      <Pulsable
                        key={m.id}
                        onPress={() => setElegida(m)}
                        accessibilityRole="button"
                        accessibilityLabel={[
                          nombre,
                          `${fecha.getDate()} de ${fecha.toLocaleDateString("es-AR", { month: "long" })}`,
                          etiqueta,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        accessibilityHint="Abre su contacto"
                        className="flex-row items-center gap-3 py-3"
                        style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
                      >
                        <View className="w-9 items-center" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                          <Text
                            style={{
                              fontFamily: fonts.serifSemibold,
                              fontSize: 20,
                              lineHeight: 24,
                              color: esHoy ? colors.cumple : yaPaso ? colors.outline : colors.primary,
                            }}
                          >
                            {String(fecha.getDate()).padStart(2, "0")}
                          </Text>
                          <Text
                            style={{ fontFamily: fonts.sansBold, letterSpacing: 0.8 }}
                            className="text-[10px] uppercase text-ink-muted"
                          >
                            {diaSemana}
                          </Text>
                        </View>
                        <View
                          className="rounded-full"
                          style={esHoy ? { padding: 2, borderWidth: 2, borderColor: colors.cumple } : undefined}
                        >
                          <Avatar name={m.nombre} foto={urlFotoPerfil(m.foto_path)} size={esHoy ? 36 : 40} />
                        </View>
                        <Body
                          className="flex-1"
                          numberOfLines={1}
                          style={{ color: yaPaso ? colors.onSurfaceVariant : colors.onSurface }}
                        >
                          {nombre}
                        </Body>
                        {etiqueta ? <Chip tone={esHoy ? "gold" : "neutral"}>{etiqueta}</Chip> : null}
                      </Pulsable>
                    );
                  })}
                </Card>
              </>
            )}
          </Animated.View>
        )}
      </ScrollView>
      <ContactoCumple persona={elegida} onCerrar={() => setElegida(null)} />
    </Screen>
  );
}
