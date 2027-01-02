import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Muted, Screen } from "../../components/ui";
import { useGuardarGustos, useGustosAlumno } from "../../lib/queries/fichaAlumno";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { usePermisoZonas } from "../../lib/queries/zonas";

// Hobbies y actividades que le gustan a un alumno (0065). Vacío = sin cargar.

export default function GustosAlumno() {
  const { ministerioId: mid, zonaId: zid, miembroId: aid } = useLocalSearchParams<{
    ministerioId: string;
    zonaId: string;
    miembroId: string;
  }>();
  const ministerioId = String(mid);
  const miembroId = String(aid);
  const router = useRouter();
  const { soyLider, isLoading: cargandoLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);
  const gestiona = permiso.gestiona(String(zid));

  const consulta = useGustosAlumno(ministerioId, miembroId, gestiona);
  const guardar = useGuardarGustos(ministerioId, miembroId);
  const [gustos, setGustos] = useState("");
  const [cargado, setCargado] = useState(false);

  // Espera la respuesta fresca: precargar desde la caché podría pisar lo que
  // otra persona acaba de cambiar.
  useEffect(() => {
    if (cargado || !consulta.isSuccess || consulta.isFetching) return;
    setGustos(consulta.data ?? "");
    setCargado(true);
  }, [cargado, consulta.isSuccess, consulta.isFetching, consulta.data]);

  const onGuardar = async () => {
    try {
      await guardar.mutateAsync(gustos.trim() || null);
      confirmarGuardado("Gustos guardados");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudieron guardar los gustos.");
    }
  };

  if (!gestiona || !cargado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Hobbies y gustos" }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || cargandoLider || (gestiona && (consulta.isPending || consulta.isFetching)) ? (
            <FilasCargando filas={3} avatar={false} />
          ) : gestiona && consulta.isError ? (
            <ErrorCarga reintentar={() => void consulta.refetch()} />
          ) : (
            <EstadoVacio
              icono={gestiona ? "help-circle-outline" : "lock-closed-outline"}
              titulo={gestiona ? "No encontramos estos datos" : "Solo para el maestro titular"}
              detalle={
                gestiona
                  ? "Puede que otra persona los haya eliminado."
                  : "Estos datos los ven el maestro titular de su zona y los líderes."
              }
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Hobbies y gustos" }} />
      <Field
        label="Hobbies y actividades que le gustan"
        value={gustos}
        onChangeText={setGustos}
        placeholder="Ej.: Fútbol, dibujar, tocar la guitarra"
        multiline
        maxLength={500}
      />
      <Muted className="px-1">
        Sirve para conocerlo y preparar la clase. Lo ven el maestro titular de su zona y los líderes del ministerio.
      </Muted>
      <View className="mt-6">
        <Button title="Guardar" onPress={onGuardar} loading={guardar.isPending} />
      </View>
    </KeyboardScrollView>
  );
}
