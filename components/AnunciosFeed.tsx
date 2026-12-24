import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { useAuth } from "../lib/auth";
import { contarNoLeidos, useAnuncios } from "../lib/queries/anuncios";
import { TIPOS_ANUNCIO } from "../lib/anuncios";
import { formatFechaCorta } from "../lib/date";
import { aTextoPlano } from "../lib/richText";
import { cardShadow, colors, fonts } from "../lib/theme";
import type { Anuncio } from "../lib/types";
import { Pulsable } from "./Movimiento";
import { Body, Card, Label, Muted, SkeletonRows, Title } from "./ui";

// Sección de anuncios del feed de Inicio: los últimos avisos de la iglesia y de
// los ministerios donde uno participa (o lidera, para los "solo líderes").
// Es un resumen — el cuerpo con formato,
// la edición y el historial completo viven en app/anuncios.tsx.
//
// Los anuncios vencidos no llegan hasta acá: el RPC `anuncios_visibles` ya los
// filtra (ver 0026).

const MAX_EN_FEED = 3;

function AnuncioPortada({ a, sinLeer, onPress }: {
  a: Anuncio;
  sinLeer: boolean;
  onPress: () => void;
}) {
  const tipo = TIPOS_ANUNCIO[a.tipo] ?? TIPOS_ANUNCIO.informacion;
  const alcance = a.audiencia === "lideres"
    ? `${a.ministerio_nombre ?? "Ministerio"}, solo líderes`
    : a.ministerio_nombre ?? "Toda la iglesia";
  const cuerpo = aTextoPlano(a.cuerpo);
  const fecha = formatFechaCorta(a.created_at.slice(0, 10));
  const dorado = colors.onTertiaryContainer;

  return (
    <Pulsable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[sinLeer && "Sin leer", tipo.etiqueta, a.fijado && "Fijado", a.titulo, cuerpo, alcance, fecha].filter(Boolean).join(". ")}
    >
      <Card style={[cardShadow, { padding: 16, backgroundColor: colors.surfaceContainerLowest }]}>
        <View className="flex-row items-center gap-2">
          <View className="flex-1 flex-row flex-wrap items-center gap-3">
            <View className="flex-row items-center gap-1.5">
              <Ionicons name={tipo.iconoLinea} size={18} color={tipo.tinta} />
              <Muted style={{ color: tipo.tinta, fontFamily: fonts.sansSemibold }}>{tipo.etiqueta}</Muted>
            </View>
            {a.fijado ? (
              <View className="flex-row items-center gap-1 border-l pl-3" style={{ borderColor: colors.tertiaryDim }}>
                <Ionicons name="pin-outline" size={16} color={dorado} />
                <Muted style={{ color: dorado, fontFamily: fonts.sansSemibold }}>Fijado</Muted>
              </View>
            ) : null}
          </View>
          {sinLeer ? <View className="h-2 w-2 rounded-full" style={{ backgroundColor: colors.cumple }} /> : null}
        </View>
        <Title className="mt-3" numberOfLines={2} style={{ fontFamily: fonts.serifBold, fontSize: 21, lineHeight: 28, color: colors.primary }}>
          {a.titulo}
        </Title>
        {cuerpo ? <Body className="mt-1" numberOfLines={2}>{cuerpo}</Body> : null}
        <View className="mt-3 border-t pt-2" style={{ borderColor: colors.tertiaryContainer }}>
          <Muted style={{ color: dorado, fontFamily: fonts.sansSemibold }}>{alcance} · {fecha}</Muted>
        </View>
      </Card>
    </Pulsable>
  );
}

export function AnunciosFeed({ className }: { className?: string }) {
  const router = useRouter();
  const { profile } = useAuth();
  const { data: anuncios = [], isLoading } = useAnuncios();

  const leidosHasta = profile?.anuncios_leidos_hasta ?? null;
  const sinLeer = contarNoLeidos(anuncios, leidosHasta);
  const corte = leidosHasta ? new Date(leidosHasta).getTime() : 0;

  // Sin anuncios no se dibuja nada: el feed no muestra secciones vacías.
  if (!isLoading && anuncios.length === 0) return null;

  return (
    <View className={className}>
      <View className="mb-2 flex-row items-center justify-between">
        <Label>Anuncios</Label>
        <Pressable
          onPress={() => router.push("/anuncios")}
          hitSlop={8}
          className="flex-row items-center gap-1 active:opacity-70"
        >
          <Muted className="text-navy">
            {sinLeer > 0 ? `${sinLeer} sin leer` : "Ver todos"}
          </Muted>
          <Ionicons name="chevron-forward" size={13} color={colors.primary} />
        </Pressable>
      </View>

      {isLoading ? (
        <SkeletonRows count={2} accesorio={40} />
      ) : (
        <View className="gap-3">
          {anuncios.slice(0, MAX_EN_FEED).map((a) => (
            <AnuncioPortada
              key={a.id}
              a={a}
              sinLeer={new Date(a.created_at).getTime() > corte}
              onPress={() => router.push("/anuncios")}
            />
          ))}
        </View>
      )}
    </View>
  );
}
