import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Image, type ImageSourcePropType, Pressable, View } from "react-native";
import { dateToFecha, fechaToDate, formatFechaLarga } from "../lib/date";
import { usePredicas } from "../lib/queries/predicas";
import { cardShadow } from "../lib/theme";
import { Predica } from "../lib/types";
import { miniaturaDe } from "../lib/youtube";
import { Body, Button, Chip, Muted, Title } from "./ui";

// Los dos componentes de fondo-logo-centro.jpg por separado: en una tarjeta baja
// el logo del centro quedaba debajo del texto, así que va a un costado.
const FONDO: ImageSourcePropType = require("../assets/images-2/FONDO.jpg");
const LOGO: ImageSourcePropType = require("../assets/splash-pda.png");

// Anclado a los cuatro bordes y no con 100%: en un hijo absoluto el porcentaje se
// calcula sin el relleno del padre (`p-5`), y quedaba una franja sin cubrir.
const CUBRE = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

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
export function ReunionDestacada({ className }: { className?: string }) {
  const router = useRouter();
  const { data: predicas = [] } = usePredicas();
  const reunion = reunionDestacada(predicas);
  if (!reunion) return null;

  const dias = diasHasta(reunion.fecha);
  const etiqueta = dias === 0 ? "Reunión de hoy" : dias > 0 ? "Próxima reunión" : "Última reunión";
  const miniatura = reunion.video_id ? miniaturaDe(reunion.video_id) : null;
  const detalle = [reunion.predicador, reunion.cita_biblica].filter(Boolean).join(" · ");
  const abrir = () => router.push({ pathname: "/predica/[id]", params: { id: reunion.id } });

  return (
    <Pressable onPress={abrir} className={`active:opacity-90 ${className ?? ""}`}>
      {/* Mismas medidas que `GrupoDestacado` (app/(tabs)/index.tsx): relleno,
          separaciones, tamaño de título y botón. Si cambia una, va la otra. */}
      <View style={cardShadow} className="overflow-hidden rounded-2xl bg-navy p-5">
        {/* La imagen va dentro de una capa sin relleno: ahí el 100% sí es la
            tarjeta entera. Directo con `CUBRE` no sirve, porque una imagen local
            trae su tamaño propio y se desborda. */}
        <View pointerEvents="none" style={CUBRE}>
          <Image
            source={miniatura ? { uri: miniatura } : FONDO}
            resizeMode="cover"
            style={{ width: "100%", height: "100%" }}
          />
        </View>
        {/* Velo para que el texto blanco se lea. Sobre el fondo propio es apenas
            el necesario (contraste ~5:1 en la zona más clara; el mínimo es 4,5)
            para que la imagen se vea clara. La miniatura de un video puede ser
            cualquier cosa, hasta blanca: ahí va más fuerte. */}
        <View
          pointerEvents="none"
          style={[
            CUBRE,
            {
              experimental_backgroundImage: miniatura
                ? "linear-gradient(90deg, rgba(4,22,46,0.88) 0%, rgba(4,22,46,0.7) 55%, rgba(4,22,46,0.3) 100%)"
                : "linear-gradient(90deg, rgba(4,22,46,0.45) 0%, rgba(4,22,46,0.35) 55%, rgba(4,22,46,0) 100%)",
            },
          ]}
        />
        {!miniatura && <LogoIglesia />}

        <Chip tone="gold">{etiqueta}</Chip>
        <View className="mt-3.5 flex-row items-center gap-1.5">
          <Ionicons name="calendar-outline" size={15} color="#ffffff" />
          {/* Con hora local explícita: una fecha sola se lee como UTC y acá
              caería el día anterior. */}
          <Muted className="capitalize text-white">{formatFechaLarga(`${reunion.fecha}T00:00:00`)}</Muted>
        </View>
        <Title numberOfLines={2} className="mt-1 text-white" style={{ fontSize: 23, lineHeight: 30 }}>
          {reunion.titulo}
        </Title>
        {detalle !== "" && (
          <Body numberOfLines={2} className="mt-0.5 text-white">
            {detalle}
          </Body>
        )}
        <View className="mt-4 flex-row items-center gap-4">
          <Button title="Ver y tomar notas" variant="goldContainer" onPress={abrir} />
          {reunion.pdf_path && (
            <Ionicons name="document-text-outline" size={20} color="#ffffff" accessibilityLabel="Tiene PDF" />
          )}
          {reunion.video_id && (
            <Ionicons name="logo-youtube" size={20} color="#ffffff" accessibilityLabel="Tiene video" />
          )}
        </View>
      </View>
    </Pressable>
  );
}

// El logo blanco, arriba a la derecha. El PNG es un cuadrado de 1024 con el logo
// al medio (634x208 desde 195,408) y mucho aire transparente: la ventana
// recorta justo el logo.
const LOGO_ANCHO = 104;
function LogoIglesia() {
  const escala = LOGO_ANCHO / 634;
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 18, right: 20, width: LOGO_ANCHO, height: 208 * escala, overflow: "hidden" }}
    >
      <Image
        source={LOGO}
        style={{
          position: "absolute",
          left: -195 * escala,
          top: -408 * escala,
          width: 1024 * escala,
          height: 1024 * escala,
        }}
      />
    </View>
  );
}
