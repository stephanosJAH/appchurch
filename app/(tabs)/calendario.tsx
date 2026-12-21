import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useRouter } from "expo-router";
import { Children, type ReactNode, useEffect, useMemo, useState } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";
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

export default function Calendario() {
  const enFoco = useIsFocused();
  const insets = useSafeAreaInsets();
  const [fecha, setFecha] = useState(() => new Date());
  const { isAdmin } = useAuth();
  const [vista, setVista] = useState<Vista>("semana");
  const [filtros, setFiltros] = useState<Set<Categoria>>(() => new Set(CATEGORIAS.map((c) => c.key)));

  // Las pestañas quedan montadas: al volver, descartamos el período explorado.
  useEffect(() => {
    if (!enFoco) return;
    let timer: ReturnType<typeof setTimeout>;
    const volverAHoy = () => {
      clearTimeout(timer);
      const ahora = new Date();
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

  const { data: discipulados = [] } = useDiscipulados();
  const inicio = startOfWeek(vista === "semana" ? fecha : startOfMonth(fecha));
  const fin = vista === "semana" ? addDays(inicio, 7) : addDays(startOfWeek(endOfMonth(fecha)), 7);
  const { data: eventos = [] } = useEventosCalendario(inicio.toISOString(), fin.toISOString());
  const { data: actividades = [] } = useActividadesActivas();

  // Cumpleaños de toda la congregación (directorio, visible a todo miembro activo).
  const { data: miembros = [] } = useDirectorio();

  return (
    <Screen>
      {enFoco && <StatusBar style="light" />}
      <View style={{ height: insets.top, backgroundColor: acuarela.medianoche }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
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
              <Flecha paso={-1} vista={vista} onPress={() => setFecha(d => moverFecha(d, vista, -1))} />
              <Text accessibilityLiveRegion="polite" className="flex-1 text-center text-white"
                style={{ fontFamily: fonts.serifBold, fontSize: 21, lineHeight: 26, color: "#fff" }}>
                {tituloPeriodo(vista, fecha)}
              </Text>
              <Flecha paso={1} vista={vista} onPress={() => setFecha(d => moverFecha(d, vista, 1))} />
            </View>
          </View>
        </FondoEncabezado>
        <View className="px-4" style={{ marginTop: -25 }}>
          <Toggle vista={vista} onChange={(nuevaVista) => {
            setFecha(new Date());
            setVista(nuevaVista);
          }} />
          <FiltroBar activos={filtros} onToggle={toggleFiltro} />
          {vista === "semana" ? (
            <VistaSemana inicio={inicio} discipulados={discipulados} eventos={eventos}
              actividades={actividades} miembros={miembros} filtros={filtros} />
          ) : (
            <VistaMes refMes={fecha} setFecha={setFecha} discipulados={discipulados} eventos={eventos}
              actividades={actividades} miembros={miembros} filtros={filtros} />
          )}
        </View>
      </ScrollView>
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
    <View style={cardShadow} className="mb-4 flex-row rounded-xl bg-white p-1">
      {opciones.map((o) => {
        const activo = vista === o.key;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: activo }}
            onPress={() => onChange(o.key)}
            style={activo ? { backgroundColor: colors.primary } : undefined}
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
  );
}

/* ============================ Filtro por categoría ============================ */

function FiltroBar({ activos, onToggle }: { activos: Set<Categoria>; onToggle: (c: Categoria) => void }) {
  return (
    <View className="mb-5 flex-row flex-wrap justify-between">
      {CATEGORIAS.map((cat) => {
        const on = activos.has(cat.key);
        return (
          <Pressable
            key={cat.key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(cat.key)}
            style={{
              width: "48%",
              backgroundColor: on ? cat.color + "1A" : "transparent",
              borderColor: on ? cat.color : colors.hairline,
            }}
            className="mb-2 flex-row items-center gap-1.5 rounded-full border px-3 py-2 active:opacity-70"
          >
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: on ? cat.color : colors.outlineVariant }}
            />
            <Body
              className={on ? "text-ink" : "text-ink-muted"}
              style={{ fontFamily: fonts.sansSemibold, flexShrink: 1, fontSize: 14 }}
            >
              {cat.label}
            </Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ============================ Tarjetas reutilizables ============================ */

function AgendaDia({ children }: { children: ReactNode }) {
  const filas = Children.toArray(children);
  return (
    <View className="overflow-hidden rounded-2xl bg-white">
      {filas.map((fila, i) => (
        <View key={i}>
          {i > 0 && <View className="mx-4 h-px bg-black/5" />}
          {fila}
        </View>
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
}: {
  inicio: Date;
  discipulados: import("../../lib/types").Discipulado[];
  eventos: import("../../lib/types").Evento[];
  actividades: import("../../lib/types").Actividad[];
  miembros: DirectorioEntry[];
  filtros: Set<Categoria>;
}) {
  const router = useRouter();
  const fin = addDays(inicio, 6);
  const { data: reuniones = [] } = useReunionesSemana(toISODate(inicio), toISODate(fin));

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
      <View key={diaIdx} className="mb-5">
        <View className="mb-2 flex-row items-center gap-2">
          <Label>{DIAS_SEMANA[diaIdx]} {fecha.getDate()}</Label>
          {esHoy ? <Chip tone="gold">Hoy</Chip> : null}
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
      </View>
    );
  });

  return (
    <>
      {dias}


      {filtros.size === 0 && (
        <Card>
          <Muted>Seleccioná al menos un filtro para ver el calendario.</Muted>
        </Card>
      )}

      {filtros.size > 0 && !dias.some(Boolean) && (
        <Card>
          <Muted>No hay actividades esta semana con los filtros seleccionados.</Muted>
        </Card>
      )}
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
}: {
  refMes: Date;
  setFecha: (fecha: Date) => void;
  discipulados: import("../../lib/types").Discipulado[];
  eventos: import("../../lib/types").Evento[];
  actividades: import("../../lib/types").Actividad[];
  miembros: DirectorioEntry[];
  filtros: Set<Categoria>;
}) {
  const router = useRouter();
  const hoyISO = toISODate(new Date());
  const seleccion = toISODate(refMes);

  const semanas = useMemo(() => monthMatrix(refMes), [refMes]);
  const rango = useMemo(
    () => ({ desde: toISODate(semanas[0][0]), hasta: toISODate(semanas[semanas.length - 1][6]) }),
    [semanas]
  );
  const { data: reuniones = [] } = useReunionesMes(rango.desde, rango.hasta);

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

  const selDate = new Date(seleccion + "T00:00:00");
  const selDiscipulados = discipuladosDe(selDate);
  const selEventos = eventosDe(seleccion);
  const selActividades = actividadesDe(selDate);
  const selCumples = cumplesDe(selDate);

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
                    style={seleccionado ? { backgroundColor: colors.primary } : undefined}
                    className={`h-9 w-9 items-center justify-center rounded-full ${
                      !seleccionado && esHoy ? "border border-gold" : ""
                    }`}
                  >
                    <Body
                      className={
                        seleccionado ? "text-white" : delMes ? "text-ink" : "text-ink-muted"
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
      </Card>

      {/* Agenda del día seleccionado */}
      <View className="mb-2 flex-row items-center gap-2">
        <Label>
          {selDate.toLocaleDateString("es-AR", { weekday: "long", day: "2-digit", month: "long" })}
        </Label>
        {seleccion === hoyISO ? <Chip tone="gold">Hoy</Chip> : null}
      </View>

      {selDiscipulados.length === 0 &&
      selEventos.length === 0 &&
      selActividades.length === 0 &&
      selCumples.length === 0 ? (
        <Card>
          <Muted>Sin actividades para este día.</Muted>
        </Card>
      ) : (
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
    </>
  );
}
