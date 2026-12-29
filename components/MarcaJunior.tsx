import { useState } from "react";
import { View } from "react-native";
import { useMinisterios } from "../lib/queries/ministerios";
import { SelectorSimple } from "./SelectorSimple";
import { Button, Muted } from "./ui";

export function useMarcaJunior() {
  const ministerios = useMinisterios();
  const opciones = (ministerios.data ?? []).filter((m) => m.tiene_zonas);
  const [manual, marcar] = useState(false);
  const [elegido, elegir] = useState<string | null>(null);
  const destino = opciones.length === 1 ? opciones[0] : opciones.find((m) => m.id === elegido);
  return { manual, marcar, destino, opciones, elegir, ministerios };
}

export function MarcaJunior({ marca, automatico = false, bloqueado }: {
  marca: ReturnType<typeof useMarcaJunior>;
  automatico?: boolean;
  bloqueado: boolean;
}) {
  const { manual, marcar, opciones, destino, elegir, ministerios } = marca;
  const seleccionado = automatico || manual;
  return (
    <View className="mb-4 gap-2">
      <Button title="Enviar a Junior" size="sm" icon={seleccionado ? "checkbox" : "square-outline"}
        variant={seleccionado ? "primary" : "outline"} disabled={automatico || bloqueado}
        accessibilityRole="checkbox" accessibilityState={{ checked: seleccionado }}
        onPress={() => marcar(!manual)} />
      <Muted>
        {seleccionado
          ? "Al guardar, la ficha se ocultará de Miembros. Los líderes de Junior podrán asignarle una zona."
          : "Elegí Enviar a Junior si es menor de 13 años y todavía no sabés su fecha de nacimiento."}
      </Muted>
      {seleccionado && (ministerios.isError ? (
        <Button title="Reintentar carga de ministerios" variant="outline" onPress={() => ministerios.refetch()} />
      ) : ministerios.isPending ? <Muted>Cargando ministerios…</Muted>
        : opciones.length === 0 ? <Muted>Primero habilitá las zonas en el ministerio de Junior.</Muted>
        : opciones.length > 1 ? (
          <SelectorSimple etiqueta="Ministerio de destino" valor={destino?.id ?? null}
            opciones={opciones.map(({ id, nombre }) => ({ id, nombre }))} alElegir={elegir} bloqueado={bloqueado} />
        ) : <Muted>Destino · {destino?.nombre}</Muted>)}
    </View>
  );
}
