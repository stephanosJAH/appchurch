import { useMiniatura } from "../../components/Transiciones";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useIsFocused, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Image,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { AppBar, TabDef } from "../../components/AppBar";
import { Paneles } from "../../components/Paneles";
import { EtiquetaMinisterio, useAlcancesAgenda } from "../../components/SelectorAlcance";
import {
  Body,
  Card,
  Chip,
  Field,
  Label,
  LinkAction,
  Muted,
  Screen,
  Title,
} from "../../components/ui";
import { formatDiasSemana, formatFechaLarga, formatHora, formatRangoFechas, mismoDia, proximaOcurrencia } from "../../lib/date";
import { aTextoPlano } from "../../lib/richText";
import { acuarela, colors, fonts } from "../../lib/theme";
import { Actividad, Evento } from "../../lib/types";
import { useActividadesActivas } from "../../lib/queries/actividades";
import { useEventosVigentes } from "../../lib/queries/eventos";

const TONE: Record<string, "navy" | "gold" | "neutral" | "danger"> = {
  general: "navy",
  discipulado: "gold",
  especial: "danger",
  otro: "neutral",
};

// Las dos secciones son cosas distintas del dominio —la actividad se repite
// todas las semanas, el evento pasa una vez y tiene fecha—, así que cada una
// tiene su panel en vez de convivir en una sola lista.
type SeccionTab = "actividades" | "eventos";
const TABS: readonly TabDef<SeccionTab>[] = [
  { key: "actividades", label: "Actividades" },
  { key: "eventos", label: "Eventos" },
];

function fechaHora(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("es-AR", { weekday: "short", day: "2-digit", month: "short" })} · ${formatHora(
    d.toTimeString().slice(0, 5)
  )}`;
}

/* ============================ Card de actividad semanal ============================ */

function ActividadRow({ a, onPress }: { a: Actividad; onPress: () => void }) {
  const horario = `${formatHora(a.hora_inicio)}${a.hora_fin ? ` – ${formatHora(a.hora_fin)}` : ""}`;
  const foto = useMiniatura(a.adjunto_url, 10, onPress);
  return (
    <Pulsable onPress={foto.navegar} className="active:opacity-80">
      <Card>
        <View className="flex-row gap-3">
          {a.adjunto_url && a.adjunto_tipo === "imagen" ? (
            <Image ref={foto.ref} source={{ uri: a.adjunto_url }} style={{ width: 60, height: 60, borderRadius: 10 }} />
          ) : (
            <View className="h-[60px] w-[60px] items-center justify-center rounded-[10px] bg-surface-mid">
              <Ionicons name="repeat" size={24} color={colors.success} />
            </View>
          )}
          <View className="flex-1">
            <View className="mb-1 flex-row items-start justify-between">
              <Chip tone="success">Semanal</Chip>
              <Ionicons name="chevron-forward" size={16} color={colors.outline} />
            </View>
            <Title numberOfLines={2}>{a.titulo}</Title>
            <EtiquetaMinisterio ministerio={a.ministerio} audiencia={a.audiencia} className="mt-1" />
          </View>
        </View>
        <View className="mt-2 flex-row items-center gap-1.5">
          <Ionicons name="time-outline" size={14} color={colors.outline} />
          <Muted>
            {formatDiasSemana(a.dias_semana)} · {horario}
          </Muted>
        </View>
        {a.ubicacion ? (
          <View className="mt-3 flex-row items-center gap-1 border-t border-black/5 pt-3">
            <Ionicons name="location-outline" size={15} color={colors.outline} />
            <Muted>{a.ubicacion}</Muted>
          </View>
        ) : null}
      </Card>
    </Pulsable>
  );
}

/* ============================ Card de evento único ============================ */

function EventoRow({ e, onPress }: { e: Evento; onPress: () => void }) {
  const foto = useMiniatura(e.adjunto_url, 10, onPress);
  return (
    <Pulsable onPress={foto.navegar} className="active:opacity-80">
      <Card>
        <View className="flex-row gap-3">
          {e.adjunto_url && e.adjunto_tipo === "imagen" ? (
            <Image ref={foto.ref} source={{ uri: e.adjunto_url }} style={{ width: 60, height: 60, borderRadius: 10 }} />
          ) : e.adjunto_url ? (
            <View className="h-[60px] w-[60px] items-center justify-center rounded-[10px] bg-surface-mid">
              <Ionicons name="document-text-outline" size={24} color={colors.primaryContainer} />
            </View>
          ) : null}
          <View className="flex-1">
            <View className="mb-1 flex-row items-start justify-between">
              {/* El alcance siempre; el tipo, solo en lo de la iglesia y si no es "general". */}
              <EtiquetaMinisterio ministerio={e.ministerio} audiencia={e.audiencia} className="flex-1" />
              {!e.ministerio && e.tipo !== "general" ? (
                <Chip tone={TONE[e.tipo] ?? "neutral"}>{e.tipo}</Chip>
              ) : null}
              <Ionicons name="chevron-forward" size={16} color={colors.outline} />
            </View>
            <Title numberOfLines={2}>{e.titulo}</Title>
          </View>
        </View>
        <View className="mt-2 flex-row items-center gap-1.5">
          <Ionicons name="time-outline" size={14} color={colors.outline} />
          <Muted>
            {mismoDia(e.fecha_inicio, e.fecha_fin)
              ? formatFechaLarga(e.fecha_inicio)
              : formatRangoFechas(e.fecha_inicio, e.fecha_fin)}
          </Muted>
        </View>
        {e.descripcion ? (
          <Body className="mt-2" numberOfLines={2}>
            {aTextoPlano(e.descripcion)}
          </Body>
        ) : null}
        {e.ubicacion ? (
          <View className="mt-3 flex-row items-center gap-1 border-t border-black/5 pt-3">
            <Ionicons name="location-outline" size={15} color={colors.outline} />
            <Muted>{e.ubicacion}</Muted>
          </View>
        ) : null}
      </Card>
    </Pulsable>
  );
}

/* ============================ Filtro por ministerio ============================ */

// "Todo / Iglesia / <ministerio>…": solo los ministerios que tienen algo en la
// lista, así no se ofrece un filtro que daría vacío. Se dibuja solo si hay al
// menos uno.
type FiltroAgenda = "todo" | "iglesia" | string;

function FiltroMinisterio({
  opciones,
  valor,
  onCambiar,
}: {
  opciones: { id: string; nombre: string }[];
  valor: FiltroAgenda;
  onCambiar: (v: FiltroAgenda) => void;
}) {
  if (!opciones.length) return null;
  const items = [
    { id: "todo", nombre: "Todo" },
    { id: "iglesia", nombre: "Iglesia" },
    ...opciones,
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="-mx-4 mb-4"
      contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
    >
      {items.map((it) => {
        const on = valor === it.id;
        return (
          <Pulsable
            key={it.id}
            onPress={() => onCambiar(it.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            className={`rounded-full px-3.5 py-1.5 active:opacity-80 ${on ? "bg-navy" : "bg-surface-mid"}`}
          >
            <Text
              style={{ fontFamily: fonts.sansSemibold }}
              className={`text-sm ${on ? "text-white" : "text-ink-variant"}`}
            >
              {it.nombre}
            </Text>
          </Pulsable>
        );
      })}
    </ScrollView>
  );
}

function pasaFiltro(ministerioId: string | null, filtro: FiltroAgenda): boolean {
  if (filtro === "todo") return true;
  if (filtro === "iglesia") return !ministerioId;
  return ministerioId === filtro;
}

export default function Actividades() {
  const router = useRouter();
  const enFoco = useIsFocused();
  // Publican el admin y los líderes de ministerio (que pueden ser `miembro`):
  // el gate es `useAlcancesAgenda`, no el rol (0044).
  const { puedePublicar } = useAlcancesAgenda();
  const eventosQ = useEventosVigentes();
  const actividadesQ = useActividadesActivas();
  const eventos = eventosQ.data ?? [];
  const actividades = actividadesQ.data ?? [];
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<FiltroAgenda>("todo");

  // Ministerios que aparecen en alguna de las dos listas, para el filtro.
  const ministeriosEnLista = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const x of [...actividades, ...eventos]) {
      if (x.ministerio) mapa.set(x.ministerio.id, x.ministerio.nombre);
    }
    return [...mapa].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [actividades, eventos]);

  // Selector de header "Actividades"/"Eventos", igual que el Inicio/Nosotros
  // del feed: el panel se corre a la vista con el tap o con el desliz, no se
  // navega a otra pantalla.
  const [tab, setTab] = useState<SeccionTab>("actividades");
  const onIndexChange = useCallback(
    (i: number) => setTab(i === 0 ? "actividades" : "eventos"),
    []
  );

  const t = q.trim().toLowerCase();
  // La descripción guarda marcas de formato: se busca sobre el texto ya limpio,
  // si no "**oración**" no aparecería buscando "oración".
  const matches = (titulo: string, desc: string | null) =>
    !t || titulo.toLowerCase().includes(t) || aTextoPlano(desc).toLowerCase().includes(t);

  const eventosFiltrados = useMemo(() => {
    // El feed muestra solo eventos generales, no las reuniones de discipulado.
    return eventos
      .filter((e) => e.tipo !== "discipulado" && !e.discipulado_id)
      .filter((e) => pasaFiltro(e.ministerio_id, filtro))
      .filter((e) => matches(e.titulo, e.descripcion));
  }, [eventos, t, filtro]);

  const actividadesFiltradas = useMemo(() => {
    return actividades
      .filter((a) => pasaFiltro(a.ministerio_id, filtro))
      .filter((a) => matches(a.titulo, a.descripcion))
      .sort((a, b) => {
        // Orden por próxima ocurrencia y, a igualdad de día, por hora de inicio.
        const pa = proximaOcurrencia(a.dias_semana)?.getTime() ?? 0;
        const pb = proximaOcurrencia(b.dias_semana)?.getTime() ?? 0;
        return pa - pb || a.hora_inicio.localeCompare(b.hora_inicio);
      });
  }, [actividades, t, filtro]);

  const [destacado, ...restoEventos] = eventosFiltrados;
  const portada = useMiniatura(destacado?.adjunto_url, 16, () => irADetalleEvento(destacado.id));
  const onRefresh = () => {
    eventosQ.refetch();
    actividadesQ.refetch();
  };

  const irADetalleEvento = (id: string) =>
    router.push({ pathname: "/actividad/[id]", params: { id } });

  return (
    <Screen>
      {enFoco && <StatusBar style="light" />}
      <View style={{ backgroundColor: acuarela.medianoche }}>
        <AppBar sobreAzul tabs={TABS} activeTab={tab} onTabChange={setTab} />
      </View>
      <View className="px-4 pt-3">
        <View
          pointerEvents="none"
          style={{
            position: "absolute", top: 0, left: 0, right: 0, height: "50%",
            backgroundColor: acuarela.medianoche,
          }}
        />
        <Field
          icon="search-outline"
          placeholder="Buscar por nombre o descripción"
          value={q}
          onChangeText={setQ}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>

      <Paneles index={tab === "actividades" ? 0 : 1} onIndexChange={onIndexChange}>
        {/* ===== Panel "Actividades": lo que se repite todas las semanas ===== */}
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl refreshing={actividadesQ.isRefetching} onRefresh={onRefresh} />
          }
        >
          <FiltroMinisterio opciones={ministeriosEnLista} valor={filtro} onCambiar={setFiltro} />

          {actividadesQ.isLoading ? (
            <Muted>Cargando…</Muted>
          ) : actividadesFiltradas.length === 0 ? (
            <Card>
              <Muted>
                {t || filtro !== "todo"
                  ? "No hay actividades que coincidan con tu búsqueda."
                  : "No hay actividades semanales."}
              </Muted>
            </Card>
          ) : (
            <View>
              <View className="mb-2.5 flex-row items-center justify-between">
                <Label>Actividades semanales</Label>
                {puedePublicar && !t ? (
                  <LinkAction title="+ Nueva" onPress={() => router.push("/actividad-semanal/editar")} />
                ) : null}
              </View>
              <View className="gap-3">
                {actividadesFiltradas.map((a) => (
                  <ActividadRow
                    key={a.id}
                    a={a}
                    onPress={() => router.push({ pathname: "/actividad-semanal/[id]", params: { id: a.id } })}
                  />
                ))}
              </View>
            </View>
          )}

          {puedePublicar && !t && (
            <Pulsable onPress={() => router.push("/actividad-semanal/editar")} className="mt-4 active:opacity-70">
              <View className="items-center justify-center rounded-2xl border border-dashed border-navy/30 bg-surface/40 px-2 py-6">
                <Ionicons name="repeat-outline" size={24} color={colors.success} />
                <Title className="mt-1 text-center text-base">Nueva actividad</Title>
                <Muted className="text-center">Semanal, día fijo</Muted>
              </View>
            </Pulsable>
          )}
        </ScrollView>

        {/* ===== Panel "Eventos": los únicos, con fecha ===== */}
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 96 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl refreshing={eventosQ.isRefetching} onRefresh={onRefresh} />
          }
        >
          <FiltroMinisterio opciones={ministeriosEnLista} valor={filtro} onCambiar={setFiltro} />

          {eventosQ.isLoading ? (
            <Muted>Cargando…</Muted>
          ) : eventosFiltrados.length === 0 ? (
            <Card>
              <Muted>
                {t || filtro !== "todo"
                  ? "No hay eventos que coincidan con tu búsqueda."
                  : "No hay eventos vigentes."}
              </Muted>
            </Card>
          ) : (
            <View>
              <Label className="mb-2.5">Próximos eventos</Label>

              {/* Destacado (solo sin búsqueda activa) */}
              {destacado && !t && (
                <Pulsable onPress={portada.navegar} className="active:opacity-90">
                  <Card className="mb-3 overflow-hidden p-0">
                    <View className="h-28 justify-end bg-navy p-4">
                      {destacado.adjunto_url && destacado.adjunto_tipo === "imagen" ? (
                        <Image
                          ref={portada.ref} source={{ uri: destacado.adjunto_url }}
                          resizeMode="cover"
                          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.55 }}
                        />
                      ) : (
                        <View className="absolute right-4 top-3 opacity-20">
                          <Ionicons name="sparkles" size={64} color={colors.tertiaryDim} />
                        </View>
                      )}
                      <Chip tone="gold">Próximo</Chip>
                    </View>
                    <View className="p-5">
                      <View className="mb-2 flex-row items-center gap-1.5">
                        <Ionicons name="calendar-outline" size={15} color={colors.tertiary} />
                        <Muted className="uppercase text-gold">
                          {mismoDia(destacado.fecha_inicio, destacado.fecha_fin)
                            ? fechaHora(destacado.fecha_inicio)
                            : formatRangoFechas(destacado.fecha_inicio, destacado.fecha_fin)}
                        </Muted>
                      </View>
                      <Title numberOfLines={2} className="text-xl">
                        {destacado.titulo}
                      </Title>
                      {destacado.descripcion ? (
                        <Body className="mt-1" numberOfLines={2}>
                          {aTextoPlano(destacado.descripcion)}
                        </Body>
                      ) : null}
                      <View className="mt-4 flex-row items-center justify-between">
                        {destacado.ubicacion ? (
                          <View className="flex-row items-center gap-1">
                            <Ionicons name="location-outline" size={15} color={colors.outline} />
                            <Muted>{destacado.ubicacion}</Muted>
                          </View>
                        ) : (
                          <View />
                        )}
                        <LinkAction title="Detalles" onPress={portada.navegar} />
                      </View>
                    </View>
                  </Card>
                </Pulsable>
              )}

              <View className="gap-3">
                {(t ? eventosFiltrados : restoEventos).map((e) => (
                  <EventoRow key={e.id} e={e} onPress={() => irADetalleEvento(e.id)} />
                ))}
              </View>
            </View>
          )}

          {puedePublicar && !t && (
            <Pulsable onPress={() => router.push("/actividad/editar")} className="mt-4 active:opacity-70">
              <View className="items-center justify-center rounded-2xl border border-dashed border-navy/30 bg-surface/40 px-2 py-6">
                <Ionicons name="calendar-outline" size={24} color={colors.primaryContainer} />
                <Title className="mt-1 text-center text-base">Nuevo evento</Title>
                <Muted className="text-center">Único, con fecha</Muted>
              </View>
            </Pulsable>
          )}
        </ScrollView>
      </Paneles>

      {/* FAB: da de alta lo del panel que estás mirando */}
      {puedePublicar && (
        <Pulsable
          onPress={() => router.push(tab === "actividades" ? "/actividad-semanal/editar" : "/actividad/editar")}
          style={{
            shadowColor: "#04162e",
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.25,
            shadowRadius: 10,
            elevation: 6,
          }}
          className="absolute bottom-5 right-5 h-14 w-14 items-center justify-center rounded-full bg-navy active:opacity-90"
        >
          <Ionicons name="add" size={28} color="#fff" />
        </Pulsable>
      )}
    </Screen>
  );
}
