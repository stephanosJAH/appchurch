import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, StyleProp, Text, View, ViewStyle } from "react-native";
import { TIPOS_ANUNCIO } from "../lib/anuncios";
import { formatFechaCorta } from "../lib/date";
import { useActividadesDeMinisterio } from "../lib/queries/actividades";
import { useAnunciosConVencidos, useBorrarAnuncio } from "../lib/queries/anuncios";
import { useEventosDeMinisterio } from "../lib/queries/eventos";
import { colors, fonts } from "../lib/theme";
import { Fila, FilaActividad, FilaEvento } from "./AgendaMinisterio";
import { Button, Card, Label, Muted } from "./ui";

// Solapa "Publicaciones" del detalle de un ministerio: lo que el ministerio
// le publica a la gente —anuncios, actividades semanales y eventos— en un solo
// lugar para gestionarlo. Solo la ve quien gestiona (admin o CUALQUIER líder):
// la pantalla la esconde, y la RLS (`anun_write`, `gestiona_agenda_de`, 0044)
// es la que corta de verdad.
//
// A diferencia de la Agenda de Inicio, acá aparecen también las actividades
// dadas de baja, los eventos ya terminados y los anuncios vencidos, que es lo
// que hace falta para reactivar, corregir o limpiar. Con el ministerio dado de
// baja no se ofrecen altas: la base ya no deja escribir a sus líderes (0043).

const entrada = FadeIn.duration(180);
const salida = FadeOut.duration(120);
const reordenar = LinearTransition.duration(200);

export function PublicacionesMinisterio({
  ministerioId,
  ministerioNombre,
  activo,
  tarjeta,
}: {
  ministerioId: string;
  ministerioNombre: string;
  activo: boolean;
  tarjeta?: StyleProp<ViewStyle>;
}) {
  const router = useRouter();
  const { data: anunciosTodos = [] } = useAnunciosConVencidos();
  const { data: actividades = [] } = useActividadesDeMinisterio(ministerioId);
  const { data: eventos = [] } = useEventosDeMinisterio(ministerioId, { incluirPasados: true });
  const borrarAnuncio = useBorrarAnuncio();

  const anuncios = anunciosTodos.filter((a) => a.ministerio_id === ministerioId);
  const hoy = new Date().toISOString().slice(0, 10);

  // Primero lo que sigue en pie; lo vencido/terminado/inactivo, al final.
  const actividadesOrden = [...actividades].sort((a, b) => Number(b.activa) - Number(a.activa));
  const ahora = Date.now();
  const proximos = eventos.filter((e) => new Date(e.fecha_fin).getTime() >= ahora).reverse();
  const pasados = eventos.filter((e) => new Date(e.fecha_fin).getTime() < ahora);

  const abrirAnuncio = (id: string, titulo: string, vencido: boolean) => {
    // El listado de anuncios muestra solo los vigentes: un vencido se borra
    // desde acá.
    if (vencido) {
      Alert.alert("Anuncio vencido", `«${titulo}» ya no se muestra en el feed. ¿Borrarlo?`, [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Borrar",
          style: "destructive",
          onPress: () =>
            borrarAnuncio.mutate(id, {
              onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo borrar el anuncio."),
            }),
        },
      ]);
      return;
    }
    router.push({
      pathname: "/anuncios",
      params: { filtro: ministerioId, filtroNombre: ministerioNombre },
    });
  };

  return (
    <View>
      {activo ? (
        <View className="mt-5 flex-row gap-2">
          <View className="flex-1">
            <Button
              title="Anuncio"
              icon="megaphone-outline"
              variant="outline"
              size="sm"
              onPress={() => router.push({ pathname: "/anuncios", params: { ministerioId } })}
            />
          </View>
          <View className="flex-1">
            <Button
              title="Actividad"
              icon="repeat"
              variant="outline"
              size="sm"
              onPress={() =>
                router.push({ pathname: "/actividad-semanal/editar", params: { ministerioId } })
              }
            />
          </View>
          <View className="flex-1">
            <Button
              title="Evento"
              icon="calendar-outline"
              variant="outline"
              size="sm"
              onPress={() => router.push({ pathname: "/actividad/editar", params: { ministerioId } })}
            />
          </View>
        </View>
      ) : (
        <Card className="mt-5" style={tarjeta}>
          <Muted>El ministerio está dado de baja: no se pueden publicar cosas nuevas.</Muted>
        </Card>
      )}

      {/* ----- Anuncios ----- */}
      <Seccion titulo="Anuncios" cantidad={anuncios.length} />
      {anuncios.length === 0 ? (
        <Vacio tarjeta={tarjeta}>Sin anuncios. Les llegan a los integrantes del ministerio.</Vacio>
      ) : (
        <Card style={tarjeta} className="py-1">
          {anuncios.map((a, i) => {
            const tipo = TIPOS_ANUNCIO[a.tipo] ?? TIPOS_ANUNCIO.informacion;
            const vencido = !!a.vence_el && a.vence_el < hoy;
            return (
              <Animated.View key={a.id} entering={entrada} exiting={salida} layout={reordenar}>
                <Fila
                  icono={tipo.iconoLinea}
                  tinta={tipo.tinta}
                  titulo={a.titulo}
                  detalle={
                    `${tipo.etiqueta} · ${formatFechaCorta(a.created_at)}` +
                    (a.vence_el && !vencido ? ` · vence ${formatFechaCorta(a.vence_el)}` : "")
                  }
                  soloIntegrantes={a.audiencia === "lideres"}
                  chip={vencido ? "Vencido" : a.fijado ? "Fijado" : undefined}
                  separador={i > 0}
                  onPress={() => abrirAnuncio(a.id, a.titulo, vencido)}
                  accion={vencido ? "trash-outline" : "create-outline"}
                />
              </Animated.View>
            );
          })}
        </Card>
      )}

      {/* ----- Actividades semanales ----- */}
      <Seccion titulo="Actividades semanales" cantidad={actividades.length} />
      {actividades.length === 0 ? (
        <Vacio tarjeta={tarjeta}>Sin actividades. Lo que se repite todas las semanas va acá.</Vacio>
      ) : (
        <Card style={tarjeta} className="py-1">
          {actividadesOrden.map((a, i) => (
            <Animated.View key={a.id} entering={entrada} exiting={salida} layout={reordenar}>
              <FilaActividad
                a={a}
                separador={i > 0}
                icono="create-outline"
                onPress={() =>
                  router.push({ pathname: "/actividad-semanal/editar", params: { id: a.id } })
                }
              />
            </Animated.View>
          ))}
        </Card>
      )}

      {/* ----- Eventos ----- */}
      <Seccion titulo="Eventos" cantidad={eventos.length} />
      {eventos.length === 0 ? (
        <Vacio tarjeta={tarjeta}>Sin eventos. Lo que pasa una sola vez, con fecha, va acá.</Vacio>
      ) : (
        <Card style={tarjeta} className="py-1">
          {[...proximos, ...pasados].map((e, i) => (
            <Animated.View key={e.id} entering={entrada} exiting={salida} layout={reordenar}>
              <FilaEvento
                e={e}
                separador={i > 0}
                icono="create-outline"
                onPress={() => router.push({ pathname: "/actividad/editar", params: { id: e.id } })}
              />
            </Animated.View>
          ))}
        </Card>
      )}

      <Muted className="mt-4 px-1">
        <Ionicons name="lock-closed-outline" size={12} color={colors.outline} />
        <Text style={{ fontFamily: fonts.sans }}>
          {" "}= solo lo ven los integrantes (o, en anuncios, solo los líderes).
        </Text>
      </Muted>
    </View>
  );
}

function Seccion({ titulo, cantidad }: { titulo: string; cantidad: number }) {
  return (
    <View className="mb-2 mt-6 px-1">
      <Label>
        {titulo} · {cantidad}
      </Label>
    </View>
  );
}

function Vacio({ children, tarjeta }: { children: string; tarjeta?: StyleProp<ViewStyle> }) {
  return (
    <Card style={tarjeta}>
      <Muted>{children}</Muted>
    </Card>
  );
}
