import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Platform, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga } from "../../components/EstadoVacio";
import { Pulsable } from "../../components/Movimiento";
import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import {
  Body,
  Button,
  Card,
  Chip,
  Field,
  KeyboardScrollView,
  Label,
  Muted,
  Screen,
  Skeleton,
  SwitchField,
} from "../../components/ui";
import { dateToFecha, fechaLabel, fechaToDate, todayISO } from "../../lib/date";
import { enPausaHoy, pausaProgramada, rangoPausa } from "../../lib/pausa";
import {
  useDiscipulado,
  usePausarDiscipulado,
  useReanudarDiscipulado,
} from "../../lib/queries/discipulados";
import { cardShadow, colors, fonts } from "../../lib/theme";

// Campo de fecha con el mismo aspecto que `Field`: etiqueta arriba, caja
// redondeada y el error debajo (entra en 160 ms, sale en 100 ms).
function CampoFecha({
  label,
  valor,
  vacio,
  error,
  onPress,
}: {
  label: string;
  valor: string;
  vacio?: string;
  error?: string;
  onPress: () => void;
}) {
  const texto = valor ? fechaLabel(valor) : vacio ?? "Elegir fecha";
  return (
    <View className="mb-4">
      <Label className="mb-1.5">{label}</Label>
      <Pulsable
        tipo="boton"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${texto}. Tocá para cambiarla.`}
        className="flex-row items-center justify-between rounded-lg bg-surface px-4 py-3.5"
        style={{ borderWidth: 1, borderColor: error ? colors.error : "rgba(0,0,0,0.1)" }}
      >
        <Body className={valor ? "capitalize text-ink" : "text-outline"}>{texto}</Body>
        <Ionicons name="calendar-outline" size={18} color={colors.outline} />
      </Pulsable>
      {error ? (
        <Animated.View
          entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(100).reduceMotion(ReduceMotion.System)}
          accessibilityLiveRegion="polite"
        >
          <Muted className="mt-1 text-danger">{error}</Muted>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Cargando() {
  return (
    <View className="p-4 pt-6">
      <Skeleton height={110} radius={16} />
      <Skeleton width={60} height={11} style={{ marginTop: 24 }} />
      <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
      <Skeleton height={40} radius={12} style={{ marginTop: 16 }} />
      <Skeleton width={100} height={11} style={{ marginTop: 16 }} />
      <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
    </View>
  );
}

// Pausar un discipulado: un rango sin reuniones esperadas (vacaciones, receso).
// No es una baja — el grupo conserva líder, discípulos e historial, y con
// fecha de regreso vuelve solo. La pueden cargar el admin y el discipulador a
// cargo (la RLS de 0008 decide; acá no se re-chequea). Ver 0048.
export default function PausaDiscipulado() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const discipuladoId = String(id);
  const { data: discipulado, isPending, refetch } = useDiscipulado(discipuladoId);
  const pausar = usePausarDiscipulado();
  const reanudar = useReanudarDiscipulado();

  const [desde, setDesde] = useState(todayISO());
  const [conRegreso, setConRegreso] = useState(true);
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pickerDesde, setPickerDesde] = useState(false);
  const [pickerHasta, setPickerHasta] = useState(false);
  // Los errores aparecen recién al intentar guardar, junto a la fecha.
  const [validar, setValidar] = useState(false);

  // Si ya hay una pausa vigente o programada, el formulario arranca con ella
  // para poder correr la fecha de regreso.
  const cargado = useRef(false);
  useEffect(() => {
    if (cargado.current || !discipulado) return;
    cargado.current = true;
    if (discipulado.pausa_desde && (enPausaHoy(discipulado) || pausaProgramada(discipulado))) {
      setDesde(discipulado.pausa_desde);
      setConRegreso(!!discipulado.pausa_hasta);
      setHasta(discipulado.pausa_hasta ?? "");
      setMotivo(discipulado.pausa_motivo ?? "");
    }
  }, [discipulado]);

  if (!discipulado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Pausar discipulado" }} />
        {isPending ? (
          <Cargando />
        ) : (
          <View className="p-4 pt-6">
            <ErrorCarga reintentar={() => void refetch()} />
          </View>
        )}
      </Screen>
    );
  }

  const pausaActual = enPausaHoy(discipulado) || pausaProgramada(discipulado);
  const errorHasta = !validar || !conRegreso
    ? undefined
    : !hasta
      ? "Elegí hasta cuándo dura la pausa, o apagá «Tiene fecha de regreso»."
      : hasta < desde
        ? "La pausa no puede terminar antes de empezar."
        : undefined;

  const guardar = async () => {
    setValidar(true);
    if (conRegreso && (!hasta || hasta < desde)) return;
    try {
      await pausar.mutateAsync({
        id: discipuladoId,
        desde,
        hasta: conRegreso ? hasta : null,
        motivo: motivo.trim() || null,
      });
      confirmarGuardado(pausaActual ? "Pausa actualizada" : "Discipulado en pausa");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "No se pudo pausar el discipulado.");
    }
  };

  const levantar = async () => {
    try {
      await reanudar.mutateAsync(discipuladoId);
      confirmarGuardado(enPausaHoy(discipulado) ? "Discipulado reanudado" : "Pausa cancelada");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "No se pudo reanudar el discipulado.");
    }
  };

  const nombre = discipulado.nombre ?? discipulado.descripcion_etaria ?? "Discipulado";

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: insets.bottom + 32 }}>
      <Stack.Screen options={{ title: pausaActual ? "Pausa del discipulado" : "Pausar discipulado" }} />

      {/* Estado: la pausa que ya hay, o qué significa pausar */}
      {pausaActual ? (
        <Card className="mb-6" style={cardShadow}>
          <View className="flex-row items-center gap-2">
            <Ionicons name="pause-circle-outline" size={22} color={colors.tertiary} />
            <Muted numberOfLines={1} className="flex-1" style={{ color: colors.onSurfaceVariant }}>
              {nombre}
            </Muted>
            <Chip tone="gold">{enPausaHoy(discipulado) ? "En pausa" : "Programada"}</Chip>
          </View>
          <Text
            className="mt-3"
            style={{ fontFamily: fonts.serifBold, fontSize: 20, lineHeight: 26, color: colors.primary }}
          >
            {rangoPausa(discipulado)}
          </Text>
          {discipulado.pausa_motivo ? <Body className="mt-1">{discipulado.pausa_motivo}</Body> : null}
          <View className="mt-4">
            <Button
              title={enPausaHoy(discipulado) ? "Reanudar ahora" : "Cancelar la pausa"}
              variant="outline"
              size="sm"
              onPress={levantar}
              loading={reanudar.isPending}
            />
          </View>
        </Card>
      ) : (
        <View className="mb-6 flex-row items-start gap-3 rounded-lg bg-surface-low p-4">
          <Ionicons name="pause-circle-outline" size={22} color={colors.primary} />
          <Muted className="flex-1" style={{ color: colors.onSurfaceVariant }}>
            Para vacaciones o recesos: mientras dure, el grupo no espera reuniones ni aparece en el
            calendario, y sus discípulos ven que está en pausa. El grupo, sus discípulos y su
            historial quedan como están.
          </Muted>
        </View>
      )}

      <View className="mb-2 px-1">
        <Label>{pausaActual ? "Cambiar la pausa" : "Cuándo"}</Label>
      </View>
      <Card>
        <CampoFecha label="Desde" valor={desde} onPress={() => setPickerDesde(true)} />
        {pickerDesde && (
          <DateTimePicker
            value={fechaToDate(desde)}
            mode="date"
            display={Platform.OS === "ios" ? "inline" : "default"}
            onChange={(event, selected) => {
              // Android cierra el diálogo con cada acción; iOS queda inline.
              if (Platform.OS !== "ios") setPickerDesde(false);
              if (event.type === "set" && selected) {
                const nueva = dateToFecha(selected);
                setDesde(nueva);
                if (hasta && hasta < nueva) setHasta(nueva);
              }
            }}
          />
        )}

        <SwitchField
          label="Tiene fecha de regreso"
          description={
            conRegreso
              ? "Vuelve solo el día después de la fecha que elijas."
              : "Queda en pausa hasta que alguien la levante desde esta pantalla."
          }
          value={conRegreso}
          onValueChange={setConRegreso}
        />

        <SeccionDesplegable abierta={conRegreso}>
          <CampoFecha
            label="Hasta (último día de la pausa)"
            valor={hasta}
            vacio="Elegir el último día"
            error={errorHasta}
            onPress={() => setPickerHasta(true)}
          />
          {pickerHasta && (
            <DateTimePicker
              value={fechaToDate(hasta || desde)}
              mode="date"
              minimumDate={fechaToDate(desde)}
              display={Platform.OS === "ios" ? "inline" : "default"}
              onChange={(event, selected) => {
                if (Platform.OS !== "ios") setPickerHasta(false);
                if (event.type === "set" && selected) setHasta(dateToFecha(selected));
              }}
            />
          )}
        </SeccionDesplegable>

        <Field
          label="Motivo (opcional)"
          value={motivo}
          onChangeText={setMotivo}
          placeholder="Ej. Vacaciones de verano"
        />

        <Button
          title={pausaActual ? "Guardar cambios" : "Pausar discipulado"}
          onPress={guardar}
          loading={pausar.isPending}
        />
      </Card>
    </KeyboardScrollView>
  );
}
