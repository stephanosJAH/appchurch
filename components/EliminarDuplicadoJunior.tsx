import { Alert } from "react-native";
import { useEliminarDuplicadoJunior } from "../lib/queries/zonas";
import { confirmarGuardado } from "./Confirmacion";
import { Button } from "./ui";

export function EliminarDuplicadoJunior({ ministerioId, miembroId, nombre, alEliminar }: {
  ministerioId: string;
  miembroId: string;
  nombre: string;
  alEliminar: () => void;
}) {
  const eliminar = useEliminarDuplicadoJunior(ministerioId);
  return (
    <Button title="Eliminar ficha duplicada" variant="danger" size="sm" loading={eliminar.isPending}
      onPress={() => Alert.alert("¿Eliminar esta ficha duplicada?",
        `Se eliminará definitivamente esta ficha de ${nombre}. Verificá que la otra ficha sea la correcta. Esta acción no se puede deshacer.`,
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Eliminar ficha", style: "destructive", onPress: () => eliminar.mutate(miembroId, {
            onSuccess: () => { confirmarGuardado("Ficha eliminada"); alEliminar(); },
            onError: (e) => Alert.alert("No se pudo eliminar", e.message),
          }) },
        ])} />
  );
}
