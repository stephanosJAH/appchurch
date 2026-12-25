import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Dato } from "../components/Dato";
import { ErrorCarga, EstadoVacio } from "../components/EstadoVacio";
import { Pulsable } from "../components/Movimiento";
import { SeccionDesplegable } from "../components/SeccionDesplegable";
import { Body, Card, Label, Muted, Screen, Skeleton } from "../components/ui";
import { formatFechaCorta, formatMoneda, toISODate } from "../lib/date";
import { useOfrendasMinisterio } from "../lib/queries/ministerios";
import { useOfrendas } from "../lib/queries/reuniones";
import { colors, fonts } from "../lib/theme";

// Desglose de ofrendas. **Dos libros, un solo componente**: la contabilidad de
// discipulados y la de ministerios viven en tablas separadas por decisión de
// producto (ver 0025), y el parámetro `origen` decide cuál se lee. Sin el
// parámetro se muestra el de discipulados, que es el histórico.

const MESES_ATRAS = 12;

type Origen = "discipulado" | "ministerio";

// Fila normalizada entre los dos orígenes: de quién es la ofrenda y cuánto.
type FilaOfrenda = {
  id: string;
  fecha: string;
  nombre: string;
  monto: number;
};

function labelMes(clave: string): string {
  const [y, m] = clave.split("-").map(Number);
  const texto = new Date(y, m - 1, 1).toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

type GrupoMes = {
  clave: string;
  total: number;
  filas: FilaOfrenda[];
};

function reunionesTexto(n: number) {
  return `${n} ${n === 1 ? "reunión" : "reuniones"}`;
}

function Cargando() {
  return (
    <View className="p-4">
      <View className="flex-row gap-2.5">
        {[0, 1, 2].map((i) => (
          <View key={i} className="flex-1">
            <Skeleton height={78} radius={16} />
          </View>
        ))}
      </View>
      <Skeleton width={110} height={11} style={{ marginTop: 24 }} />
      <View className="mt-2 gap-3">
        <Skeleton height={190} radius={16} />
        <Skeleton height={72} radius={16} />
        <Skeleton height={72} radius={16} />
      </View>
    </View>
  );
}

function MesOfrendas({ mes, abierto, maximo, onToggle }: {
  mes: GrupoMes;
  abierto: boolean;
  maximo: number;
  onToggle: () => void;
}) {
  const proporcion = maximo > 0 ? mes.total / maximo : 0;
  return (
    <Card className="overflow-hidden p-0">
      <Pulsable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: abierto }}
        accessibilityLabel={`${labelMes(mes.clave)}: ${formatMoneda(mes.total)}, ${reunionesTexto(mes.filas.length)}`}
        accessibilityHint={abierto ? "Oculta el detalle por reunión" : "Muestra el detalle por reunión"}
        className="px-4 py-4"
      >
        <View className="flex-row items-center gap-3">
          <View className="flex-1">
            <Text style={{ fontFamily: fonts.serifBold, fontSize: 17, lineHeight: 22, color: colors.primary }}>
              {labelMes(mes.clave)}
            </Text>
            <Muted style={{ color: colors.onSurfaceVariant }}>{reunionesTexto(mes.filas.length)}</Muted>
          </View>
          <Text style={{ fontFamily: fonts.serifBold, fontSize: 17, lineHeight: 22, color: colors.primary }}>
            {formatMoneda(mes.total)}
          </Text>
          <Ionicons name={abierto ? "chevron-up" : "chevron-down"} size={18} color={colors.outline} />
        </View>
        {/* Peso del mes contra el mes más alto del período: comparar de un vistazo. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: 4, marginTop: 10, borderRadius: 2, backgroundColor: colors.surfaceContainerHigh }}
        >
          <View
            style={{
              width: `${Math.round(proporcion * 100)}%`,
              height: 4,
              borderRadius: 2,
              backgroundColor: colors.tertiary,
            }}
          />
        </View>
      </Pulsable>

      <SeccionDesplegable abierta={abierto}>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
          {mes.filas.map((f, i) => (
            <View
              key={f.id}
              className="flex-row items-center gap-3 px-4 py-3"
              style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
            >
              <View className="flex-1">
                <Body className="text-ink" numberOfLines={1}>
                  {f.nombre}
                </Body>
                <Muted style={{ color: colors.onSurfaceVariant }}>{formatFechaCorta(f.fecha)}</Muted>
              </View>
              <Body style={{ fontFamily: fonts.sansSemibold, color: colors.primary }}>
                {formatMoneda(f.monto)}
              </Body>
            </View>
          ))}
        </View>
      </SeccionDesplegable>
    </Card>
  );
}

export default function Ofrendas() {
  const { origen: origenParam } = useLocalSearchParams<{ origen?: string }>();
  const origen: Origen = origenParam === "ministerio" ? "ministerio" : "discipulado";
  const esMinisterio = origen === "ministerio";

  const { desde, hasta } = useMemo(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - (MESES_ATRAS - 1), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { desde: toISODate(first), hasta: toISODate(last) };
  }, []);

  const disc = useOfrendas(desde, hasta, !esMinisterio);
  const min = useOfrendasMinisterio(desde, hasta, esMinisterio);
  const consulta = esMinisterio ? min : disc;

  const filas = useMemo<FilaOfrenda[]>(() => {
    if (esMinisterio) {
      return (min.data ?? []).map((r) => ({
        id: r.id,
        fecha: r.fecha,
        nombre: r.ministerio?.nombre ?? "Ministerio",
        monto: Number(r.ofrenda_total ?? 0),
      }));
    }
    return (disc.data ?? []).map((r) => ({
      id: r.id,
      fecha: r.fecha,
      nombre: r.discipulado?.nombre ?? r.discipulado?.descripcion_etaria ?? "Discipulado",
      monto: Number(r.ofrenda_total ?? 0),
    }));
  }, [esMinisterio, min.data, disc.data]);

  const { meses, totalGeneral, maximo } = useMemo(() => {
    const mapa = new Map<string, GrupoMes>();
    let total = 0;
    for (const f of filas) {
      total += f.monto;
      const clave = f.fecha.slice(0, 7); // "YYYY-MM"
      const g = mapa.get(clave) ?? { clave, total: 0, filas: [] };
      g.total += f.monto;
      g.filas.push(f);
      mapa.set(clave, g);
    }
    const meses = [...mapa.values()].sort((a, b) => b.clave.localeCompare(a.clave));
    const maximo = meses.reduce((m, g) => Math.max(m, g.total), 0);
    return { meses, totalGeneral: total, maximo };
  }, [filas]);

  // Primer mes expandido por defecto.
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const estaAbierto = (clave: string, idx: number) => abiertos[clave] ?? idx === 0;
  const toggle = (clave: string, idx: number) =>
    setAbiertos((p) => ({ ...p, [clave]: !estaAbierto(clave, idx) }));

  const titulo = esMinisterio ? "Ofrendas de ministerios" : "Ofrendas de discipulados";
  const promedio = filas.length > 0 ? Math.round(totalGeneral / filas.length) : null;

  let contenido;
  if (consulta.isPending) {
    contenido = <Cargando />;
  } else if (consulta.isError) {
    contenido = (
      <View className="p-4 pt-6">
        <ErrorCarga reintentar={() => void consulta.refetch()} />
      </View>
    );
  } else {
    contenido = (
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row gap-2.5">
          <Dato valor={totalGeneral} formato="moneda" titulo="Total" detalle={`Últimos ${MESES_ATRAS} meses`} />
          <Dato valor={filas.length} titulo="Reuniones" detalle={`${meses.length} ${meses.length === 1 ? "mes" : "meses"}`} />
          <Dato valor={promedio} formato="moneda" titulo="Promedio" detalle="Por reunión" />
        </View>

        <Label className="mb-2 mt-6 px-1">Desglose por mes</Label>

        {meses.length === 0 ? (
          <EstadoVacio
            icono="wallet-outline"
            titulo="Sin ofrendas registradas"
            detalle={
              esMinisterio
                ? `Todavía no hay ofrendas de ministerios en los últimos ${MESES_ATRAS} meses.`
                : `Todavía no hay ofrendas de discipulados en los últimos ${MESES_ATRAS} meses.`
            }
          />
        ) : (
          <View className="gap-3">
            {meses.map((mes, idx) => (
              <MesOfrendas
                key={mes.clave}
                mes={mes}
                maximo={maximo}
                abierto={estaAbierto(mes.clave, idx)}
                onToggle={() => toggle(mes.clave, idx)}
              />
            ))}
          </View>
        )}
      </ScrollView>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: titulo }} />
      {contenido}
    </Screen>
  );
}
