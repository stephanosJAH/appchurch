import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import {
  ESTADOS_INVENTARIO,
  useEliminarItemInventario,
  useInventarioMinisterio,
  useUpsertItemInventario,
} from "../../lib/queries/gruposMinisterio";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { EstadoInventario } from "../../lib/types";

// Alta y edición de un ítem del inventario (0050). Parámetros: `ministerioId`
// siempre; `id` para editar. Lo que se rompió o se donó se pasa a «De baja»;
// eliminar queda para lo que se cargó por error.

export default function EditarItemInventario() {
  const { id, ministerioId: mid } = useLocalSearchParams<{ id?: string; ministerioId: string }>();
  const ministerioId = String(mid);
  const itemId = id ? String(id) : null;
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = isAdmin || soyLider;

  const { data: items = [], isPending } = useInventarioMinisterio(ministerioId, puedeGestionar);
  const upsert = useUpsertItemInventario();
  const eliminar = useEliminarItemInventario(ministerioId);
  const item = itemId ? items.find((i) => i.id === itemId) : undefined;

  const [nombre, setNombre] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [estado, setEstado] = useState<EstadoInventario>("bueno");
  const [ubicacion, setUbicacion] = useState("");
  const [notas, setNotas] = useState("");
  const [validar, setValidar] = useState(false);
  const [cargado, setCargado] = useState(!itemId);

  useEffect(() => {
    if (cargado || !item) return;
    setNombre(item.nombre);
    setCantidad(String(item.cantidad));
    setEstado(item.estado);
    setUbicacion(item.ubicacion ?? "");
    setNotas(item.notas ?? "");
    setCargado(true);
  }, [item, cargado]);

  const cantidadNum = /^\d+$/.test(cantidad.trim()) ? Number(cantidad.trim()) : NaN;
  const errorNombre = validar && !nombre.trim() ? "Ingresá qué es." : undefined;
  const errorCantidad =
    validar && !Number.isInteger(cantidadNum) ? "Usá un número entero, 0 o más." : undefined;

  const onGuardar = async () => {
    setValidar(true);
    if (!nombre.trim() || !Number.isInteger(cantidadNum)) return;
    try {
      await upsert.mutateAsync({
        ...(itemId ? { id: itemId } : {}),
        ministerio_id: ministerioId,
        nombre: nombre.trim(),
        cantidad: cantidadNum,
        estado,
        ubicacion: ubicacion.trim() || null,
        notas: notas.trim() || null,
      });
      confirmarGuardado(itemId ? "Cambios guardados" : "Ítem agregado");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar el ítem.");
    }
  };

  const onEliminar = () => {
    if (!itemId) return;
    Alert.alert(
      "Eliminar ítem",
      `¿Eliminar «${item?.nombre ?? "este ítem"}» del inventario? Si se rompió o se donó, mejor pasalo a «De baja» para que quede registro.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: () =>
            eliminar.mutate(itemId, {
              onSuccess: () => {
                confirmarGuardado("Ítem eliminado");
                router.back();
              },
              onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar el ítem."),
            }),
        },
      ]
    );
  };

  const titulo = itemId ? "Editar ítem" : "Nuevo ítem";

  if (!puedeGestionar || (itemId && !cargado)) {
    const cargando = cargandoPermiso || (puedeGestionar && isPending);
    return (
      <Screen>
        <Stack.Screen options={{ title: titulo }} />
        <View className="p-4 pt-5">
          {cargando ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono={puedeGestionar ? "help-circle-outline" : "lock-closed-outline"}
              titulo={puedeGestionar ? "No encontramos este ítem" : "Solo para sus líderes"}
              detalle={
                puedeGestionar
                  ? "Puede que otro líder lo haya eliminado."
                  : "El inventario de un ministerio lo gestionan sus líderes."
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
        label="Qué es"
        value={nombre}
        onChangeText={setNombre}
        placeholder="Ej.: Micrófono inalámbrico"
        autoCapitalize="sentences"
        error={errorNombre}
      />
      <Field
        label="Cantidad"
        value={cantidad}
        onChangeText={setCantidad}
        keyboardType="number-pad"
        error={errorCantidad}
      />

      <Label className="mb-1.5">Estado</Label>
      <View className="mb-4 flex-row gap-2" accessibilityRole="radiogroup">
        {ESTADOS_INVENTARIO.map((e) => (
          <View key={e.valor} className="flex-1">
            <Button
              title={e.titulo}
              variant={estado === e.valor ? "primary" : "outline"}
              size="sm"
              onPress={() => setEstado(e.valor)}
              accessibilityRole="radio"
              accessibilityState={{ selected: estado === e.valor }}
            />
          </View>
        ))}
      </View>

      <Field
        label="Dónde está"
        value={ubicacion}
        onChangeText={setUbicacion}
        placeholder="Opcional. Ej.: Depósito del salón"
      />
      <Field label="Notas" value={notas} onChangeText={setNotas} placeholder="Opcional" multiline />

      {item ? (
        <Muted className="mb-2 px-1">
          Última modificación: {new Date(item.updated_at).toLocaleDateString("es-AR")}
        </Muted>
      ) : null}

      <View className="mt-4">
        <Button title="Guardar" onPress={onGuardar} loading={upsert.isPending} />
      </View>
      {itemId && (
        <View className="mt-3">
          <Button title="Eliminar ítem" variant="danger" onPress={onEliminar} loading={eliminar.isPending} />
        </View>
      )}
    </KeyboardScrollView>
  );
}
