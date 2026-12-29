import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Label, Muted, Screen, SwitchField } from "../../components/ui";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  cicloActual,
  maestrosDe,
  nombrePersona,
  useEliminarZona,
  useGuardarZona,
  usePersonasZonas,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Alta y edición de una zona (0052): nombre, rango de edad informativo y
// maestros POR AÑO (0053): en febrero se eligen los del ciclo nuevo, y en enero
// se pueden cargar por adelantado los del que viene. Solo líderes. Los maestros salen de los integrantes
// activos del ministerio (la base rechaza a cualquier otro).

function normalizar(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function aEdad(texto: string): number | null | "invalida" {
  const t = texto.trim();
  if (!t) return null;
  if (!/^\d{1,2}$/.test(t)) return "invalida";
  const n = Number(t);
  return n > 30 ? "invalida" : n;
}

export default function EditarZona() {
  const { id, ministerioId: mid } = useLocalSearchParams<{ id?: string; ministerioId: string }>();
  const ministerioId = String(mid);
  const zonaId = id ? String(id) : null;
  const router = useRouter();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = soyLider;

  const { data: zonas = [], isPending: cargandoZonas } = useZonas(ministerioId, puedeGestionar);
  const { data: personas = [], isPending: cargandoPersonas } = usePersonasZonas(ministerioId, puedeGestionar);
  const guardar = useGuardarZona();
  const eliminar = useEliminarZona(ministerioId);

  const zona = zonaId ? zonas.find((z) => z.id === zonaId) : undefined;
  const integrantes = useMemo(
    () =>
      personas
        .filter((p) => p.es_integrante)
        .map((p) => ({ ...p, completo: nombrePersona(p) }))
        .sort((a, b) => a.completo.localeCompare(b.completo, "es")),
    [personas]
  );

  const [nombre, setNombre] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [activa, setActiva] = useState(true);
  const ciclo = cicloActual();
  const [anio, setAnio] = useState(ciclo);
  // Solo los ciclos que se tocaron viajan al guardar.
  const [porCiclo, setPorCiclo] = useState<Record<number, Set<string>>>({});
  const [busqueda, setBusqueda] = useState("");
  const [validar, setValidar] = useState(false);
  const [cargado, setCargado] = useState(!zonaId);

  useEffect(() => {
    if (cargado || !zona) return;
    setNombre(zona.nombre);
    setDesde(zona.edad_desde != null ? String(zona.edad_desde) : "");
    setHasta(zona.edad_hasta != null ? String(zona.edad_hasta) : "");
    setActiva(zona.activa);
    setCargado(true);
  }, [zona, cargado]);

  const edadDesde = aEdad(desde);
  const edadHasta = aEdad(hasta);
  const rangoInvertido =
    typeof edadDesde === "number" && typeof edadHasta === "number" && edadDesde > edadHasta;
  const filtro = normalizar(busqueda.trim());
  const visibles = filtro ? integrantes.filter((i) => normalizar(i.completo).includes(filtro)) : integrantes;

  const guardados = (a: number) => new Set(zona ? maestrosDe(zona, a) : []);
  const maestros = porCiclo[anio] ?? guardados(anio);
  const anteriores = zona ? maestrosDe(zona, anio - 1) : [];
  const nombreDe = new Map(integrantes.map((i) => [i.miembro_id, i.completo]));

  const alternar = (miembroId: string) => {
    const nuevo = new Set(maestros);
    if (nuevo.has(miembroId)) nuevo.delete(miembroId);
    else nuevo.add(miembroId);
    setPorCiclo((p) => ({ ...p, [anio]: nuevo }));
  };

  // Repetir a los del año anterior que siguen en el ministerio.
  const copiarAnteriores = () =>
    setPorCiclo((p) => ({
      ...p,
      [anio]: new Set(anteriores.filter((m) => nombreDe.has(m))),
    }));

  const onGuardar = async () => {
    setValidar(true);
    if (!nombre.trim() || edadDesde === "invalida" || edadHasta === "invalida" || rangoInvertido) return;
    try {
      await guardar.mutateAsync({
        ministerioId,
        zonaId,
        nombre: nombre.trim(),
        edad_desde: edadDesde,
        edad_hasta: edadHasta,
        activa,
        // Solo integrantes activos: quien salió del roster no se puede asignar.
        maestros: Object.fromEntries(
          Object.entries(porCiclo).map(([a, s]) => [a, [...s].filter((m) => nombreDe.has(m))])
        ),
      });
      confirmarGuardado(zonaId ? "Zona actualizada" : "Zona creada");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar la zona.");
    }
  };

  const onEliminar = () => {
    if (!zonaId) return;
    Alert.alert(
      "Eliminar zona",
      `¿Eliminar «${zona?.nombre ?? "esta zona"}»? Sus alumnos quedan sin zona. Si ya se tomó lista, no se puede eliminar: dala de baja.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: () =>
            eliminar.mutate(zonaId, {
              onSuccess: () => {
                confirmarGuardado("Zona eliminada");
                router.dismissTo({ pathname: "/ministerio/zonas", params: { id: ministerioId } });
              },
              onError: (e: any) => Alert.alert("No se pudo eliminar", e.message ?? "Probá de nuevo."),
            }),
        },
      ]
    );
  };

  const titulo = zonaId ? "Editar zona" : "Nueva zona";

  if (!puedeGestionar || (zonaId && !cargado)) {
    const cargando = cargandoPermiso || (puedeGestionar && cargandoZonas);
    return (
      <Screen>
        <Stack.Screen options={{ title: titulo }} />
        <View className="p-4 pt-5">
          {cargando ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono={puedeGestionar ? "help-circle-outline" : "lock-closed-outline"}
              titulo={puedeGestionar ? "No encontramos esta zona" : "Solo para sus líderes"}
              detalle={
                puedeGestionar
                  ? "Puede que otro líder la haya eliminado."
                  : "Las zonas las arman los líderes del ministerio."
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
      <Stack.Screen options={{ title: titulo }} />

      <Field
        label="Nombre"
        value={nombre}
        onChangeText={setNombre}
        placeholder="Ej.: Zona 1, Corderitos"
        autoCapitalize="sentences"
        error={validar && !nombre.trim() ? "Ingresá un nombre para la zona." : undefined}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field
            label="Edad desde"
            value={desde}
            onChangeText={setDesde}
            placeholder="Ej.: 3"
            keyboardType="number-pad"
            error={validar && edadDesde === "invalida" ? "Entre 0 y 30." : undefined}
          />
        </View>
        <View className="flex-1">
          <Field
            label="Edad hasta"
            value={hasta}
            onChangeText={setHasta}
            placeholder="Ej.: 5"
            keyboardType="number-pad"
            error={
              validar && edadHasta === "invalida"
                ? "Entre 0 y 30."
                : validar && rangoInvertido
                  ? "Tiene que ser mayor o igual."
                  : undefined
            }
          />
        </View>
      </View>
      <Muted className="-mt-1 mb-4 px-1">
        El rango es orientativo: la app marca a quien quedó fuera, y lo pasás de zona cuando
        te parezca.
      </Muted>

      {zonaId && (
        <SwitchField
          label="Zona activa"
          description="Una zona dada de baja no aparece para tomar lista. Su historial se conserva."
          value={activa}
          onValueChange={setActiva}
        />
      )}

      <View className="mb-2 mt-4 px-1">
        <Label>Maestros</Label>
      </View>
      <View className="mb-3 flex-row gap-2" accessibilityRole="radiogroup">
        {[ciclo, ciclo + 1].map((a) => (
          <View key={a} className="flex-1">
            <Button
              title={a === ciclo ? `${a} · en curso` : `${a}`}
              variant={anio === a ? "primary" : "outline"}
              size="sm"
              onPress={() => setAnio(a)}
              accessibilityRole="radio"
              accessibilityState={{ selected: anio === a }}
            />
          </View>
        ))}
      </View>
      <Muted className="mb-3 px-1">
        {anio === ciclo
          ? `${maestros.size} ${maestros.size === 1 ? "maestro" : "maestros"} en ${anio}. El año va de febrero a enero.`
          : `Los de ${anio} se pueden cargar antes y tienen permisos desde febrero.`}
      </Muted>
      {maestros.size === 0 && anteriores.some((m) => nombreDe.has(m)) && (
        <View className="mb-3">
          <Button
            title={`Repetir los de ${anio - 1}`}
            icon="copy-outline"
            variant="outline"
            size="sm"
            onPress={copiarAnteriores}
          />
        </View>
      )}

      {cargandoPersonas ? (
        <FilasCargando filas={4} avatar={false} />
      ) : integrantes.length === 0 ? (
        <EstadoVacio
          icono="people-outline"
          titulo="El ministerio no tiene integrantes"
          detalle="Los maestros son integrantes del ministerio: sumalos desde «Integrantes»."
        />
      ) : (
        <>
          {integrantes.length > 8 && (
            <Field
              label="Buscar integrante"
              value={busqueda}
              onChangeText={setBusqueda}
              placeholder="Nombre o apellido"
              icon="search-outline"
              autoCorrect={false}
            />
          )}
          {visibles.length === 0 ? (
            <Muted className="px-1">Nadie del ministerio coincide con «{busqueda.trim()}».</Muted>
          ) : (
            <BloqueLista>
              {visibles.map((i, idx) => {
                const sel = maestros.has(i.miembro_id);
                return (
                  <FilaLista
                    key={i.miembro_id}
                    primero={idx === 0}
                    inicio={
                      <Ionicons
                        name={sel ? "checkbox" : "square-outline"}
                        size={22}
                        color={sel ? colors.primary : colors.outline}
                      />
                    }
                    titulo={i.completo}
                    onPress={() => alternar(i.miembro_id)}
                    accessibilityLabel={`${i.completo}, ${sel ? "maestro de la zona" : "no es maestro"}`}
                    accessibilityHint={sel ? "Lo quita como maestro" : "Lo suma como maestro"}
                  />
                );
              })}
            </BloqueLista>
          )}
          <Muted className="mt-2 px-1">
            Los maestros gestionan su zona: suman y dan de baja chicos, toman lista y eligen los
            premios. Para tomar lista con su cuenta, tienen que tener la cuenta vinculada a su ficha.
          </Muted>
        </>
      )}

      <View className="mt-6">
        <Button title="Guardar" onPress={onGuardar} loading={guardar.isPending} />
      </View>
      {zonaId && (
        <View className="mt-3">
          <Button title="Eliminar zona" variant="danger" onPress={onEliminar} loading={eliminar.isPending} />
        </View>
      )}
    </KeyboardScrollView>
  );
}
