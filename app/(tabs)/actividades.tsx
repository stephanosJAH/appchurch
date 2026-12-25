import { EstadoVacio, ErrorCarga, SinResultados } from "../../components/EstadoVacio";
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
  Card,
  Chip,
  Field,
  Label,
  Muted,
  Screen,
  SkeletonRows,
  Title,
} from "../../components/ui";
import { formatDiasSemana, formatHora, formatRangoFechas, mismoDia, proximaOcurrencia } from "../../lib/date";
import { aTextoPlano } from "../../lib/richText";
import { acuarela, cardShadow, colors, fonts } from "../../lib/theme";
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

// Mismo lenguaje que el detalle (app/actividad/[id].tsx): chips de tipo y
// estado, título serif azul y los datos en filas con icono en círculo dorado
// claro. La lista solo trae eventos vigentes, así que el estado posible es
// "En curso" (empezó y todavía no terminó).

function capitalizar(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function horaDe(iso: string) {
  const d = new Date(iso);
  return formatHora(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
}

function fechaEvento(e: Evento) {
  if (!mismoDia(e.fecha_inicio, e.fecha_fin)) {
    return capitalizar(formatRangoFechas(e.fecha_inicio, e.fecha_fin));
  }
  return capitalizar(
    new Date(e.fecha_inicio).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })
  );
}

function enCurso(e: Evento) {
  return new Date(e.fecha_inicio).getTime() <= Date.now();
}

function FilaDatoEvento({ icono, texto, primero }: {
  icono: keyof typeof Ionicons.glyphMap;
  texto: string;
  primero?: boolean;
}) {
  return (
    <View
      className="flex-row items-center gap-2.5 py-2.5"
      style={primero ? undefined : { borderTopWidth: 1, borderTopColor: colors.hairline }}
    >
      <View className="h-8 w-8 items-center justify-center rounded-full bg-gold-container">
        <Ionicons name={icono} size={16} color={colors.primary} />
      </View>
      <Text
        numberOfLines={2}
        className="flex-1"
        style={{ fontFamily: fonts.sansBold, fontSize: 15, lineHeight: 20, color: colors.primary }}
      >
        {texto}
      </Text>
    </View>
  );
}

function DatosEvento({ e }: { e: Evento }) {
  const unDia = mismoDia(e.fecha_inicio, e.fecha_fin);
  return (
    <View className="mt-3" style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
      <FilaDatoEvento primero icono="calendar-outline" texto={fechaEvento(e)} />
      {unDia ? (
        <FilaDatoEvento icono="time-outline" texto={`${horaDe(e.fecha_inicio)} – ${horaDe(e.fecha_fin)}`} />
      ) : null}
      {e.ubicacion ? <FilaDatoEvento icono="location-outline" texto={e.ubicacion} /> : null}
    </View>
  );
}

function ChipsEvento({ e, proximo }: { e: Evento; proximo?: boolean }) {
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {enCurso(e) ? <Chip tone="success">En curso</Chip> : proximo ? <Chip tone="gold">Próximo</Chip> : <Chip tone="navy">Evento</Chip>}
      {/* El tipo, solo en lo de la iglesia y si no es "general". */}
      {!e.ministerio && e.tipo !== "general" ? (
        <Chip tone={TONE[e.tipo] ?? "neutral"}>{capitalizar(e.tipo)}</Chip>
      ) : null}
    </View>
  );
}

function TituloEvento({ e, grande }: { e: Evento; grande?: boolean }) {
  return (
    <>
      <Text
        numberOfLines={2}
        style={{
          fontFamily: fonts.serifBold,
          fontSize: grande ? 22 : 18,
          lineHeight: grande ? 28 : 23,
          color: colors.primary,
        }}
      >
        {e.titulo}
      </Text>
      <EtiquetaMinisterio ministerio={e.ministerio} audiencia={e.audiencia} className="mt-0.5" />
    </>
  );
}

function EventoRow({ e, onPress }: { e: Evento; onPress: () => void }) {
  const foto = useMiniatura(e.adjunto_url, 16, onPress);
  const conImagen = !!e.adjunto_url && e.adjunto_tipo === "imagen";
  return (
    <Pulsable
      onPress={foto.navegar}
      accessibilityRole="button"
      accessibilityLabel={`${e.titulo}. ${fechaEvento(e)}`}
      accessibilityHint="Abre el detalle del evento"
    >
      <View className="rounded-2xl bg-white p-4" style={cardShadow}>
        <View className="flex-row gap-3.5">
          {conImagen ? (
            <Image
              ref={foto.ref}
              source={{ uri: e.adjunto_url! }}
              style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: colors.surfaceContainerHigh }}
            />
          ) : (
            // Sin flyer, el día del evento en bloque: es lo que se busca con la vista.
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="h-[72px] w-[72px] items-center justify-center rounded-2xl bg-gold-container"
            >
              <Text style={{ fontFamily: fonts.serifBold, fontSize: 26, lineHeight: 30, color: colors.primary }}>
                {new Date(e.fecha_inicio).getDate()}
              </Text>
              <Text
                style={{ fontFamily: fonts.sansBold, fontSize: 11, letterSpacing: 0.8, color: colors.onTertiaryContainer }}
                className="uppercase"
              >
                {new Date(e.fecha_inicio).toLocaleDateString("es-AR", { month: "short" }).replace(".", "")}
              </Text>
            </View>
          )}
          <View className="flex-1">
            <View className="mb-1.5 flex-row items-start justify-between gap-2">
              <ChipsEvento e={e} />
              <Ionicons name="chevron-forward" size={16} color={colors.outline} />
            </View>
            <TituloEvento e={e} />
          </View>
        </View>
        {e.descripcion ? (
          <Muted className="mt-2.5" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>
            {aTextoPlano(e.descripcion)}
          </Muted>
        ) : null}
        {e.adjunto_url && e.adjunto_tipo === "pdf" ? (
          <View className="mt-2 flex-row items-center gap-1.5">
            <Ionicons name="document-text-outline" size={15} color={colors.onSurfaceVariant} />
            <Muted style={{ color: colors.onSurfaceVariant }}>Tiene un PDF adjunto</Muted>
          </View>
        ) : null}
        <DatosEvento e={e} />
      </View>
    </Pulsable>
  );
}

// El primer evento, con el flyer como portada. Comparte chips, título y filas
// con la tarjeta común: solo cambia la jerarquía.
function EventoDestacado({ e, portada }: {
  e: Evento;
  portada: ReturnType<typeof useMiniatura>;
}) {
  const conImagen = !!e.adjunto_url && e.adjunto_tipo === "imagen";
  return (
    <Pulsable
      onPress={portada.navegar}
      accessibilityRole="button"
      accessibilityLabel={`Próximo evento: ${e.titulo}. ${fechaEvento(e)}`}
      accessibilityHint="Abre el detalle del evento"
      className="mb-3"
    >
      <View className="overflow-hidden rounded-2xl bg-white" style={cardShadow}>
        <View className="h-32 justify-end p-4" style={{ backgroundColor: acuarela.medianoche }}>
          {conImagen ? (
            <Image
              ref={portada.ref}
              source={{ uri: e.adjunto_url! }}
              resizeMode="cover"
              style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: 0.6 }}
            />
          ) : (
            <View className="absolute right-4 top-3 opacity-20">
              <Ionicons name="sparkles" size={64} color={colors.tertiaryDim} />
            </View>
          )}
          <ChipsEvento e={e} proximo />
        </View>
        <View className="p-4 pt-3.5">
          <TituloEvento e={e} grande />
          {e.descripcion ? (
            <Muted className="mt-2" numberOfLines={2} style={{ color: colors.onSurfaceVariant }}>
              {aTextoPlano(e.descripcion)}
            </Muted>
          ) : null}
          <DatosEvento e={e} />
        </View>
      </View>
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
        <AppBar sobreAzul sinCampana tabs={TABS} activeTab={tab} onTabChange={setTab} />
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
          ) : actividadesQ.isError && !actividadesQ.data ? (
            <ErrorCarga reintentar={() => void actividadesQ.refetch()} />
          ) : actividadesFiltradas.length === 0 ? (
            t || filtro !== "todo" ? (
              <SinResultados limpiar={() => { setQ(""); setFiltro("todo"); }} />
            ) : (
              <EstadoVacio icono="repeat-outline"
                titulo="Sin actividades semanales"
                detalle="Acá vas a encontrar los encuentros que se repiten cada semana."
                accion={{ texto: "Ver eventos", ejecutar: () => setTab("eventos") }} />
            )
          ) : (
            <View>
              <Label className="mb-2.5">Actividades semanales</Label>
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
            <SkeletonRows count={4} />
          ) : eventosQ.isError && !eventosQ.data ? (
            <ErrorCarga reintentar={() => void eventosQ.refetch()} />
          ) : eventosFiltrados.length === 0 ? (
            t || filtro !== "todo" ? (
              <SinResultados limpiar={() => { setQ(""); setFiltro("todo"); }} />
            ) : (
              <EstadoVacio icono="calendar-outline"
                titulo="Sin eventos próximos"
                detalle="Cuando se publique un evento, vas a ver acá la fecha y el lugar."
                accion={{ texto: "Ver actividades", ejecutar: () => setTab("actividades") }} />
            )
          ) : (
            <View>
              <Label className="mb-2.5">Próximos eventos</Label>

              {/* Destacado (solo sin búsqueda activa) */}
              {destacado && !t && <EventoDestacado e={destacado} portada={portada} />}

              <View className="gap-3">
                {(t ? eventosFiltrados : restoEventos).map((e) => (
                  <EventoRow key={e.id} e={e} onPress={() => irADetalleEvento(e.id)} />
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </Paneles>

      {/* FAB: única forma de dar de alta; crea lo del panel que estás mirando */}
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
