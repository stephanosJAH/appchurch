import { useRouter } from "expo-router";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BotonFlotante } from "../components/BotonFlotante";
import { EstadoVacio } from "../components/EstadoVacio";
import { PredicaCard, VideoCard, VideoCardFantasma } from "../components/Predicaciones";
import { Button, Label, Muted, Screen } from "../components/ui";
import { useVideosCanal } from "../lib/queries/contenido";
import { usePredicas, usePuedoPublicarPredicas } from "../lib/queries/predicas";
import { colors } from "../lib/theme";
import { abrirCanal, hayCanal } from "../lib/youtube";

// Aire entre tarjetas. Un solo número para la lista real y para los fantasmas de
// carga: si divergen, al llegar los datos el contenido salta.
const SEPARACION = 20;

// Título de sección con su bajada, fuera de las tarjetas (como Perfil).
function Seccion({ titulo, detalle }: { titulo: string; detalle?: string }) {
  return (
    <View className="mb-3 px-1">
      <Label>{titulo}</Label>
      {detalle ? <Muted className="mt-0.5">{detalle}</Muted> : null}
    </View>
  );
}

// Prédicas cargadas en la app (0046: resumen, PDF, notas) arriba, y debajo el
// feed del canal de YouTube como "más en el canal". Con prédicas cargadas el
// feed deja de ser lo principal, pero se queda: cubre lo que no se cargó.
// El alta de la reunión del domingo es el botón flotante (solo equipo de medios
// y admin: `usePuedoPublicarPredicas`, el permiso real lo corta la RLS).
export default function Contenido() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data: videos = [], isLoading, isError, refrescar, isRefetching } = useVideosCanal();
  const {
    data: predicas = [],
    isError: errorPredicas,
    refetch: refetchPredicas,
  } = usePredicas();
  const { puedoPublicar } = usePuedoPublicarPredicas();

  const encabezado = (
    <View className="mb-1">
      {predicas.length > 0 && (
        <View className="mb-7">
          <Seccion titulo="Prédicas" detalle="Con resumen, PDF y lugar para tus notas." />
          <View style={{ gap: SEPARACION }}>
            {predicas.map((p) => (
              <PredicaCard key={p.id} predica={p} />
            ))}
          </View>
        </View>
      )}
      {/* Si falló la consulta de prédicas, no se muestra como "no hay": se avisa
          y el feed del canal sigue debajo. */}
      {errorPredicas && predicas.length === 0 && (
        <View className="mb-7">
          <EstadoVacio
            icono="cloud-offline-outline"
            titulo="No pudimos cargar las prédicas"
            detalle="Revisá tu conexión y volvé a intentar."
            accion={{ texto: "Reintentar", ejecutar: () => void refetchPredicas() }}
          />
        </View>
      )}
      <Seccion
        titulo={predicas.length > 0 ? "Más en el canal" : "Canal de la iglesia"}
        detalle="Predicaciones y transmisiones. Al tocar una se abre en YouTube."
      />
    </View>
  );

  const pie = hayCanal ? (
    <View className="mt-6 items-center gap-2">
      {/* El RSS de YouTube devuelve solo los últimos 15: el resto del archivo
          histórico está en el canal, no en la app. */}
      <Muted className="text-center text-xs">Mostramos los videos más recientes.</Muted>
      <Button
        title="Ver el canal completo"
        variant="ghost"
        icon="logo-youtube"
        onPress={abrirCanal}
      />
    </View>
  ) : undefined;

  return (
    <Screen>
      <FlatList
        data={isLoading ? [] : videos}
        keyExtractor={(v) => v.id}
        renderItem={({ item }) => <VideoCard video={item} />}
        contentContainerStyle={{
          padding: 16,
          paddingTop: 20,
          // Con botón flotante, aire para que no tape el pie.
          paddingBottom: insets.bottom + (puedoPublicar ? 96 : 32),
          flexGrow: 1,
        }}
        ItemSeparatorComponent={() => <View style={{ height: SEPARACION }} />}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={encabezado}
        ListFooterComponent={videos.length > 0 && !isLoading ? pie : undefined}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching && !isLoading}
            onRefresh={() => {
              void refetchPredicas();
              void refrescar();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          isLoading ? (
            <View style={{ gap: SEPARACION }}>
              {[0, 1, 2].map((i) => (
                <VideoCardFantasma key={i} />
              ))}
            </View>
          ) : !hayCanal ? (
            <EstadoVacio
              icono="videocam-off-outline"
              titulo="Canal no configurado"
              detalle="Todavía no está cargado el canal de YouTube de la iglesia."
            />
          ) : isError ? (
            <EstadoVacio
              icono="cloud-offline-outline"
              titulo="No pudimos cargar los videos"
              detalle="Deslizá hacia abajo para reintentar, o miralos directamente en el canal."
              accion={{ texto: "Ir al canal", ejecutar: abrirCanal }}
            />
          ) : (
            <EstadoVacio
              icono="film-outline"
              titulo="Todavía no hay videos"
              detalle="Cuando se publiquen predicaciones en el canal, van a aparecer acá."
              accion={{ texto: "Ver el canal", ejecutar: abrirCanal }}
            />
          )
        }
      />

      {puedoPublicar && (
        <BotonFlotante
          etiqueta="Nueva reunión del domingo"
          onPress={() => router.push("/predica/editar")}
        />
      )}
    </Screen>
  );
}
