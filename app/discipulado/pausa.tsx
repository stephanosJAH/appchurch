import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, View } from "react-native";
import { Body, Button, Card, Field, KeyboardScrollView, Label, Muted, Title } from "../../components/ui";
import { dateToFecha, fechaLabel, fechaToDate, todayISO } from "../../lib/date";
import { enPausaHoy, pausaProgramada, rangoPausa } from "../../lib/pausa";
import {
  useDiscipulado,
  usePausarDiscipulado,
  useReanudarDiscipulado,
} from "../../lib/queries/discipulados";
import { colors } from "../../lib/theme";

// Pausar un discipulado: un rango sin reuniones esperadas (vacaciones, receso).
// No es una baja — el grupo conserva líder, discípulos e historial, y con
// fecha de regreso vuelve solo. La pueden cargar el admin y el discipulador a
// cargo (la RLS de 0008 decide; acá no se re-chequea). Ver 0048.
export default function PausaDiscipulado() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const discipuladoId = String(id);
  const { data: discipulado, isPending } = useDiscipulado(discipuladoId);
  const pausar = usePausarDiscipulado();
  const reanudar = useReanudarDiscipulado();

  const [desde, setDesde] = useState(todayISO());
  const [conRegreso, setConRegreso] = useState(true);
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pickerDesde, setPickerDesde] = useState(false);
  const [pickerHasta, setPickerHasta] = useState(false);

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
      <View className="flex-1 items-center justify-center bg-surface-low p-6">
        <Stack.Screen options={{ title: "Pausar discipulado" }} />
        {isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Muted>No se pudo cargar este discipulado.</Muted>
        )}
      </View>
    );
  }

  const pausaActual = enPausaHoy(discipulado) || pausaProgramada(discipulado);

  const guardar = async () => {
    if (conRegreso && !hasta) {
      Alert.alert("Falta la fecha de regreso", "Elegí hasta cuándo dura la pausa, o marcá que no tiene fecha.");
      return;
    }
    if (conRegreso && hasta < desde) {
      Alert.alert("Fechas inválidas", "La pausa no puede terminar antes de empezar.");
      return;
    }
    try {
      await pausar.mutateAsync({
        id: discipuladoId,
        desde,
        hasta: conRegreso ? hasta : null,
        motivo: motivo.trim() || null,
      });
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "No se pudo pausar el discipulado.");
    }
  };

  const levantar = async () => {
    try {
      await reanudar.mutateAsync(discipuladoId);
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "No se pudo reanudar el discipulado.");
    }
  };

  return (
    <KeyboardScrollView>
      <Stack.Screen options={{ title: pausaActual ? "Pausa del discipulado" : "Pausar discipulado" }} />

      {pausaActual ? (
        <Card className="mb-5">
          <View className="flex-row items-center gap-2">
            <Ionicons name="pause-circle-outline" size={20} color={colors.tertiary} />
            <Title className="text-base">
              {enPausaHoy(discipulado) ? "En pausa" : "Pausa programada"}
            </Title>
          </View>
          <Body className="mt-1">{rangoPausa(discipulado)}</Body>
          {discipulado.pausa_motivo ? <Muted className="mt-0.5">{discipulado.pausa_motivo}</Muted> : null}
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
        <Muted className="mb-5">
          Para vacaciones o recesos: mientras dure, el grupo no espera reuniones ni aparece en el
          calendario. Los discípulos ven que está en pausa. El grupo, sus discípulos y su historial
          quedan como están.
        </Muted>
      )}

      <Label className="mb-1.5">Desde</Label>
      <Pressable
        onPress={() => setPickerDesde(true)}
        className="mb-3 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5 active:opacity-70"
      >
        <Body className="capitalize text-ink">{fechaLabel(desde)}</Body>
        <Ionicons name="calendar-outline" size={18} color={colors.outline} />
      </Pressable>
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

      <Pressable
        onPress={() => setConRegreso(!conRegreso)}
        className="mb-3 flex-row items-center gap-2 active:opacity-70"
      >
        <Ionicons
          name={conRegreso ? "checkbox" : "square-outline"}
          size={20}
          color={conRegreso ? colors.primary : colors.outline}
        />
        <Body className="text-ink">Tiene fecha de regreso</Body>
      </Pressable>

      {conRegreso && (
        <>
          <Label className="mb-1.5">Hasta (último día de la pausa)</Label>
          <Pressable
            onPress={() => setPickerHasta(true)}
            className="mb-4 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5 active:opacity-70"
          >
            <Body className={hasta ? "capitalize text-ink" : "text-outline"}>{fechaLabel(hasta)}</Body>
            <Ionicons name="calendar-outline" size={18} color={colors.outline} />
          </Pressable>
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
        </>
      )}
      {!conRegreso && (
        <Muted className="mb-4">
          Queda en pausa hasta que alguien la levante desde esta pantalla.
        </Muted>
      )}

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
    </KeyboardScrollView>
  );
}
