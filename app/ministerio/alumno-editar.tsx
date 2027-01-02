import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FilasCargando } from "../../components/FilaLista";
import { NacimientoYSexoAlumno, QUIEN_VE_ALUMNO } from "../../components/NacimientoYSexoAlumno";
import { Button, Card, Field, KeyboardScrollView, Muted, Screen } from "../../components/ui";
import { calcularEdad } from "../../lib/date";
import { DatosAlumno, InscripcionAlumno, useEdicionAlumno } from "../../lib/queries/fichaAlumno";
import { useMisMinisterios } from "../../lib/queries/ministerios";
import { hoyJunior } from "../../lib/queries/zonas";

export default function EditarAlumno() {
  const params = useLocalSearchParams<InscripcionAlumno>();
  const router = useRouter();
  const mios = useMisMinisterios();
  const lider = mios.data?.some((m) => m.id === params.ministerioId && m.soy_lider) === true;
  const { datos, guardar } = useEdicionAlumno(params, lider);
  const [borrador, setBorrador] = useState<DatosAlumno | null>(null);
  const [validar, setValidar] = useState(false);
  const enviando = useRef(false);

  if (mios.isError || (lider && datos.isError)) {
    return (
      <Screen className="p-4">
        <ErrorCarga reintentar={() => { void (mios.isError ? mios.refetch() : datos.refetch()); }} />
      </Screen>
    );
  }
  if (mios.isPending || (lider && datos.isPending)) {
    return <Screen className="p-4"><FilasCargando filas={4} avatar={false} /></Screen>;
  }
  if (!lider || !datos.data) {
    return (
      <Screen className="p-4">
        <EstadoVacio icono="lock-closed-outline" titulo="No podés editar esta ficha"
          detalle={lider
            ? "Revisá que el alumno siga en esta zona. Si tiene cuenta propia o ya es mayor de edad, consultá con un líder de Junior que también sea administrador."
            : "Solo los líderes de Junior pueden editar estos datos."}
          accion={{ texto: "Volver", ejecutar: () => router.back() }} />
      </Screen>
    );
  }

  const alumno = borrador ?? datos.data;
  const cambiar = (campos: Partial<DatosAlumno>) => setBorrador({ ...alumno, ...campos });
  const fecha = alumno.fecha_nacimiento;
  const fechaInvalida = fecha && (fecha > hoyJunior() || (calcularEdad(fecha) ?? 0) >= 18);
  const onGuardar = async () => {
    setValidar(true);
    if (enviando.current || !alumno.nombre.trim() || fechaInvalida) return;
    enviando.current = true;
    try {
      await guardar.mutateAsync(alumno);
      confirmarGuardado("Datos del alumno guardados");
      router.back();
    } catch (error: any) {
      Alert.alert("No se pudo guardar", error.message ?? "Revisá la conexión y volvé a intentar.");
    } finally {
      enviando.current = false;
    }
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: 40 }}>
      <Muted className="mb-3 px-1">Los cambios se guardan en la ficha del alumno sin cambiarlo de zona.</Muted>
      <Muted className="mb-3 px-1">{QUIEN_VE_ALUMNO}</Muted>
      <Card>
        <Field label="Nombre" value={alumno.nombre} autoCapitalize="words"
          onChangeText={(nombre) => cambiar({ nombre })}
          error={validar && !alumno.nombre.trim() ? "Ingresá el nombre." : undefined} />
        <Field label="Apellido" value={alumno.apellido ?? ""} placeholder="Opcional" autoCapitalize="words"
          onChangeText={(apellido) => cambiar({ apellido })} />
        <NacimientoYSexoAlumno nacimiento={fecha} sexo={alumno.sexo}
          setNacimiento={(fecha_nacimiento) => cambiar({ fecha_nacimiento })}
          setSexo={(sexo) => cambiar({ sexo })}
          errorFecha={fechaInvalida ? "Elegí una fecha de nacimiento que corresponda a un menor." : undefined} />
        <View className="mt-5 gap-2">
          <Button title="Guardar cambios" onPress={onGuardar} loading={guardar.isPending} />
          <Button title="Cancelar" variant="ghost" onPress={() => router.back()} disabled={guardar.isPending} />
        </View>
      </Card>
    </KeyboardScrollView>
  );
}
