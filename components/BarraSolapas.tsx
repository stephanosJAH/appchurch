import { Pressable, Text, View } from "react-native";
import { fonts } from "../lib/theme";
import { Indicador, pulsoSeleccion, useIndicador } from "./Movimiento";

// Solapas dentro del contenido de un detalle (ministerio, alumno). Acompañala
// de <Paneles altoVariable> para que el toque y el desliz muevan lo mismo.
export function BarraSolapas<Id extends string>({
  solapas,
  activa,
  onCambiar,
}: {
  solapas: { id: Id; titulo: string }[];
  activa: Id;
  onCambiar: (s: Id) => void;
}) {
  const { medir, medida } = useIndicador(activa);
  return (
    <View className="mt-5 flex-row border-b border-black/10" accessibilityRole="tablist">
      {solapas.map((s) => {
        const sel = s.id === activa;
        return (
          <Pressable
            key={s.id}
            onLayout={medir(s.id)}
            onPress={() => {
              if (!sel) pulsoSeleccion();
              onCambiar(s.id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            className="flex-1 items-center justify-center active:opacity-70"
            style={{
              minHeight: 48,
              marginBottom: -1,
              borderBottomWidth: 3,
              borderBottomColor: "transparent",
            }}
          >
            {/* Con cuatro solapas (gestión) "Publicaciones" no entra a 15 px en
                un teléfono angosto: se achica sola antes que cortarse. */}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={{ fontFamily: fonts.sansSemibold }}
              className={`px-1 ${solapas.length > 3 ? "text-[14px]" : "text-[15px]"} ${sel ? "text-navy" : "text-ink-muted"}`}
            >
              {s.titulo}
            </Text>
          </Pressable>
        );
      })}
      <Indicador medida={medida} abajo={-1} />
    </View>
  );
}
