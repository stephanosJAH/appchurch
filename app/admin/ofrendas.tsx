import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import Animated, { FadeInLeft, FadeInRight, ReduceMotion } from "react-native-reanimated";
import { Cifra } from "../../components/Cifra";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista } from "../../components/FilaLista";
import { Pulsable, pulsoSeleccion } from "../../components/Movimiento";
import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import { Body, Card, Label, Muted, Screen, Skeleton } from "../../components/ui";
import {
  addMonths,
  endOfMonth,
  formatFechaCorta,
  formatMesAnio,
  formatMoneda,
  startOfMonth,
  toISODate,
} from "../../lib/date";
import { useOfrendasMinisterio } from "../../lib/queries/ministerios";
import { useOfrendas } from "../../lib/queries/reuniones";
import { cardShadow, colors, fonts } from "../../lib/theme";

// Resumen mensual de ofrendas (admin). El corte de permisos lo hacen el layout
// de app/admin (UI) y la RLS de `reuniones` / `reuniones_ministerio` (real).
//
// **Consolida los dos libros.** La contabilidad de discipulados y la de
// ministerios viven en tablas separadas por decisión de producto (ver 0025) y
// app/ofrendas.tsx muestra una u otra según `origen`. Acá se suman: es la
// pantalla que responde "cuánto entró este mes", y para esa pregunta el origen
// es un desglose, no una bifurcación. Las tarjetas por libro siguen llevando a
// app/ofrendas.tsx para ver uno solo con todo su historial.
//
// Se trae una única ventana de 12 meses y todo lo demás (mes elegido,
// comparación con el anterior, desglose por grupo, evolución) se calcula en
// memoria: son pocas filas y así cambiar de mes no dispara una consulta. El
// precio es que no se puede ir más atrás de la ventana — las flechas se apagan
// en el borde.
const MESES_VENTANA = 12;

type Origen = "discipulado" | "ministerio";

// Fila normalizada entre los dos orígenes: cuándo, de quién y cuánto.
type Fila = {
  id: string;
  fecha: string; // "YYYY-MM-DD"
  mes: string; // "YYYY-MM"
  origen: Origen;
  nombre: string;
  monto: number;
};

type ResumenMes = {
  clave: string; // "YYYY-MM"
  fecha: Date; // primer día del mes (para el label)
  total: number;
  discipulados: number;
  ministerios: number;
  filas: Fila[];
};

type Grupo = {
  nombre: string;
  origen: Origen;
  total: number;
  reuniones: number;
};

const claveMes = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const ICONO: Record<Origen, keyof typeof Ionicons.glyphMap> = {
  discipulado: "git-network-outline",
  ministerio: "sparkles-outline",
};

// Barra de proporción. `pct` es participación sobre el total; un grupo que
// ofrendó pero no llega al 3% igual tiene que verse.
function Barra({ pct, origen }: { pct: number; origen: Origen }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-mid"
    >
      <View
        style={{
          width: `${pct > 0 ? Math.max(pct, 3) : 0}%`,
          backgroundColor: origen === "ministerio" ? colors.tertiary : colors.primary,
        }}
        className="h-full rounded-full"
      />
    </View>
  );
}

function mesTitulo(d: Date) {
  const t = formatMesAnio(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function cuenta(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

const separador = { borderTopWidth: 1, borderTopColor: colors.hairline };

function IconoOrigen({ origen }: { origen: Origen }) {
  return (
    <View
      className="h-8 w-8 items-center justify-center rounded-full"
      style={{ backgroundColor: origen === "ministerio" ? colors.tertiaryContainer : colors.surfaceContainerHigh }}
    >
      <Ionicons name={ICONO[origen]} size={16} color={colors.primary} />
    </View>
  );
}

function Importe({ valor, apagado }: { valor: number; apagado?: boolean }) {
  return (
    <Text style={{ fontFamily: fonts.serifBold, fontSize: 16, lineHeight: 21, color: apagado ? colors.outline : colors.primary }}>
      {formatMoneda(valor)}
    </Text>
  );
}

function Flecha({ icono, etiqueta, disabled, onPress }: {
  icono: "chevron-back" | "chevron-forward";
  etiqueta: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pulsable
      tipo="boton"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled }}
      hitSlop={6}
      className="h-10 w-10 items-center justify-center rounded-full bg-white"
      style={[cardShadow, { opacity: disabled ? 0.35 : 1 }]}
    >
      <Ionicons name={icono} size={18} color={colors.primary} />
    </Pulsable>
  );
}

// Tarjeta de un libro (discipulados / ministerios) dentro del mes elegido.
// Lleva al historial completo de ese libro (app/ofrendas.tsx).
function TarjetaOrigen({
  origen,
  label,
  total,
  reuniones,
  onPress,
}: {
  origen: Origen;
  label: string;
  total: number;
  reuniones: number;
  onPress: () => void;
}) {
  return (
    <Pulsable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatMoneda(total)}, ${cuenta(reuniones, "reunión", "reuniones")}`}
      accessibilityHint="Abre el historial de este libro"
      className="flex-1"
    >
      <Card className="p-4" style={cardShadow}>
        <View className="flex-row items-center gap-2">
          <IconoOrigen origen={origen} />
          <Body className="flex-1" style={{ fontFamily: fonts.sansSemibold, color: colors.onSurfaceVariant }}>
            {label}
          </Body>
          <Ionicons name="chevron-forward" size={16} color={colors.outline} />
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontFamily: fonts.serifBold, fontSize: 20, lineHeight: 26, color: colors.primary, marginTop: 8 }}
        >
          {formatMoneda(total)}
        </Text>
        <Muted style={{ color: colors.onSurfaceVariant }}>{cuenta(reuniones, "reunión", "reuniones")}</Muted>
      </Card>
    </Pulsable>
  );
}

function Cargando() {
  return (
    <View className="p-4">
      <Skeleton height={40} radius={20} />
      <Skeleton height={150} radius={16} style={{ marginTop: 12 }} />
      <View className="mt-4 flex-row gap-3">
        <View className="flex-1"><Skeleton height={100} radius={16} /></View>
        <View className="flex-1"><Skeleton height={100} radius={16} /></View>
      </View>
      <Skeleton width={90} height={11} style={{ marginTop: 24 }} />
      <Skeleton height={180} radius={16} style={{ marginTop: 8 }} />
    </View>
  );
}

export default function AdminOfrendas() {
  const router = useRouter();

  // Ventana fija anclada al mes corriente, de más nuevo a más viejo.
  const { desde, hasta, claves } = useMemo(() => {
    const hoy = new Date();
    const primero = addMonths(startOfMonth(hoy), -(MESES_VENTANA - 1));
    const claves = Array.from({ length: MESES_VENTANA }, (_, i) => {
      const d = addMonths(primero, MESES_VENTANA - 1 - i);
      return { clave: claveMes(d), fecha: d };
    });
    return { desde: toISODate(primero), hasta: toISODate(endOfMonth(hoy)), claves };
  }, []);

  const disc = useOfrendas(desde, hasta);
  const min = useOfrendasMinisterio(desde, hasta);
  const totalesListos = disc.isSuccess && min.isSuccess;
  const cargando = disc.isLoading || min.isLoading;

  const filas = useMemo<Fila[]>(() => {
    const deDiscipulados = (disc.data ?? []).map<Fila>((r) => ({
      id: r.id,
      fecha: r.fecha,
      mes: r.fecha.slice(0, 7),
      origen: "discipulado",
      nombre:
        r.discipulado?.nombre ?? r.discipulado?.descripcion_etaria ?? "Discipulado",
      monto: Number(r.ofrenda_total ?? 0),
    }));
    const deMinisterios = (min.data ?? []).map<Fila>((r) => ({
      id: r.id,
      fecha: r.fecha,
      mes: r.fecha.slice(0, 7),
      origen: "ministerio",
      nombre: r.ministerio?.nombre ?? "Ministerio",
      monto: Number(r.ofrenda_total ?? 0),
    }));
    return [...deDiscipulados, ...deMinisterios].sort((a, b) =>
      b.fecha.localeCompare(a.fecha)
    );
  }, [disc.data, min.data]);

  // Un resumen por cada mes de la ventana, incluidos los que no tuvieron nada:
  // la evolución tiene que mostrar el hueco, no saltearlo.
  const meses = useMemo<ResumenMes[]>(() => {
    const base = new Map<string, ResumenMes>(
      claves.map(({ clave, fecha }) => [
        clave,
        { clave, fecha, total: 0, discipulados: 0, ministerios: 0, filas: [] },
      ])
    );
    for (const f of filas) {
      const m = base.get(f.mes);
      if (!m) continue; // fuera de la ventana
      m.total += f.monto;
      if (f.origen === "ministerio") m.ministerios += f.monto;
      else m.discipulados += f.monto;
      m.filas.push(f);
    }
    return claves.map(({ clave }) => base.get(clave)!);
  }, [claves, filas]);

  // 0 = mes corriente; el índice crece hacia atrás en el tiempo.
  const [idx, setIdx] = useState(0);
  const mes = meses[idx];
  const anterior = meses[idx + 1];

  const variacion =
    anterior && anterior.total > 0
      ? ((mes.total - anterior.total) / anterior.total) * 100
      : null;

  const reunionesDisc = mes.filas.filter((f) => f.origen === "discipulado").length;
  const reunionesMin = mes.filas.length - reunionesDisc;

  // Desglose por grupo del mes elegido. La clave lleva el origen adelante: un
  // discipulado y un ministerio pueden llamarse igual y son cajas distintas.
  const grupos = useMemo<Grupo[]>(() => {
    const mapa = new Map<string, Grupo>();
    for (const f of mes.filas) {
      const k = `${f.origen}:${f.nombre}`;
      const g = mapa.get(k) ?? {
        nombre: f.nombre,
        origen: f.origen,
        total: 0,
        reuniones: 0,
      };
      g.total += f.monto;
      g.reuniones += 1;
      mapa.set(k, g);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }, [mes]);

  const { totalVentana, promedio, maxMes } = useMemo(() => {
    const total = meses.reduce((s, m) => s + m.total, 0);
    const conDatos = meses.filter((m) => m.total > 0).length;
    return {
      totalVentana: total,
      promedio: conDatos > 0 ? total / conDatos : 0,
      maxMes: Math.max(...meses.map((m) => m.total), 0),
    };
  }, [meses]);

  const [verReuniones, setVerReuniones] = useState(false);
  // Hacia dónde se movió el mes: entra desde la derecha al avanzar y desde la
  // izquierda al retroceder, como en Calendario.
  const [haciaAdelante, setHaciaAdelante] = useState(true);
  const irA = (nuevo: number) => {
    if (nuevo === idx || nuevo < 0 || nuevo > MESES_VENTANA - 1) return;
    pulsoSeleccion();
    setHaciaAdelante(nuevo < idx);
    setIdx(nuevo);
  };
  const entrada = (haciaAdelante ? FadeInRight : FadeInLeft).duration(220).reduceMotion(ReduceMotion.System);

  const refrescar = () => {
    void disc.refetch();
    void min.refetch();
  };

  if (cargando) {
    return (
      <Screen>
        <Cargando />
      </Screen>
    );
  }

  // Sin uno de los dos libros el total del mes sería falso: mejor no mostrar
  // ningún número que mostrar la mitad.
  if (disc.isError || min.isError) {
    return (
      <Screen>
        <View className="p-4 pt-6">
          <ErrorCarga reintentar={refrescar} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={disc.isRefetching || min.isRefetching} onRefresh={refrescar} />
        }
      >
        {/* Navegación de mes — los extremos de la ventana apagan la flecha */}
        <View className="mb-3 flex-row items-center justify-between">
          <Flecha
            icono="chevron-back"
            etiqueta="Mes anterior"
            disabled={idx >= MESES_VENTANA - 1}
            onPress={() => irA(idx + 1)}
          />
          <View accessible accessibilityRole="header" accessibilityLiveRegion="polite">
            <Text style={{ fontFamily: fonts.serifBold, fontSize: 19, lineHeight: 25, color: colors.primary }}>
              {mesTitulo(mes.fecha)}
            </Text>
          </View>
          <Flecha icono="chevron-forward" etiqueta="Mes siguiente" disabled={idx === 0} onPress={() => irA(idx - 1)} />
        </View>

        <Animated.View key={mes.clave} entering={entrada}>
          {/* Total del mes. No usa `Card`: su `bg-surface` blanco chocaría con el
              navy (mismo motivo que GrupoDestacado en (tabs)/index.tsx). */}
          <View
            style={[
              cardShadow,
              {
                experimental_backgroundImage: `linear-gradient(135deg, ${colors.primary} 0%, ${colors.primaryContainer} 100%)`,
              },
            ]}
            className="mb-4 overflow-hidden rounded-2xl bg-navy p-5"
          >
            <View pointerEvents="none" style={{ position: "absolute", right: -18, bottom: -26 }} className="opacity-10">
              <Ionicons name="wallet" size={140} color={colors.tertiaryDim} />
            </View>
            <Label className="text-navy-soft">Total del mes</Label>
            <View className="mt-1">
              <Cifra formato="moneda" clara valor={totalesListos ? mes.total : null} />
            </View>
            {/* `navy-soft` y no `navy-on`: el #8292b0 sobre navy no llega a AA */}
            <Body className="mt-0.5 text-navy-soft">
              {cuenta(mes.filas.length, "reunión", "reuniones")} · {cuenta(grupos.length, "grupo", "grupos")}
            </Body>
            {variacion !== null ? (
              <View className="mt-3 flex-row items-center gap-1.5">
                <Ionicons name={variacion >= 0 ? "trending-up" : "trending-down"} size={15} color={colors.tertiaryDim} />
                <Muted className="text-gold-dim">
                  {variacion >= 0 ? "+" : ""}
                  {variacion.toFixed(0)}% respecto de {formatMesAnio(anterior.fecha)}
                </Muted>
              </View>
            ) : anterior && mes.total > 0 ? (
              <View className="mt-3 flex-row items-center gap-1.5">
                <Ionicons name="trending-up" size={15} color={colors.tertiaryDim} />
                <Muted className="text-gold-dim">Sin ofrendas en {formatMesAnio(anterior.fecha)}</Muted>
              </View>
            ) : null}
          </View>

          {/* Los dos libros, cada uno con su historial completo a un toque */}
          <View className="mb-6 flex-row gap-3">
            <TarjetaOrigen
              origen="discipulado"
              label="Discipulados"
              total={mes.discipulados}
              reuniones={reunionesDisc}
              onPress={() => router.push({ pathname: "/ofrendas", params: { origen: "discipulado" } })}
            />
            <TarjetaOrigen
              origen="ministerio"
              label="Ministerios"
              total={mes.ministerios}
              reuniones={reunionesMin}
              onPress={() => router.push({ pathname: "/ofrendas", params: { origen: "ministerio" } })}
            />
          </View>

          {/* Desglose por grupo */}
          <Label className="mb-2 px-1">Por grupo</Label>
          {grupos.length === 0 ? (
            <EstadoVacio
              icono="wallet-outline"
              titulo="Sin ofrendas este mes"
              detalle="Cuando se registre una reunión con ofrenda, vas a ver acá cuánto aportó cada grupo."
              accion={idx < MESES_VENTANA - 1 ? { texto: "Ver el mes anterior", ejecutar: () => irA(idx + 1) } : undefined}
            />
          ) : (
            <BloqueLista>
              {grupos.map((g, i) => {
                const pct = mes.total > 0 ? (g.total / mes.total) * 100 : 0;
                return (
                  <View
                    key={`${g.origen}:${g.nombre}`}
                    accessible
                    accessibilityLabel={`${g.nombre}: ${formatMoneda(g.total)}, ${pct.toFixed(0)}% del mes, ${cuenta(g.reuniones, "reunión", "reuniones")}`}
                    className="py-3.5"
                    style={i ? separador : undefined}
                  >
                    <View className="flex-row items-center gap-3">
                      <IconoOrigen origen={g.origen} />
                      <View className="flex-1">
                        <Body className="text-ink" numberOfLines={1}>{g.nombre}</Body>
                        <Muted style={{ color: colors.onSurfaceVariant }}>
                          {cuenta(g.reuniones, "reunión", "reuniones")} · {pct.toFixed(0)}%
                        </Muted>
                      </View>
                      <Importe valor={g.total} />
                    </View>
                    <Barra pct={pct} origen={g.origen} />
                  </View>
                );
              })}
            </BloqueLista>
          )}

          {/* Detalle reunión por reunión del mes elegido */}
          {mes.filas.length > 0 && (
            <View className="mt-4">
              <BloqueLista>
                <Pulsable
                  onPress={() => setVerReuniones((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: verReuniones }}
                  accessibilityLabel={`Reuniones del mes, ${cuenta(mes.filas.length, "registro", "registros")}`}
                  className="flex-row items-center gap-3 py-4"
                >
                  <View className="flex-1">
                    <Body className="text-ink" style={{ fontFamily: fonts.sansSemibold }}>Reuniones del mes</Body>
                    <Muted style={{ color: colors.onSurfaceVariant }}>
                      {cuenta(mes.filas.length, "registro", "registros")}
                    </Muted>
                  </View>
                  <Ionicons name={verReuniones ? "chevron-up" : "chevron-down"} size={18} color={colors.outline} />
                </Pulsable>
                <SeccionDesplegable abierta={verReuniones}>
                  {mes.filas.map((f) => (
                    <Pulsable
                      key={`${f.origen}:${f.id}`}
                      onPress={() => router.push({ pathname: "/reunion/[id]", params: { id: f.id, origen: f.origen } })}
                      accessibilityRole="button"
                      accessibilityLabel={`${f.nombre}, ${formatFechaCorta(f.fecha)}: ${formatMoneda(f.monto)}`}
                      accessibilityHint="Abre la reunión"
                      className="flex-row items-center gap-3 py-3"
                      style={separador}
                    >
                      <IconoOrigen origen={f.origen} />
                      <View className="flex-1">
                        <Body className="text-ink" numberOfLines={1}>{f.nombre}</Body>
                        <Muted style={{ color: colors.onSurfaceVariant }}>{formatFechaCorta(f.fecha)}</Muted>
                      </View>
                      <Body style={{ fontFamily: fonts.sansSemibold, color: colors.primary }}>{formatMoneda(f.monto)}</Body>
                    </Pulsable>
                  ))}
                </SeccionDesplegable>
              </BloqueLista>
            </View>
          )}
        </Animated.View>

        {/* Evolución de la ventana — tocar un mes lo trae arriba. */}
        <Label className="mb-2 mt-7 px-1">Últimos {MESES_VENTANA} meses</Label>
        <BloqueLista>
          {meses.map((m, i) => {
            const pct = maxMes > 0 ? (m.total / maxMes) * 100 : 0;
            const activo = i === idx;
            return (
              <Pulsable
                key={m.clave}
                onPress={() => irA(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                accessibilityLabel={`${mesTitulo(m.fecha)}: ${formatMoneda(m.total)}`}
                className="-mx-4 px-4 py-3"
                style={[
                  i ? separador : undefined,
                  activo ? { backgroundColor: colors.surfaceContainerLow } : undefined,
                ]}
              >
                <View className="flex-row items-center gap-3">
                  {activo && <View className="h-2 w-2 rounded-full" style={{ backgroundColor: colors.tertiary }} />}
                  <Body
                    className="flex-1 text-ink"
                    numberOfLines={1}
                    style={activo ? { fontFamily: fonts.sansSemibold } : undefined}
                  >
                    {mesTitulo(m.fecha)}
                  </Body>
                  <Importe valor={m.total} apagado={m.total === 0} />
                </View>
                <Barra pct={pct} origen="discipulado" />
              </Pulsable>
            );
          })}
        </BloqueLista>

        {/* Acumulado de la ventana */}
        <Card className="mt-5" style={cardShadow}>
          <Label>Acumulado · últimos {MESES_VENTANA} meses</Label>
          <View className="mt-1">
            <Cifra formato="moneda" valor={totalesListos ? totalVentana : null} />
          </View>
          <Muted className="mt-1" style={{ color: colors.onSurfaceVariant }}>
            Promedio {formatMoneda(promedio)} por mes con ofrendas · {cuenta(filas.length, "reunión", "reuniones")}
          </Muted>
        </Card>
      </ScrollView>
    </Screen>
  );
}
