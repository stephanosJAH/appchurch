import { useMiniatura } from "./Transiciones";
import { Pulsable } from "./Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useRouter } from "expo-router";
import { Image, StyleSheet, Text, View } from "react-native";
import { dateToFecha, fechaToDate, formatFechaCorta } from "../lib/date";
import { usePredicas } from "../lib/queries/predicas";
import { cardShadow, colors, fonts } from "../lib/theme";
import { Predica } from "../lib/types";
import { miniaturaDe } from "../lib/youtube";
import { Button, Chip, Muted } from "./ui";

// Portada mientras medios no carga el link del video (o si la miniatura falla):
// la misma que usan la lista y el detalle de la prédica.
const PORTADA_SIN_VIDEO = require("../assets/fondo-logo-centro.jpg");

// Una semana: la reunión del domingo queda a mano hasta la siguiente. Más vieja
// que eso ya no es "la reunión" y se busca en la pantalla de Prédicas.
const DIAS_VISIBLE = 7;

// Días entre hoy y la reunión, por día calendario local: 0 = hoy, negativo = ya
// pasó. El redondeo absorbe los cambios de horario.
function diasHasta(fecha: string): number {
  const hoy = fechaToDate(dateToFecha(new Date()));
  return Math.round((fechaToDate(fecha).getTime() - hoy.getTime()) / 86_400_000);
}

// La publicada más cercana a hoy. `usePredicas` trae también los borradores a
// quien publica: acá no van, esto es lo que ve la iglesia.
function reunionDestacada(predicas: Predica[]): Predica | null {
  const cercanas = predicas
    .filter((p) => p.publicada && Math.abs(diasHasta(p.fecha)) <= DIAS_VISIBLE)
    .sort((a, b) => Math.abs(diasHasta(a.fecha)) - Math.abs(diasHasta(b.fecha)));
  return cercanas[0] ?? null;
}

// La reunión que cargó el equipo de medios (0047), debajo del saludo en Inicio:
// durante el culto tiene que estar a un toque para abrir el PDF y tomar notas.
// Es independiente de "Última predicación", que es el canal de YouTube. Sin
// reunión cercana no se dibuja nada.
export function useReunionDestacada() {
  const { data: predicas = [] } = usePredicas();
  return reunionDestacada(predicas);
}

export function ReunionDestacada({ reunion }: { reunion: Predica }) {
  const router = useRouter();
  const dias = diasHasta(reunion.fecha);
  const etiqueta = dias === 0 ? "Reunión de hoy" : dias > 0 ? "Próxima reunión" : "Última reunión";
  const [fallida, setFallida] = useState<string | null>(null);
  const miniatura = reunion.video_id ? miniaturaDe(reunion.video_id) : null;
  const mostrarVideo = miniatura && miniatura !== fallida;
  const detalle = [reunion.predicador, formatFechaCorta(reunion.fecha)].filter(Boolean).join(" · ");
  const { ref, navegar: abrir } = useMiniatura(mostrarVideo ? miniatura : null, 10, () => router.push({ pathname: "/predica/[id]", params: { id: reunion.id } }));

  return (
    <Pulsable accessibilityRole="button" onPress={abrir} style={[cardShadow, { marginTop: -48, zIndex: 1 }]}
      className="mx-4 rounded-2xl bg-white active:opacity-90">
      <View style={{ flexDirection: "row", alignItems: "center", padding: 12 }}>
        <View className="flex-1 items-start" style={{ paddingRight: 8 }}>
          <Chip tone="gold">{etiqueta}</Chip>
          <Text style={{ fontFamily: fonts.serifBold, color: colors.primary, fontSize: 25, lineHeight: 31 }} className="mt-2">
            {reunion.titulo}
          </Text>
          <Muted style={{ color: colors.onSurfaceVariant }}>{detalle}</Muted>
          {reunion.cita_biblica ? <Muted>{reunion.cita_biblica}</Muted> : null}
          <View className="mt-3 flex-row flex-wrap items-center gap-2">
            <Button title="Ver y tomar notas" size="sm" onPress={abrir} />
            {reunion.pdf_path && (
              <Ionicons name="document-text-outline" size={21} color={colors.primary} accessibilityLabel="Tiene PDF" />
            )}
          </View>
        </View>
        <View style={{ width: "50%", aspectRatio: 16 / 9, borderRadius: 10, overflow: "hidden", backgroundColor: colors.primary }}>
          <Image ref={ref}
            source={mostrarVideo
              ? { uri: miniatura }
              : PORTADA_SIN_VIDEO}
            onError={() => setFallida(miniatura)}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
          {reunion.video_id ? (
            <View style={{
              position: "absolute", bottom: 5, right: 5, borderRadius: 5,
              padding: 3, backgroundColor: "rgba(4,22,46,0.82)",
            }}>
              <Ionicons name="logo-youtube" size={15} color="#fff" accessibilityLabel="Tiene video" />
            </View>
          ) : null}
        </View>
      </View>
    </Pulsable>
  );
}
