import { EstadoVacio, ErrorCarga } from "../../components/EstadoVacio";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn, FadeInLeft, FadeInRight, LinearTransition, ReduceMotion, interpolateColor,
  useAnimatedStyle, useReducedMotion,
} from "react-native-reanimated";
import { Pulsable, pulsoSeleccion, useSeleccionAnimada } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useRouter } from "expo-router";
import { Children, isValidElement, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { EtiquetaMinisterio } from "../../components/SelectorAlcance";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { CumpleRow } from "../../components/Cumples";
import { Body, Card, Chip, Label, Muted, Screen, Title } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import {
  addDays,
  addMonths,
  diasHastaCumple,
  endOfMonth,
  esCumpleEn,
  fechaEnRango,
  formatHora,
  formatMesAnio,
  monthMatrix,
  startOfMonth,
  startOfWeek,
  toISODate,
} from "../../lib/date";
import { enPausaEl } from "../../lib/pausa";
import { acuarela, cardShadow, colors, fonts } from "../../lib/theme";
import { DIAS_SEMANA, DirectorioEntry } from "../../lib/types";
import { useActividadesActivas } from "../../lib/queries/actividades";
import { useDirectorio } from "../../lib/queries/directorio";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { useEventosCalendario } from "../../lib/queries/eventos";
import { useReunionesMes, useReunionesSemana } from "../../lib/queries/reuniones";

const movimiento = LinearTransition.duration(200).reduceMotion(ReduceMotion.System);
const aparecer = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const avanzar = FadeInRight.duration(220).reduceMotion(ReduceMotion.System);
const retroceder = FadeInLeft.duration(220).reduceMotion(ReduceMotion.System);

function rango(d: Date) {
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "short" });
}

function tituloPeriodo(vista: Vista, fecha: Date) {
  if (vista === "mes") {
    const mes = formatMesAnio(fecha);
    return mes.charAt(0).toUpperCase() + mes.slice(1);
  }
  const lunes = startOfWeek(fecha);
  const domingo = addDays(lunes, 6);
  if (lunes.getMonth() !== domingo.getMonth()) return rango(lunes) + " – " + rango(domingo);
  const mes = lunes.toLocaleDateString("es-AR", { month: "long" });
  return lunes.getDate() + " – " + domingo.getDate() + " de " + mes;
}

function pasoDelGesto(distancia: number, velocidad: number) {
  if (Math.abs(distancia) >= 48 || (Math.abs(distancia) >= 22 && Math.abs(velocidad) >= 500)) {
    return distancia < 0 ? 1 : -1;
  }
  return 0;
}

function moverFecha(fecha: Date, vista: Vista, paso: number) {
  if (vista === "semana") return addDays(fecha, paso * 7);
  const mes = addMonths(fecha, paso);
  mes.setDate(Math.min(fecha.getDate(), endOfMonth(mes).getDate()));
  return mes;
}

const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0]; // lunes..domingo

type Vista = "semana" | "mes";

type Categoria = "discipulado" | "evento" | "actividad" | "cumple";

// Colores alineados con los puntos del calendario y la leyenda.
const CATEGORIAS: { key: Categoria; label: string; color: string }[] = [
  { key: "discipulado", label: "Discipulados", color: colors.primary },
  { key: "evento", label: "Eventos", color: colors.tertiary },
  { key: "actividad", label: "Actividades", color: colors.success },
  { key: "cumple", label: "Cumpleaños", color: colors.cumple },
];

type Consulta = { isPending: boolean; isError: boolean; refetch: () => unknown };
type RenderVacio = (reuniones: Consulta, siguiente?: Date) => ReactNode;

export default function Calendario() {
  const enFoco = useIsFocused();
  const insets = useSafeAreaInsets();
  const [fecha, setFecha] = useState(() => new Date());
  const { isAdmin } = useAuth();
  const [vista, setVista] = useState<Vista>("semana");
  const [direccion, setDireccion] = useState(0);
  const reducido = useReducedMotion();
  const cambiarPeriodo = useCallback((paso: number) => {
    setDireccion(paso);
    setFecha(actual => moverFecha(actual, vista, paso));
  }, [vista]);

  // Solo capturar gestos claramente horizontales. El scroll vertical sigue siendo nativo.
  const deslizar = useMemo(() => Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-18, 18])
    .failOffsetY([-12, 12])
    .runOnJS(true)
    .onEnd(({ translationX, velocityX }, completado) => {
      if (!completado) return;
      const paso = pasoDelGesto(translationX, velocityX);
      if (paso) cambiarPeriodo(paso);
    }), [cambiarPeriodo]);

  const [filtros, setFiltros] = useState<Set<Categoria>>(() => new Set(CATEGORIAS.map((c) => c.key)));

  // Las pestañas quedan montadas: al volver, descartamos el período explorado.
  useEffect(() => {
    if (!enFoco) return;
    let timer: ReturnType<typeof setTimeout>;
    const volverAHoy = () => {
      clearTimeout(timer);
      const ahora = new Date();
      setDireccion(0);
      setFecha(ahora);
      const medianoche = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
      timer = setTimeout(volverAHoy, medianoche.getTime() - ahora.getTime());
    };
    volverAHoy();
    const sub = AppState.addEventListener("change", estado => {
      if (estado === "active") volverAHoy();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [enFoco]);

  const toggleFiltro = (c: Categoria) =>
    setFiltros((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const discipuladosQ = useDiscipulados();
  const discipulados = discipuladosQ.data ?? [];
  const inicio = startOfWeek(vista === "semana" ? fecha : startOfMonth(fecha));
  const fin = vista === "semana" ? addDays(inicio, 7) : addDays(startOfWeek(endOfMonth(fecha)), 7);
  const eventosQ = useEventosCalendario(inicio.toISOString(), fin.toISOString());
  const eventos = eventosQ.data ?? [];
  const actividadesQ = useActividadesActivas();
  const actividades = actividadesQ.data ?? [];

  // Cumpleaños de toda la congregación (directorio, visible a todo miembro activo).
  const miembrosQ = useDirectorio();
  const miembros = miembrosQ.data ?? [];

  const renderVacio: RenderVacio = (reuniones, siguiente) => {
    const todas = { texto: "Mostrar todas las categorías", ejecutar: () => setFiltros(new Set(CATEGORIAS.map(c => c.key))) };
    if (!filtros.size) {
      return <EstadoVacio icono="options-outline" titulo="Elegí qué querés ver"
        detalle="Activá una categoría para consultar la agenda." accion={todas} />;
    }
    const consultas: Consulta[] = [];
    if (filtros.has("discipulado")) consultas.push(discipuladosQ, reuniones);
    if (filtros.has("evento")) consultas.push(eventosQ);
    if (filtros.has("actividad")) consultas.push(actividadesQ);
    if (filtros.has("cumple")) consultas.push(miembrosQ);
    const fallidas = consultas.filter(c => c.isError);
    if (fallidas.length) return <ErrorCarga reintentar={() => fallidas.forEach(c => void c.refetch())} />;
    if (consultas.some(c => c.isPending)) return <Muted>Cargando agenda…</Muted>;
    const semana = vista === "semana";
    if (filtros.size < CATEGORIAS.length) {
      return <EstadoVacio icono="options-outline" titulo="Sin coincidencias"
        detalle={semana ? "No hay resultados para esta semana con los filtros elegidos." : "No hay resultados para este día con los filtros elegidos."}
        accion={todas} />;
    }
    if (semana) return <EstadoVacio icono="calendar-outline" titulo="Una semana tranquila"
      detalle="No hay actividades programadas para esta semana."
      accion={{ texto: "Ver semana siguiente", ejecutar: () => cambiarPeriodo(1) }} />;
    return <EstadoVacio icono="sunny-outline" titulo="Un día tranquilo"
      detalle={toISODate(fecha) === toISODate(new Date()) ? "No tenés actividades programadas para hoy." : "No hay actividades programadas para este día."}
      accion={siguiente ? {
        texto: "Ver próxima fecha con actividad",
        ejecutar: () => { setDireccion(1); setFecha(siguiente); },
      } : { texto: "Ver mes siguiente", ejecutar: () => cambiarPeriodo(1) }} />;
  };

  return (
    <Screen>
      {enFoco && <StatusBar style="light" />}
      <View style={{ height: insets.top, backgroundColor: acuarela.medianoche }} />
      <GestureDetector gesture={deslizar} touchAction="pan-y">
        <View collapsable={false} style={{ flex: 1 }}>
          <ScrollPortada barra={{ titulo: isAdmin ? "Calendario general" : "Mi calendario", fin: 62 }}
            contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
            <FondoEncabezado>
              <View className="px-4 pt-5" style={{ paddingBottom: 48 }}>
                <View className="self-start">
                  <Text accessibilityRole="header" style={{ fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 24, color: "#fff" }}>
                    {isAdmin ? "Calendario general" : "Mi calendario"}
                  </Text>
                  <View className="mt-1 h-[3px] rounded-full bg-gold" />
                </View>
                <Muted className="mt-3" style={{ color: "#fff" }}>
                  {isAdmin
                    ? "Todos los discipulados, reuniones y actividades"
                    : "Tus discipulados y las actividades de la iglesia"}
                </Muted>
                <View className="mt-4 flex-row items-center gap-2">
                  <Flecha paso={-1} vista={vista} onPress={() => cambiarPeriodo(-1)} />
                  <Text accessibilityLiveRegion="polite" className="flex-1 text-center text-white"
                    style={{ fontFamily: fonts.serifBold, fontSize: 21, lineHeight: 26, color: "#fff" }}>
                    {tituloPeriodo(vista, fecha)}
                  </Text>
                  <Flecha paso={1} vista={vista} onPress={() => cambiarPeriodo(1)} />
                </View>
              </View>
            </FondoEncabezado>
            <View className="px-4" style={{ marginTop: -25 }}>
              <Toggle vista={vista} onChange={(nuevaVista) => {
                if (vista !== nuevaVista) pulsoSeleccion();
                setDireccion(0);
                setFecha(new Date());
                setVista(nuevaVista);
              }} />
              <FiltroBar activos={filtros} onToggle={toggleFiltro} />
              <Animated.View
                key={vista + toISODate(vista === "mes" ? startOfMonth(fecha) : inicio)}
                entering={reducido ? undefined : direccion > 0 ? avanzar : direccion < 0 ? retroceder : aparecer}
              >
                {vista === "semana" ? (
                  <VistaSemana inicio={inicio} discipulados={discipulados} eventos={eventos}
                    actividades={actividades} miembros={miembros} filtros={filtros} renderVacio={renderVacio} />
                ) : (
                  <VistaMes refMes={fecha} setFecha={dia => {
                    if (dia.getMonth() !== fecha.getMonth()) setDireccion(dia > fecha ? 1 : -1);
                    setFecha(dia);
                  }} discipulados={discipulados} eventos={eventos}
                    actividades={actividades} miembros={miembros} filtros={filtros} renderVacio={renderVacio} />
                )}
              </Animated.View>
            </View>
          </ScrollPortada>
        </View>
      </GestureDetector>
    </Screen>
  );
}

/* ============================ Toggle semana / mes ============================ */

function Flecha({ paso, vista, onPress }: { paso: number; vista: Vista; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={(vista === "semana" ? "Semana" : "Mes") + (paso < 0 ? " anterior" : " siguiente")}
      onPress={onPress} hitSlop={5} style={{ backgroundColor: "rgba(255,255,255,0.18)" }}
      className="h-9 w-9 items-center justify-center rounded-full active:opacity-70">
      <Ionicons name={paso < 0 ? "chevron-back" : "chevron-forward"} size={19} color="#fff" />
    </Pressable>
  );
}

function Toggle({ vista, onChange }: { vista: Vista; onChange: (v: Vista) => void }) {
  const opciones: { key: Vista; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: "semana", label: "Semana", icon: "calendar-outline" },
    { key: "mes", label: "Mes", icon: "grid-outline" },
  ];
  return (
    <View style={cardShadow} className="mb-4 rounded-xl bg-white p-1">
      <View className="flex-row" accessibilityRole="tablist">
        <Animated.View
          pointerEvents="none"
          layout={movimiento}
          style={{
            position: "absolute", top: 0, bottom: 0, width: "50%",
            left: vista === "mes" ? "50%" : 0, borderRadius: 10, backgroundColor: colors.primary,
          }}
        />
        {opciones.map((o) => {
          const activo = vista === o.key;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: activo }}
              onPress={() => onChange(o.key)}
              className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 ${
                activo ? "" : "active:opacity-70"
              }`}
            >
              <Ionicons name={o.icon} size={15} color={activo ? "#fff" : colors.onSurfaceVariant} />
              <Body className={activo ? "text-white" : "text-ink-variant"} style={{ fontFamily: fonts.sansSemibold }}>
                {o.label}
              </Body>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/* ============================ Filtro por categoría ============================ */

function Filtro({ cat, activo, onToggle }: {
  cat: typeof CATEGORIAS[number];
  activo: boolean;
  onToggle: (c: Categoria) => void;
}) {
  const progreso = useSeleccionAnimada(activo);
  const color = cat.color;
  const estilo = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progreso.value, [0, 1], [color + "00", color + "1A"]),
    borderColor: interpolateColor(progreso.value, [0, 1], [colors.hairline, color]),
  }));
  return (
    <Pulsable
      tipo="boton"
      accessibilityRole="checkbox"
      accessibilityState={{ checked: activo }}
      onPress={() => onToggle(cat.key)}
      style={{ width: "48%", marginBottom: 8 }}
    >
      <Animated.View style={[{
        flex: 1, flexDirection: "row", alignItems: "center", gap: 6,
        borderRadius: 24, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8,
      }, estilo]}>
        <View className="h-2 w-2 rounded-full" style={{ backgroundColor: activo ? color : colors.outlineVariant }} />
        <Body className={activo ? "text-ink" : "text-ink-muted"}
          style={{ fontFamily: fonts.sansSemibold, flexShrink: 1, fontSize: 14 }}>
          {cat.label}
        </Body>
      </Animated.View>
    </Pulsable>
  );
}

function FiltroBar({ activos, onToggle }: { activos: Set<Categoria>; onToggle: (c: Categoria) => void }) {
  return (
    <View className="mb-5 flex-row flex-wrap justify-between">
      {CATEGORIAS.map(cat => (
        <Filtro key={cat.key} cat={cat} activo={activos.has(cat.key)} onToggle={onToggle} />
      ))}
    </View>
  );
}

/* ============================ Tarjetas reutilizables ============================ */

function AgendaDia({ children }: { children: ReactNode }) {
  const filas = Children.toArray(children);
  return (
    <View className="overflow-hidden rounded-2xl bg-white">
      {filas.map((fila, i) => (
        <Animated.View key={isValidElement(fila) ? fila.key : i} layout={movimiento} entering={aparecer}>
          {i > 0 && <View className="mx-4 h-px bg-black/5" />}
          {fila}
        </Animated.View>
      ))}
    </View>
  );
}

function Hora({ hora }: { hora: string }) {
  return (
    <View className="border-r border-black/10 pr-3">
      <View className="rounded-md bg-surface-mid px-2 py-1">
        <Muted style={{ color: colors.primary, fontFamily: fonts.sansSemibold }}>{formatHora(hora)}</Muted>
      </View>
    </View>
  );
}

function DiscipuladoRow({
  d,
  registrada,
  onPress,
}: {
  d: import("../../lib/types").Discipulado;
  registrada: boolean;
  onPress: () => void;
}) {
  return (
    <Pulsable onPress={onPress} className="active:opacity-80">
      <View className="flex-row items-center justify-between px-4 py-3">
        <View className="flex-1 flex-row items-center gap-3">
          <Hora hora={d.hora_inicio} />
          <View className="flex-1">
            <Title style={{ fontSize: 17, lineHeight: 22 }}>
              {d.nombre ?? d.descripcion_etaria ?? "Discipulado"}
            </Title>
            <Muted className="capitalize">{d.modalidad}</Muted>
          </View>
        </View>
        <Chip tone={registrada ? "success" : "neutral"}>{registrada ? "Registrada" : "Pendiente"}</Chip>
      </View>
    </Pulsable>
  );
}

function EventoRow({ e, onPress }: { e: import("../../lib/types").Evento; onPress: () => void }) {
  return (
    <Pulsable onPress={onPress} className="active:opacity-80">
      <View className="flex-row items-center gap-3 px-4 py-3">
        <View className="h-9 w-9 items-center justify-center rounded-full bg-gold-container">
          <Ionicons name="megaphone-outline" size={17} color={colors.onTertiaryContainer} />
        </View>
        <View className="flex-1">
          <Title style={{ fontSize: 17, lineHeight: 22 }}>{e.titulo}</Title>
          <EtiquetaMinisterio ministerio={e.ministerio} audiencia={e.audiencia} />
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.outline} />
      </View>
    </Pulsable>
  );
}

function ActividadRow({ a, onPress }: { a: import("../../lib/types").Actividad; onPress: () => void }) {
  return (
    <Pulsable onPress={onPress} className="active:opacity-80">
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Hora hora={a.hora_inicio} />
        <View className="flex-1">
          <Title style={{ fontSize: 17, lineHeight: 22 }}>{a.titulo}</Title>
          {a.ubicacion || a.hora_fin ? (
            <Muted>{[a.ubicacion, a.hora_fin ? "Hasta las " + formatHora(a.hora_fin) : null].filter(Boolean).join(" · ")}</Muted>
          ) : null}
          <EtiquetaMinisterio ministerio={a.ministerio} audiencia={a.audiencia} />
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.outline} />
      </View>
    </Pulsable>
  );
}

/* ============================ Vista semanal ============================ */

function VistaSemana({
  inicio,
  discipulados,
  eventos,
  actividades,
  miembros,
  filtros,
  renderVacio,
}: {
  inicio: Date;
  discipulados: import("../../lib/types").Discipulado[];
  eventos: import("../../lib/types").Evento[];
  actividades: import("../../lib/types").Actividad[];
  miembros: DirectorioEntry[];
  filtros: Set<Categoria>;
  renderVacio: RenderVacio;
}) {
  const router = useRouter();
  const fin = addDays(inicio, 6);
  const reunionesQ = useReunionesSemana(toISODate(inicio), toISODate(fin));
  const reuniones = reunionesQ.data ?? [];

  const tieneReunion = (discipuladoId: string, fechaISO: string) =>
    reuniones.some((r) => r.discipulado_id === discipuladoId && r.fecha === fechaISO);
  const cumplesDe = (fecha: Date) => miembros.filter((m) => esCumpleEn(m.fecha_nacimiento, fecha));

  const dias = ORDEN_SEMANA.map((diaIdx, i) => {
    const fecha = addDays(inicio, i);
    const fechaDia = toISODate(fecha);
    const delDia = filtros.has("discipulado")
      ? discipulados
          .filter((d) => d.dia_semana === diaIdx)
          // En pausa no se espera reunión; si igual se registró una, se muestra.
          .filter((d) => !enPausaEl(d, fechaDia) || tieneReunion(d.id, fechaDia))
          .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))
      : [];
    const eventosDia = filtros.has("evento")
      ? eventos.filter((e) => fechaEnRango(fechaDia, e.fecha_inicio, e.fecha_fin))
      : [];
    const actividadesDia = filtros.has("actividad")
      ? actividades
          .filter((a) => a.dias_semana.includes(diaIdx))
          .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))
      : [];
    const cumplesDia = filtros.has("cumple") ? cumplesDe(fecha) : [];
    if (
      delDia.length === 0 &&
      eventosDia.length === 0 &&
      actividadesDia.length === 0 &&
      cumplesDia.length === 0
    )
      return null;

    const esHoy = fechaDia === toISODate(new Date());

    return (
      <Animated.View key={diaIdx} layout={movimiento} entering={aparecer} style={{ marginBottom: 20 }}>
        <View className="mb-2 flex-row items-center gap-2">
          <Label>{DIAS_SEMANA[diaIdx]} {fecha.getDate()}</Label>
          {esHoy ? <Animated.View entering={aparecer}><Chip tone="gold">Hoy</Chip></Animated.View> : null}
        </View>
        <AgendaDia>
          {delDia.map((d) => (
            <DiscipuladoRow
              key={d.id}
              d={d}
              registrada={tieneReunion(d.id, fechaDia)}
              onPress={() => router.push(`/discipulado/${d.id}`)}
            />
          ))}
          {actividadesDia.map((a) => (
            <ActividadRow
              key={a.id}
              a={a}
              onPress={() => router.push({ pathname: "/actividad-semanal/[id]", params: { id: a.id } })}
            />
          ))}
          {eventosDia.map((e) => (
            <EventoRow
              key={e.id}
              e={e}
              onPress={() => router.push({ pathname: "/actividad/[id]", params: { id: e.id } })}
            />
          ))}
          {cumplesDia.map((m) => (
            <CumpleRow key={m.id} miembro={m} dias={diasHastaCumple(m.fecha_nacimiento) ?? 0} />
          ))}
        </AgendaDia>
      </Animated.View>
    );
  });

  return (
    <>
      {dias}

      {!dias.some(Boolean) && renderVacio(reunionesQ)}
    </>
  );
}

/* ============================ Vista mensual ============================ */

function VistaMes({
  refMes,
  setFecha,
  discipulados,
  eventos,
  actividades,
  miembros,
  filtros,
  renderVacio,
}: {
  refMes: Date;
  setFecha: (fecha: Date) => void;
  discipulados: import("../../lib/types").Discipulado[];
  eventos: import("../../lib/types").Evento[];
  actividades: import("../../lib/types").Actividad[];
  miembros: DirectorioEntry[];
  filtros: Set<Categoria>;
  renderVacio: RenderVacio;
}) {
  const router = useRouter();
  const hoyISO = toISODate(new Date());
  const seleccion = toISODate(refMes);

  const semanas = useMemo(() => monthMatrix(refMes), [refMes]);
  const rango = useMemo(
    () => ({ desde: toISODate(semanas[0][0]), hasta: toISODate(semanas[semanas.length - 1][6]) }),
    [semanas]
  );
  const reunionesQ = useReunionesMes(rango.desde, rango.hasta);
  const reuniones = reunionesQ.data ?? [];

  const discipuladosDe = (fecha: Date) =>
    !filtros.has("discipulado")
      ? []
      : discipulados
          .filter((d) => d.dia_semana === fecha.getDay())
          // En pausa no se espera reunión; si igual se registró una, se muestra.
          .filter((d) => !enPausaEl(d, toISODate(fecha)) || tieneReunion(d.id, toISODate(fecha)))
          .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));
  const eventosDe = (fechaISO: string) =>
    !filtros.has("evento")
      ? []
      : eventos.filter((e) => fechaEnRango(fechaISO, e.fecha_inicio, e.fecha_fin));
  const actividadesDe = (fecha: Date) =>
    !filtros.has("actividad")
      ? []
      : actividades
          .filter((a) => a.dias_semana.includes(fecha.getDay()))
          .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));
  const cumplesDe = (fecha: Date) =>
    !filtros.has("cumple") ? [] : miembros.filter((m) => esCumpleEn(m.fecha_nacimiento, fecha));
  const tieneReunion = (discipuladoId: string, fechaISO: string) =>
    reuniones.some((r) => r.discipulado_id === discipuladoId && r.fecha === fechaISO);

  const selDate = refMes;
  const indice = (startOfMonth(refMes).getDay() + 6) % 7 + refMes.getDate() - 1;
  const selDiscipulados = discipuladosDe(selDate);
  const selEventos = eventosDe(seleccion);
  const selActividades = actividadesDe(selDate);
  const selCumples = cumplesDe(selDate);
  const sinAgenda = !selDiscipulados.length && !selEventos.length && !selActividades.length && !selCumples.length;
  const siguiente = sinAgenda && filtros.size === CATEGORIAS.length
    ? semanas.flat().find(dia => dia > selDate && (
        discipuladosDe(dia).length || eventosDe(toISODate(dia)).length ||
        actividadesDe(dia).length || cumplesDe(dia).length
      ))
    : undefined;

  return (
    <>
      {/* Grilla */}
      <Card className="mb-5 p-3">
        <View className="mb-1 flex-row">
          {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
            <View key={i} className="flex-1 items-center py-1">
              <Label>{d}</Label>
            </View>
          ))}
        </View>
        <View>
          {semanas.map((semana, wi) => (
            <View key={wi} className="flex-row">
              {semana.map((fecha) => {
                const fechaISO = toISODate(fecha);
                const delMes = fecha.getMonth() === refMes.getMonth();
                const esHoy = fechaISO === hoyISO;
                const seleccionado = fechaISO === seleccion;
                const nDisc = discipuladosDe(fecha).length;
                const nEvt = eventosDe(fechaISO).length;
                const nAct = actividadesDe(fecha).length;
                const nCumple = cumplesDe(fecha).length;
                return (
                  <Pressable
                    key={fechaISO}
                    onPress={() => setFecha(fecha)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: seleccionado }}
                    accessibilityLabel={fecha.toLocaleDateString("es-AR", { dateStyle: "long" })}
                    className="flex-1 items-center py-1.5 active:opacity-70"
                  >
                    <View
                      className={`h-9 w-9 items-center justify-center rounded-full ${
                        !seleccionado && esHoy ? "border border-gold" : ""
                      }`}
                    >
                      <Body
                        className={
                          delMes ? "text-ink" : "text-ink-muted"
                        }
                        style={{ fontFamily: esHoy ? fonts.sansBold : fonts.sans }}
                      >
                        {fecha.getDate()}
                      </Body>
                    </View>
                    <View className="mt-0.5 h-1.5 flex-row gap-0.5">
                      {nDisc > 0 ? <View className="h-1.5 w-1.5 rounded-full bg-navy" /> : null}
                      {nEvt > 0 ? <View className="h-1.5 w-1.5 rounded-full bg-gold" /> : null}
                      {nAct > 0 ? (
                        <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colors.success }} />
                      ) : null}
                      {nCumple > 0 ? (
                        <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colors.cumple }} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {/* La misma pastilla se mueve entre celdas sin bloquear los toques. */}
          <Animated.View
            layout={movimiento}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              position: "absolute", alignItems: "center", paddingTop: 6,
              left: `${(indice % 7) * 100 / 7}%`, width: "14.285714%",
              top: `${Math.floor(indice / 7) * 100 / semanas.length}%`,
            }}
          >
            <View className="h-9 w-9 items-center justify-center rounded-full bg-navy">
              <Text style={{ fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" }}>{selDate.getDate()}</Text>
            </View>
          </Animated.View>
        </View>
      </Card>

      <Animated.View key={seleccion} entering={aparecer}>
        {/* Agenda del día seleccionado */}
        <View className="mb-2 flex-row items-center gap-2">
          <Label>
            {selDate.toLocaleDateString("es-AR", { weekday: "long", day: "2-digit", month: "long" })}
          </Label>
          {seleccion === hoyISO ? <Animated.View entering={aparecer}><Chip tone="gold">Hoy</Chip></Animated.View> : null}
        </View>

        {sinAgenda ? renderVacio(reunionesQ, siguiente) : (
          <AgendaDia>
            {selDiscipulados.map((d) => (
              <DiscipuladoRow
                key={d.id}
                d={d}
                registrada={tieneReunion(d.id, seleccion)}
                onPress={() => router.push(`/discipulado/${d.id}`)}
              />
            ))}
            {selActividades.map((a) => (
              <ActividadRow
                key={a.id}
                a={a}
                onPress={() => router.push({ pathname: "/actividad-semanal/[id]", params: { id: a.id } })}
              />
            ))}
            {selEventos.map((e) => (
              <EventoRow
                key={e.id}
                e={e}
                onPress={() => router.push({ pathname: "/actividad/[id]", params: { id: e.id } })}
              />
            ))}
            {selCumples.map((m) => (
              <CumpleRow key={m.id} miembro={m} dias={diasHastaCumple(m.fecha_nacimiento) ?? 0} />
            ))}
          </AgendaDia>
        )}
      </Animated.View>
    </>
  );
}
