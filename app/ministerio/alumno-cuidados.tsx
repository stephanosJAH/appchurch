import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Muted, Screen } from "../../components/ui";
import { useCuidadosAlumno, useGuardarCuidados } from "../../lib/queries/fichaAlumno";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { usePermisoZonas } from "../../lib/queries/zonas";

// Alergias y cuidados de un alumno (0057). Guardar vacío también dice algo: que
// se preguntó y no hay nada que tener en cuenta.

export default function CuidadosAlumno() {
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

  const consulta = useCuidadosAlumno(ministerioId, miembroId, gestiona);
  const guardar = useGuardarCuidados(ministerioId, miembroId);
  const [alergias, setAlergias] = useState("");
  const [cuidados, setCuidados] = useState("");
  const [cargado, setCargado] = useState(false);

  // Espera la respuesta fresca: precargar desde la caché podría pisar lo que
  // otra persona acaba de cambiar.
  useEffect(() => {
    if (cargado || !consulta.isSuccess || consulta.isFetching) return;
    setAlergias(consulta.data?.alergias ?? "");
    setCuidados(consulta.data?.cuidados ?? "");
    setCargado(true);
  }, [cargado, consulta.isSuccess, consulta.isFetching, consulta.data]);

  const onGuardar = async () => {
    try {
      await guardar.mutateAsync({ alergias: alergias.trim() || null, cuidados: cuidados.trim() || null });
      confirmarGuardado("Cuidados guardados");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudieron guardar los cuidados.");
    }
  };

  if (!gestiona || !cargado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Alergias y cuidados" }} />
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
      <Stack.Screen options={{ title: "Alergias y cuidados" }} />
      <Field
        label="Alergias"
        value={alergias}
        onChangeText={setAlergias}
        placeholder="Ej.: Maní, picaduras de abeja"
        multiline
        maxLength={1000}
      />
      <Field
        label="Cuidados"
        value={cuidados}
        onChangeText={setCuidados}
        placeholder="Ej.: Usa inhalador, lo trae en la mochila"
        multiline
        maxLength={1000}
      />
      <Muted className="px-1">
        Anotá solo lo necesario para cuidarlo en la clase. Lo ven el maestro titular de su zona y los líderes del ministerio. Si guardás los dos campos vacíos, queda como «Sin alergias ni cuidados informados».
      </Muted>
      <View className="mt-6">
        <Button title="Guardar" onPress={onGuardar} loading={guardar.isPending} />
      </View>
    </KeyboardScrollView>
  );
}
