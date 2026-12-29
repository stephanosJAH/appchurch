import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useEliminarGrupo, useGruposMinisterio, useGuardarGrupo } from "../../lib/queries/gruposMinisterio";
import { useIntegrantesMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import { colors } from "../../lib/theme";

// Alta y edición de un grupo de trabajo (0050). Parámetros: `ministerioId`
// siempre; `id` para editar. La lista de integrantes se guarda completa en una
// sola RPC: lo que se ve marcado al guardar es lo que queda.
//
// Solo se ofrecen integrantes ACTIVOS del ministerio: la base rechaza a
// cualquier otro (FK compuesta contra el roster). La estrella marca a los
// responsables; hoy es informativa. Las zonas de junior NO son grupos: tienen
// tablas propias (0052).

type Seleccion = Record<string, { responsable: boolean }>;

function normalizar(s: string) {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export default function EditarGrupo() {
  const { id, ministerioId: mid } = useLocalSearchParams<{ id?: string; ministerioId: string }>();
  const ministerioId = String(mid);
  const grupoId = id ? String(id) : null;
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = isAdmin || soyLider;

  const { data: grupos = [], isPending: cargandoGrupos } = useGruposMinisterio(ministerioId, puedeGestionar);
  const { data: integrantes = [], isPending: cargandoRoster } = useIntegrantesMinisterio(
    ministerioId,
    puedeGestionar
  );
  const guardar = useGuardarGrupo();
  const eliminar = useEliminarGrupo(ministerioId);

  const grupo = grupoId ? grupos.find((g) => g.id === grupoId) : undefined;
  const activos = useMemo(
    () =>
      integrantes
        .filter((i) => i.activo)
        .map((i) => ({ ...i, completo: `${i.nombre} ${i.apellido ?? ""}`.trim() }))
        .sort((a, b) => a.completo.localeCompare(b.completo, "es")),
    [integrantes]
  );

  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [busqueda, setBusqueda] = useState("");
  const [validar, setValidar] = useState(false);
  const [cargado, setCargado] = useState(!grupoId);

  // Precarga una sola vez: un refetch en segundo plano no pisa lo que se está
  // editando.
  useEffect(() => {
    if (cargado || !grupo) return;
    setNombre(grupo.nombre);
    setDescripcion(grupo.descripcion ?? "");
    setSeleccion(
      Object.fromEntries(grupo.integrantes.map((x) => [x.miembro_id, { responsable: x.responsable }]))
    );
    setCargado(true);
  }, [grupo, cargado]);

  const elegidos = Object.keys(seleccion).length;
  const responsables = Object.values(seleccion).filter((s) => s.responsable).length;
  const filtro = normalizar(busqueda.trim());
  const visibles = filtro ? activos.filter((i) => normalizar(i.completo).includes(filtro)) : activos;

  const alternar = (miembroId: string) =>
    setSeleccion((s) => {
      const nueva = { ...s };
      if (nueva[miembroId]) delete nueva[miembroId];
      else nueva[miembroId] = { responsable: false };
      return nueva;
    });

  const alternarResponsable = (miembroId: string) =>
    setSeleccion((s) => (s[miembroId] ? { ...s, [miembroId]: { responsable: !s[miembroId].responsable } } : s));

  const onGuardar = async () => {
    setValidar(true);
    if (!nombre.trim()) return;
    try {
      await guardar.mutateAsync({
        ministerioId,
        grupoId,
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        integrantes: Object.entries(seleccion).map(([miembro_id, s]) => ({
          miembro_id,
          responsable: s.responsable,
        })),
      });
      confirmarGuardado(grupoId ? "Grupo actualizado" : "Grupo creado");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar el grupo.");
    }
  };

  const onEliminar = () => {
    if (!grupoId) return;
    Alert.alert(
      "Eliminar grupo",
      `¿Eliminar «${grupo?.nombre ?? "este grupo"}»? Las personas siguen en el ministerio; solo se deshace el grupo.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: () =>
            eliminar.mutate(grupoId, {
              onSuccess: () => {
                confirmarGuardado("Grupo eliminado");
                router.back();
              },
              onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar el grupo."),
            }),
        },
      ]
    );
  };

  const titulo = grupoId ? "Editar grupo" : "Nuevo grupo";

  if (!puedeGestionar || (grupoId && !cargado)) {
    const cargando = cargandoPermiso || (puedeGestionar && cargandoGrupos);
    return (
      <Screen>
        <Stack.Screen options={{ title: titulo }} />
        <View className="p-4 pt-5">
          {cargando ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono={puedeGestionar ? "help-circle-outline" : "lock-closed-outline"}
              titulo={puedeGestionar ? "No encontramos este grupo" : "Solo para sus líderes"}
              detalle={
                puedeGestionar
                  ? "Puede que otro líder lo haya eliminado."
                  : "Los grupos de trabajo de un ministerio los gestionan sus líderes."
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
        placeholder="Ej.: Sonido, Voces, Recepción"
        autoCapitalize="sentences"
        error={validar && !nombre.trim() ? "Ingresá un nombre para el grupo." : undefined}
      />
      <Field
        label="Descripción"
        value={descripcion}
        onChangeText={setDescripcion}
        placeholder="Opcional"
        multiline
      />

      <View className="mb-2 mt-4 px-1">
        <Label>
          En el grupo · {elegidos}
          {responsables ? ` · ${responsables} a cargo` : ""}
        </Label>
      </View>

      {cargandoRoster ? (
        <FilasCargando filas={4} avatar={false} />
      ) : activos.length === 0 ? (
        <EstadoVacio
          icono="people-outline"
          titulo="El ministerio no tiene integrantes"
          detalle="Sumá gente al ministerio desde «Integrantes» y después armá los grupos."
        />
      ) : (
        <>
          {activos.length > 8 && (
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
                const sel = seleccion[i.miembro_id];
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
                    detalle={sel?.responsable ? "A cargo del grupo" : undefined}
                    onPress={() => alternar(i.miembro_id)}
                    accessibilityLabel={`${i.completo}, ${sel ? "en el grupo" : "fuera del grupo"}`}
                    accessibilityHint={sel ? "Lo saca del grupo" : "Lo suma al grupo"}
                    fin={
                      sel ? (
                        <AccionFila
                          icono={sel.responsable ? "star" : "star-outline"}
                          etiqueta={
                            sel.responsable
                              ? `Quitar a ${i.completo} como responsable`
                              : `Marcar a ${i.completo} como responsable`
                          }
                          onPress={() => alternarResponsable(i.miembro_id)}
                        />
                      ) : (
                        // Mismo ancho que la estrella, para que los nombres no salten.
                        <View style={{ width: 40 }} />
                      )
                    }
                  />
                );
              })}
            </BloqueLista>
          )}
          <Muted className="mt-2 px-1">
            Tocá a una persona para sumarla o sacarla. Con la estrella marcás quién está a cargo.
          </Muted>
        </>
      )}

      <View className="mt-6">
        <Button title="Guardar" onPress={onGuardar} loading={guardar.isPending} />
      </View>
      {grupoId && (
        <View className="mt-3">
          <Button title="Eliminar grupo" variant="danger" onPress={onEliminar} loading={eliminar.isPending} />
        </View>
      )}
    </KeyboardScrollView>
  );
}
