import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Platform, View } from "react-native";
import { dateToFecha, fechaLabel, fechaToDate, todayISO } from "../lib/date";
import { colors } from "../lib/theme";
import { Sexo } from "../lib/types";
import { Pulsable } from "./Movimiento";
import { Body, Button, Label, LinkAction, Muted } from "./ui";

// Se muestra al cargar o editar al alumno. Refleja `personas_de_zonas` y la
// privacidad por edad de 0059: si cambian esos cortes, cambia este texto.
export const QUIEN_VE_ALUMNO =
  "El nombre lo ven los líderes, el maestro titular de su zona y quien la cubra ese día. La fecha de nacimiento, solo los líderes y el titular. Desde los 13 años la ficha también aparece en Miembros.";

export function NacimientoYSexoAlumno({ nacimiento, setNacimiento, sexo, setSexo, errorSexo, errorFecha }: {
  nacimiento: string | null;
  setNacimiento: (fecha: string | null) => void;
  sexo: Sexo | null;
  setSexo: (valor: Sexo) => void;
  errorSexo?: string;
  errorFecha?: string;
}) {
  const [showPicker, setShowPicker] = useState(false);
  return (
    <>
      <Label className="mb-1.5">Fecha de nacimiento</Label>
      <View className="mb-4 flex-row items-center gap-2">
        <Pulsable
          tipo="boton"
          onPress={() => setShowPicker((visible) => !visible)}
          accessibilityRole="button"
          accessibilityLabel={`Fecha de nacimiento: ${nacimiento ? fechaLabel(nacimiento) : "sin cargar"}. Tocá para elegirla.`}
          className="flex-1 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5"
        >
          <Body className={nacimiento ? "text-ink" : "text-ink-muted"}>
            {nacimiento ? fechaLabel(nacimiento) : "Elegir fecha (opcional)"}
          </Body>
          <Ionicons name="calendar-outline" size={18} color={colors.outline} />
        </Pulsable>
        {nacimiento ? <LinkAction title="Quitar" onPress={() => { setShowPicker(false); setNacimiento(null); }} /> : null}
      </View>
      {showPicker && (
        <DateTimePicker
          value={fechaToDate(nacimiento ?? todayISO())}
          maximumDate={fechaToDate(todayISO())}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={(event, selected) => {
            if (Platform.OS !== "ios") setShowPicker(false);
            if (event.type === "set" && selected) setNacimiento(dateToFecha(selected));
          }}
        />
      )}

      {errorFecha ? (
        <Muted className="mb-3" style={{ color: colors.error }} accessibilityLiveRegion="polite">
          {errorFecha}
        </Muted>
      ) : null}
      <Label className="mb-1.5">Sexo</Label>
      <View className="flex-row gap-2" accessibilityRole="radiogroup">
        {(["M", "F"] as Sexo[]).map((s) => (
          <View key={s} className="flex-1">
            <Button
              title={s === "M" ? "Masculino" : "Femenino"}
              variant={sexo === s ? "primary" : "outline"}
              size="sm"
              onPress={() => setSexo(s)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sexo === s }}
            />
          </View>
        ))}
      </View>
      {errorSexo ? (
        <Muted className="mt-1.5" style={{ color: colors.error }} accessibilityLiveRegion="polite">
          {errorSexo}
        </Muted>
      ) : null}
    </>
  );
}
