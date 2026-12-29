import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useGruposMinisterio } from "../../lib/queries/gruposMinisterio";
import { useIntegrantesMinisterio, useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";

// Grupos de trabajo de un ministerio (0050, UPA-5): «Sonido», «Voces». Las
// zonas de junior van aparte (0052, zonas.tsx). Solo líderes y admin, como el roster. La fila abre la
// edición; el alta, el botón flotante.

export default function GruposMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = isAdmin || soyLider;

  const { data: ministerio } = useMinisterio(ministerioId);
  const { data: grupos = [], isPending, isError, refetch } = useGruposMinisterio(ministerioId, puedeGestionar);
  const { data: integrantes = [] } = useIntegrantesMinisterio(ministerioId, puedeGestionar);
  const nombrePorId = new Map(integrantes.map((i) => [i.miembro_id, `${i.nombre} ${i.apellido ?? ""}`.trim()]));
  const activo = ministerio?.activo !== false;

  const abrir = (grupoId?: string) =>
    router.push({ pathname: "/ministerio/grupo", params: { ministerioId, ...(grupoId ? { id: grupoId } : {}) } });

  if (!puedeGestionar) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Grupos de trabajo" }} />
        <View className="p-4 pt-5">
          {cargandoPermiso ? (
            <FilasCargando filas={3} avatar={false} />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo="Solo para sus líderes"
              detalle="Los grupos de trabajo de un ministerio los gestionan sus líderes."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: "Grupos de trabajo" }} />
      <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: activo ? 120 : 32 }}>
        {ministerio ? (
          <View className="mb-2 px-1">
            <Label>
              {ministerio.nombre} · {grupos.length} {grupos.length === 1 ? "grupo" : "grupos"}
            </Label>
          </View>
        ) : null}

        {isPending ? (
          <FilasCargando filas={3} avatar={false} />
        ) : isError && grupos.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : grupos.length === 0 ? (
          <EstadoVacio
            icono="git-network-outline"
            titulo="Todavía no hay grupos"
            detalle="Dividí a los integrantes en equipos —sonido, voces, recepción— y marcá quién está a cargo de cada uno."
            accion={activo ? { texto: "Crear el primer grupo", ejecutar: () => abrir() } : undefined}
          />
        ) : (
          <BloqueLista>
            {grupos.map((g, i) => {
              const responsables = g.integrantes
                .filter((x) => x.responsable)
                .map((x) => nombrePorId.get(x.miembro_id))
                .filter(Boolean);
              const n = g.integrantes.length;
              return (
                <FilaLista
                  key={g.id}
                  primero={i === 0}
                  titulo={g.nombre}
                  detalle={`${n} ${n === 1 ? "integrante" : "integrantes"}${
                    responsables.length ? ` · A cargo: ${responsables.join(", ")}` : ""
                  }`}
                  onPress={() => abrir(g.id)}
                  accessibilityHint="Abre el grupo para editarlo"
                />
              );
            })}
          </BloqueLista>
        )}

        <Muted className="mt-4 px-1">
          Los grupos los ven solo los líderes del ministerio. Una persona puede estar en más
          de un grupo.
        </Muted>
      </KeyboardScrollView>
      {activo && <BotonFlotante etiqueta="Nuevo grupo" onPress={() => abrir()} />}
    </View>
  );
}
