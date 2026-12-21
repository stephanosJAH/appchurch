import { useMiniatura, useImagenDestino } from "./Transiciones";
import { Pulsable } from "./Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { PropsWithChildren } from "react";
import { Image, type ImageSourcePropType, View } from "react-native";
import { fechaLabel } from "../lib/date";
import { colors } from "../lib/theme";
import { Predica } from "../lib/types";
import {
  abrirCanal,
  abrirVideo,
  hayCanal,
  miniaturaDe,
  publicadoLabel,
  subtituloVideo,
  vistasLabel,
  VideoYoutube,
} from "../lib/youtube";
import { useVideosCanal } from "../lib/queries/contenido";
import { usePredicas, usePuedoPublicarPredicas } from "../lib/queries/predicas";
import { Body, Button, Chip, Label, LinkAction, Muted, Skeleton, Title } from "./ui";

// Menos de una semana: se marca como nuevo en la portada.
function esReciente(iso: string): boolean {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && Date.now() - t < 7 * 86_400_000;
}

// Contenedor de las tarjetas con portada: la imagen llega a los bordes laterales
// y al superior. No usa `Card`: su `p-5` de base le gana al `p-0` que se le pase
// (dos clases de padding en el mismo className no garantizan cuál gana) y dejaba
// un marco blanco alrededor de la miniatura — igual que en SaludoCard.
function Marco({ children }: PropsWithChildren) {
  return <View className="overflow-hidden rounded-2xl bg-surface">{children}</View>;
}

/* ============================ Tarjeta ============================ */

// Portada 16:9 + título + predicador + metadatos. Al tocarla, el video abre en
// YouTube (ver `abrirVideo`). La usan tanto el feed como la pantalla de Contenido.
export function VideoCard({ video }: { video: VideoYoutube }) {
  const vistas = vistasLabel(video.vistas);
  const publicado = publicadoLabel(video.publicado);
  const subtitulo = subtituloVideo(video.descripcion);

  return (
    <Pulsable onPress={() => abrirVideo(video.id)} className="active:opacity-90">
      <Marco>
        {/* aspectRatio 16/9 + cover: recorta justo las bandas negras que trae
            `hqdefault` (ver comentario en lib/youtube.ts). El fondo navy tapa
            el hueco mientras la miniatura viaja por la red. */}
        <View style={{ aspectRatio: 16 / 9 }} className="bg-navy">
          <Image
            source={{ uri: video.miniatura }}
            resizeMode="cover"
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View className="absolute inset-0 items-center justify-center">
            <View
              className="items-center justify-center rounded-full"
              style={{ width: 48, height: 48, backgroundColor: "rgba(4,22,46,0.72)" }}
            >
              {/* Empujado 2px a la derecha: el triángulo del ícono pesa a la
                  izquierda y sin el ajuste se ve descentrado en el círculo. */}
              <Ionicons name="play" size={22} color="#ffffff" style={{ marginLeft: 2 }} />
            </View>
          </View>
          {esReciente(video.publicado) && (
            <View className="absolute left-3 top-3">
              <Chip tone="gold">Nuevo</Chip>
            </View>
          )}
        </View>

        <View className="p-4">
          <Title numberOfLines={2} className="text-base leading-snug">
            {video.titulo}
          </Title>
          {subtitulo && (
            <Body numberOfLines={1} className="mt-1 text-[13px]">
              {subtitulo}
            </Body>
          )}
          <View className="mt-1.5 flex-row items-center gap-1.5">
            <Ionicons name="logo-youtube" size={13} color={colors.outline} />
            <Muted className="text-xs">{[publicado, vistas].filter(Boolean).join(" · ")}</Muted>
          </View>
        </View>
      </Marco>
    </Pulsable>
  );
}

/* ============================ Prédica (0046) ============================ */

const PORTADA_SIN_VIDEO: ImageSourcePropType = require("../assets/fondo-logo-centro.jpg");

// Portada 16:9 de una reunión: la miniatura del video o, mientras no hay link,
// la imagen con el logo de la iglesia. `children` va encima (chips, play).
export function PortadaPredica({ videoId, children, origen }: PropsWithChildren<{ videoId: string | null; origen?: React.Ref<React.ComponentRef<typeof Image>> }>) {
  const destino = useImagenDestino(!origen && videoId ? miniaturaDe(videoId) : null, 16);
  const miniatura = videoId ? miniaturaDe(videoId) : null;
  return (
    <View style={{ aspectRatio: 16 / 9 }} className="overflow-hidden bg-navy">
      {/* Ancho y alto explícitos, no solo los cuatro bordes en 0: una imagen
          local trae su tamaño propio (1920x1080) y sin esto se desborda. */}
      <Image
        ref={origen ?? destino} source={miniatura ? { uri: miniatura } : PORTADA_SIN_VIDEO}
        resizeMode="cover"
        style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}
      />
      {children}
    </View>
  );
}

// Misma silueta que `VideoCard`, pero lleva al detalle de la prédica (resumen,
// PDF, notas) en vez de abrir YouTube: el video está a un toque desde ahí.
export function PredicaCard({ predica }: { predica: Predica }) {
  const router = useRouter();
  const foto = useMiniatura(predica.video_id ? miniaturaDe(predica.video_id) : null, 16, () =>
    router.push({ pathname: "/predica/[id]", params: { id: predica.id } }));
  const detalle = [predica.predicador, predica.cita_biblica].filter(Boolean).join(" · ");

  return (
    <Pulsable
      onPress={foto.navegar}
      className="active:opacity-90"
    >
      <Marco>
        <PortadaPredica origen={foto.ref} videoId={predica.video_id}>
          <View className="absolute left-3 top-3 flex-row gap-2">
            {!predica.publicada ? (
              <Chip tone="neutral">Borrador</Chip>
            ) : predica.publicada_en && esReciente(predica.publicada_en) ? (
              <Chip tone="gold">Nuevo</Chip>
            ) : null}
          </View>
        </PortadaPredica>

        <View className="p-4">
          <Title numberOfLines={2} className="text-base leading-snug">
            {predica.titulo}
          </Title>
          {detalle !== "" && (
            <Body numberOfLines={1} className="mt-1 text-[13px]">
              {detalle}
            </Body>
          )}
          <View className="mt-1.5 flex-row items-center gap-1.5">
            <Ionicons name="calendar-outline" size={13} color={colors.outline} />
            <Muted className="text-xs">{fechaLabel(predica.fecha)}</Muted>
            {predica.pdf_path && (
              <>
                <Muted className="text-xs">·</Muted>
                <Ionicons name="document-text-outline" size={13} color={colors.outline} />
                <Muted className="text-xs">Resumen en PDF</Muted>
              </>
            )}
          </View>
        </View>
      </Marco>
    </Pulsable>
  );
}

export function VideoCardFantasma() {
  return (
    <Marco>
      <View style={{ aspectRatio: 16 / 9 }}>
        <Skeleton width="100%" height="100%" radius={0} />
      </View>
      <View className="p-4">
        <Skeleton width="90%" height={15} />
        <Skeleton width="60%" height={12} style={{ marginTop: 9 }} />
        <Skeleton width="45%" height={11} style={{ marginTop: 9 }} />
      </View>
    </Marco>
  );
}

// Reemplazo de la tarjeta cuando el feed de YouTube no dio nada — falle la red,
// venga vacío o no haya canal configurado. Mantiene la misma silueta (portada
// 16:9 + texto) para que la sección ocupe siempre el mismo lugar en el feed.
//
// No distingue el motivo a propósito: para quien mira el feed, "no cargó" y "no
// hay nada" se resuelven igual — yendo al canal. Un mensaje de error sin salida
// deja la tarjeta muerta en pantalla.
function TarjetaSinVideo() {
  return (
    <Marco>
      <View style={{ aspectRatio: 16 / 9 }} className="items-center justify-center bg-navy">
        <View className="absolute right-4 top-4 opacity-20">
          <Ionicons name="videocam" size={64} color={colors.tertiaryDim} />
        </View>
        <Ionicons name="logo-youtube" size={36} color={colors.inversePrimary} />
      </View>
      <View className="p-4">
        <Title className="text-base leading-snug">Predicaciones en YouTube</Title>
        <Body className="mt-1 text-[13px]">
          Mirá los mensajes en el canal de la iglesia.
        </Body>
        {hayCanal && (
          <View className="mt-3.5">
            <Button title="Ir al canal" icon="logo-youtube" size="sm" onPress={abrirCanal} />
          </View>
        )}
      </View>
    </Marco>
  );
}

/* ============================ Sección del feed ============================ */

// La predicación más reciente en el panel "Inicio", con acceso al resto en
// /contenido. Una sola tarjeta a propósito: el feed es un vistazo, no un archivo.
//
// La sección se muestra SIEMPRE, tenga o no datos: es un punto fijo del feed, y
// una tarjeta que aparece y desaparece según cómo venga un servicio de terceros
// mueve todo lo que tiene debajo. Cuando el feed falla o viene vacío se dibuja
// `TarjetaSinVideo` con la misma silueta y una salida hacia el canal.
//
// Es solo el canal de YouTube. La reunión que carga el equipo de medios (PDF,
// notas) tiene su propia tarjeta arriba del feed: components/ReunionDestacada.tsx.
export function UltimaPredicacion({ className }: { className?: string }) {
  const router = useRouter();
  const { data: videos = [], isLoading } = useVideosCanal();
  const { data: predicas = [] } = usePredicas();
  // El equipo de medios entra a cargar por "Ver todas": tiene que estar aunque
  // todavía no haya nada que ver.
  const { puedoPublicar } = usePuedoPublicarPredicas();

  const encabezado = (
    <View className="mb-2 flex-row items-end justify-between">
      <Label>Última predicación</Label>
      {(videos.length > 0 || predicas.length > 0 || puedoPublicar) && (
        <LinkAction title="Ver todas" onPress={() => router.push("/contenido")} />
      )}
    </View>
  );

  // Cualquier camino que no termine en un video muestra la misma tarjeta con el
  // botón al canal (ver TarjetaSinVideo).
  const tarjeta = isLoading ? (
    <VideoCardFantasma />
  ) : videos.length > 0 ? (
    <VideoCard video={videos[0]} />
  ) : (
    <TarjetaSinVideo />
  );

  return (
    <View className={className}>
      {encabezado}
      {tarjeta}
    </View>
  );
}
