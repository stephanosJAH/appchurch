import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Chip, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useInventarioMinisterio } from "../../lib/queries/gruposMinisterio";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import { ItemInventario } from "../../lib/types";

// Inventario de un ministerio (0050, UPA-5): qué tiene, cuánto, en qué estado
// y dónde está. Solo líderes y admin. Lo que está a reparar va primero; lo
// dado de baja, al final y atenuado — se conserva para saber qué hubo.

function detalle(item: ItemInventario) {
  return [`Cantidad: ${item.cantidad}`, item.ubicacion].filter(Boolean).join(" · ");
}

function Seccion({
  titulo,
  items,
  onAbrir,
}: {
  titulo: string;
  items: ItemInventario[];
  onAbrir: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <View className="mb-5">
      <View className="mb-2 px-1">
        <Label>
          {titulo} · {items.length}
        </Label>
      </View>
      <BloqueLista>
        {items.map((item, i) => (
          <FilaLista
            key={item.id}
            primero={i === 0}
            titulo={item.nombre}
            detalle={detalle(item)}
            atenuada={item.estado === "baja"}
            pie={
              item.estado === "a_reparar" ? (
                <View className="mt-1.5 flex-row">
                  <Chip tone="danger">A reparar</Chip>
                </View>
              ) : undefined
            }
            onPress={() => onAbrir(item.id)}
            accessibilityHint="Abre el ítem para editarlo"
          />
        ))}
      </BloqueLista>
    </View>
  );
}

export default function InventarioMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = isAdmin || soyLider;

  const { data: ministerio } = useMinisterio(ministerioId);
  const { data: items = [], isPending, isError, refetch } = useInventarioMinisterio(
    ministerioId,
    puedeGestionar
  );
  const activo = ministerio?.activo !== false;

  const abrir = (itemId?: string) =>
    router.push({
      pathname: "/ministerio/item",
      params: { ministerioId, ...(itemId ? { id: itemId } : {}) },
    });

  if (!puedeGestionar) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Inventario" }} />
        <View className="p-4 pt-5">
          {cargandoPermiso ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo="Solo para sus líderes"
              detalle="El inventario de un ministerio lo gestionan sus líderes."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  const aReparar = items.filter((i) => i.estado === "a_reparar");
  const enUso = items.filter((i) => i.estado === "bueno");
  const deBaja = items.filter((i) => i.estado === "baja");

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: ministerio ? `Inventario · ${ministerio.nombre}` : "Inventario" }} />
      <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: activo ? 120 : 32 }}>
        {isPending ? (
          <FilasCargando filas={5} avatar={false} />
        ) : isError && items.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : items.length === 0 ? (
          <EstadoVacio
            icono="cube-outline"
            titulo="El inventario está vacío"
            detalle="Cargá lo que tiene el ministerio —equipos, instrumentos, materiales— para saber qué hay, cuánto y dónde."
            accion={activo ? { texto: "Agregar el primer ítem", ejecutar: () => abrir() } : undefined}
          />
        ) : (
          <>
            <Seccion titulo="A reparar" items={aReparar} onAbrir={abrir} />
            <Seccion titulo="En uso" items={enUso} onAbrir={abrir} />
            <Seccion titulo="De baja" items={deBaja} onAbrir={abrir} />
          </>
        )}
        <Muted className="px-1">El inventario lo ven solo los líderes del ministerio.</Muted>
      </KeyboardScrollView>
      {activo && <BotonFlotante etiqueta="Agregar ítem" onPress={() => abrir()} />}
    </View>
  );
}
