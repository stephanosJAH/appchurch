import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  PREMIOS,
  cicloActual,
  cicloDe,
  nombrePersona,
  useClases,
  useGuardarPremio,
  usePermisoZonas,
  usePersonasZonas,
  usePremios,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";
import { TipoPremio } from "../../lib/types";

// Elegir el premio de fin de año de una zona (0052): mejor alumno o mejor
// compañero. Lo elige el maestro de la zona o un líder. Candidatos: los
// alumnos actuales y quienes ese año tomaron clase en la zona (la base acepta
// esos dos casos y nada más).

export default function ElegirPremio() {
  const { ministerioId: mid, zonaId: zid, tipo: t, anio: a } = useLocalSearchParams<{
    ministerioId: string;
    zonaId: string;
    tipo: TipoPremio;
    anio: string;
  }>();
  const ministerioId = String(mid);
  const zonaId = String(zid);
  const tipo = t as TipoPremio;
  const anio = Number(a);
  const router = useRouter();
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);
  const gestiona = permiso.esLider || (permiso.propias.has(zonaId) && anio === cicloActual());

  const { data: zonas = [], isPending } = useZonas(ministerioId, gestiona);
  const { data: personas = [] } = usePersonasZonas(ministerioId, gestiona);
  const { data: clases = [] } = useClases(ministerioId, gestiona);
  const { data: premios = [], isPending: cargandoPremios } = usePremios(ministerioId, anio, gestiona);
  const guardar = useGuardarPremio(ministerioId);

  const zona = zonas.find((z) => z.id === zonaId);
  const titulo = PREMIOS.find((p) => p.tipo === tipo)?.titulo ?? "Premio";
  const actual = premios.find((p) => p.zona_id === zonaId && p.tipo === tipo)?.miembro_id ?? null;

  const candidatos = useMemo(() => {
    const ids = new Set(zona?.alumnos.map((x) => x.miembro_id) ?? []);
    for (const c of clases) {
      if (cicloDe(c.fecha) !== anio) continue;
      c.zonas.find((z) => z.zona_id === zonaId)?.asistencias.forEach((x) => ids.add(x.miembro_id));
    }
    if (actual) ids.add(actual);
    const porId = new Map(personas.map((p) => [p.miembro_id, p]));
    return [...ids]
      .map((id) => ({ id, nombre: nombrePersona(porId.get(id)) }))
      .sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
  }, [zona, clases, personas, anio, zonaId, actual]);

  const [elegido, setElegido] = useState<string | null>(null);
  const [cargado, setCargado] = useState(false);
  useEffect(() => {
    if (cargado || cargandoPremios) return;
    setElegido(actual);
    setCargado(true);
  }, [actual, cargado, cargandoPremios]);

  const onGuardar = async (miembroId: string | null) => {
    try {
      await guardar.mutateAsync({ zonaId, anio, tipo, miembroId });
      confirmarGuardado(miembroId ? `${titulo} ${anio} elegido` : "Premio quitado");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar el premio.");
    }
  };

  if (!gestiona || !zona || !cargado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: titulo }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || (gestiona && (isPending || !cargado)) ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo="Solo para el maestro de la zona"
              detalle="Los premios de una zona los eligen sus maestros y los líderes del ministerio."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: `${titulo} ${anio}` }} />
      <View className="mb-2 px-1">
        <Label>{zona.nombre} · elegí a uno</Label>
      </View>
      {candidatos.length === 0 ? (
        <EstadoVacio
          icono="happy-outline"
          titulo="No hay alumnos para elegir"
          detalle="La zona no tiene alumnos ni asistencia en ese año."
        />
      ) : (
        <View accessibilityRole="radiogroup">
          <BloqueLista>
            {candidatos.map((c, i) => {
              const sel = elegido === c.id;
              return (
                <FilaLista
                  key={c.id}
                  primero={i === 0}
                  inicio={
                    <Ionicons
                      name={sel ? "radio-button-on" : "radio-button-off"}
                      size={22}
                      color={sel ? colors.primary : colors.outline}
                    />
                  }
                  titulo={c.nombre}
                  onPress={() => setElegido(c.id)}
                  accessibilityLabel={`${c.nombre}${sel ? ", elegido" : ""}`}
                />
              );
            })}
          </BloqueLista>
        </View>
      )}
      <View className="mt-6">
        <Button
          title="Guardar"
          onPress={() => onGuardar(elegido)}
          loading={guardar.isPending}
          disabled={!elegido || elegido === actual}
        />
      </View>
      {actual && (
        <View className="mt-3">
          <Button title="Quitar premio" variant="outline" onPress={() => onGuardar(null)} />
        </View>
      )}
      <Muted className="mt-4 px-1">Uno por zona y por año. El año de junior va de febrero a enero.</Muted>
    </KeyboardScrollView>
  );
}
