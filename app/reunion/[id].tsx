import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Dato } from "../../components/Dato";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { Pulsable } from "../../components/Movimiento";
import { RichTextView } from "../../components/RichTextView";
import { Avatar, Body, Card, Chip, Label, Muted, Screen, Skeleton } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { formatMoneda } from "../../lib/date";
import {
  useIntegrantesMinisterio,
  useMinisterio,
  useReunionMinisterio,
  useSoyLiderDe,
} from "../../lib/queries/ministerios";
import { useReunion } from "../../lib/queries/reuniones";
import { cardShadow, colors, fonts } from "../../lib/theme";
import { Modalidad } from "../../lib/types";

// Detalle de una reunión, compartido por los dos orígenes (ver el comentario de
// reunion/nueva.tsx: dos libros en la base, una sola UI). El parámetro `origen`
// decide de qué tabla se lee y quién puede editarla.

type Origen = "discipulado" | "ministerio";

// Fila de asistencia ya normalizada entre los dos orígenes.
type FilaAsistencia = {
  id: string;
  nombre: string;
  presente: boolean;
  modalidad: Modalidad | null;
};

// "domingo, 14 de septiembre de 2026" con mayúscula solo al principio: la
// clase `capitalize` de RN la pone en cada palabra ("Domingo, 14 De…").
function fechaLarga(iso: string): string {
  // iso "YYYY-MM-DD": forzamos hora local para no correrse un día por UTC.
  const texto = new Date(iso + "T00:00:00").toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Silueta con la forma del contenido: encabezado, las tres cifras y unas filas.
function Cargando() {
  return (
    <View>
      <Skeleton width="35%" height={12} />
      <Skeleton width="80%" height={26} style={{ marginTop: 8 }} />
      <View className="mt-6 flex-row gap-2.5">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="flex-1 px-3 py-3.5" style={cardShadow}>
            <Skeleton width="70%" height={22} />
            <Skeleton width="55%" height={11} style={{ marginTop: 8 }} />
          </Card>
        ))}
      </View>
      <Skeleton width={90} height={11} style={{ marginTop: 28, marginBottom: 10, marginLeft: 4 }} />
      <Card className="px-4 py-1">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} className="flex-row items-center gap-3 py-3">
            <Skeleton width={36} height={36} radius={18} />
            <Skeleton width="50%" height={13} />
          </View>
        ))}
      </Card>
    </View>
  );
}

// Una sección de la lista de asistencia: un solo bloque blanco con filas
// separadas por una línea tenue, como el resto de los listados rediseñados.
function GrupoAsistencia({
  titulo,
  filas,
  mostrarModalidad,
}: {
  titulo: string;
  filas: FilaAsistencia[];
  mostrarModalidad: boolean;
}) {
  if (filas.length === 0) return null;
  return (
    <View className="mt-6">
      <View className="mb-2 px-1">
        <Label>
          {titulo} · {filas.length}
        </Label>
      </View>
      <Card className="px-4 py-0">
        {filas.map((a, i) => {
          const modalidad =
            mostrarModalidad && a.presente && a.modalidad && a.modalidad !== "ambos"
              ? a.modalidad
              : null;
          return (
            <View
              key={a.id}
              accessible
              accessibilityLabel={[a.nombre, a.presente ? "presente" : "ausente", modalidad]
                .filter(Boolean)
                .join(", ")}
              className="flex-row items-center gap-3 py-3"
              style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
            >
              <Avatar name={a.nombre} size={36} tone={a.presente ? "navy" : "gold"} />
              <Body
                className="flex-1"
                numberOfLines={1}
                style={{ color: a.presente ? colors.onSurface : colors.onSurfaceVariant }}
              >
                {a.nombre}
              </Body>
              {modalidad ? (
                <View className="flex-row items-center gap-1">
                  <Ionicons
                    name={modalidad === "virtual" ? "videocam-outline" : "business-outline"}
                    size={13}
                    color={colors.outline}
                  />
                  <Muted>{modalidad === "virtual" ? "Virtual" : "Presencial"}</Muted>
                </View>
              ) : null}
              <Ionicons
                name={a.presente ? "checkmark-circle" : "close-circle-outline"}
                size={20}
                color={a.presente ? colors.primary : colors.outlineVariant}
              />
            </View>
          );
        })}
      </Card>
    </View>
  );
}

export default function ReunionDetalle() {
  const { id, origen: origenParam } = useLocalSearchParams<{ id: string; origen?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAdmin, profile } = useAuth();
  const origen: Origen = origenParam === "ministerio" ? "ministerio" : "discipulado";
  const esMinisterio = origen === "ministerio";
  const reunionId = String(id);

  const disc = useReunion(!esMinisterio ? reunionId : "");
  const min = useReunionMinisterio(esMinisterio ? reunionId : "");
  const consulta = esMinisterio ? min : disc;

  const ministerioId = min.data?.ministerio_id ?? "";
  const { data: ministerio } = useMinisterio(esMinisterio ? ministerioId : "");
  const conZonas = esMinisterio && ministerio?.tiene_zonas === true;
  const { soyLider } = useSoyLiderDe(esMinisterio ? ministerioId : undefined);
  // Las asistencias de ministerio no traen el nombre embebido: la RLS de
  // `miembros` no deja al líder leer el padrón. Se resuelven contra el roster,
  // que el RPC devuelve completo (incluidos los dados de baja) justamente para
  // poder ponerle nombre a una reunión vieja.
  const { data: integrantes = [] } = useIntegrantesMinisterio(
    ministerioId,
    esMinisterio && (isAdmin || soyLider)
  );

  // Puede editarla el admin, el discipulador a cargo del grupo o CUALQUIER
  // líder del ministerio — el mismo corte que hacen las RPC. Acá es solo para
  // mostrar u ocultar el lápiz.
  const canManage = esMinisterio
    ? isAdmin || soyLider
    : isAdmin || (!!profile && profile.id === disc.data?.discipulado?.discipulador_id);

  const asistencias = useMemo<FilaAsistencia[]>(() => {
    const filas: FilaAsistencia[] = esMinisterio
      ? (min.data?.asistencias ?? []).map((a) => {
          const i = integrantes.find((x) => x.miembro_id === a.miembro_id);
          return {
            id: a.id,
            nombre: i ? `${i.nombre} ${i.apellido ?? ""}`.trim() : "Sin nombre",
            presente: a.presente,
            modalidad: a.modalidad,
          };
        })
      : (disc.data?.asistencias ?? []).map((a) => ({
          id: a.id,
          nombre: `${a.miembro?.nombre ?? ""} ${a.miembro?.apellido ?? ""}`.trim() || "Sin nombre",
          presente: a.presente,
          modalidad: a.modalidad,
        }));
    return filas.sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [esMinisterio, min.data, disc.data, integrantes]);

  const presentes = asistencias.filter((a) => a.presente);
  const ausentes = asistencias.filter((a) => !a.presente);
  const porcentaje = asistencias.length
    ? Math.round((presentes.length / asistencias.length) * 100)
    : null;

  const reunion = consulta.data;
  const editar = canManage && reunion
    ? () => router.push({ pathname: "/reunion/nueva", params: { reunionId, origen } })
    : null;

  const dueno = esMinisterio
    ? ministerio?.nombre ?? "Ministerio"
    : disc.data?.discipulado?.nombre ?? disc.data?.discipulado?.descripcion_etaria ?? "Discipulado";

  return (
    <Screen>
      {editar && (
        <Stack.Screen
          options={{
            headerRight: () => (
              <Pulsable
                tipo="boton"
                onPress={editar}
                accessibilityRole="button"
                accessibilityLabel="Editar reunión"
                hitSlop={12}
                className="h-9 w-9 items-center justify-center rounded-full"
              >
                <Ionicons name="create-outline" size={22} color={colors.primary} />
              </Pulsable>
            ),
          }}
        />
      )}
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
      >
        {consulta.isPending ? (
          <Cargando />
        ) : consulta.isError && !reunion ? (
          <ErrorCarga reintentar={() => void consulta.refetch()} />
        ) : !reunion ? (
          <EstadoVacio
            icono="calendar-clear-outline"
            titulo="No encontramos la reunión"
            detalle="Puede que la hayan borrado o que ya no tengas acceso a este grupo."
            accion={{ texto: "Volver", ejecutar: () => router.back() }}
          />
        ) : (
          <View>
            {/* Encabezado: de quién es y cuándo fue */}
            <View className="px-1">
              <View className="flex-row items-center gap-1.5">
                <Ionicons
                  name={esMinisterio ? "sparkles-outline" : "people-outline"}
                  size={14}
                  color={colors.tertiary}
                />
                <Muted numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>
                  {dueno}
                </Muted>
              </View>
              <Text
                accessibilityRole="header"
                style={{ fontFamily: fonts.serifBold, fontSize: 24, lineHeight: 30, color: colors.primary }}
                className="mt-1"
              >
                {fechaLarga(reunion.fecha)}
              </Text>
              {/* Las de ministerio son siempre presenciales: no hay nada que mostrar */}
              {!esMinisterio && reunion.modalidad_usada ? (
                <View className="mt-2.5 flex-row">
                  <Chip tone="gold">
                    {reunion.modalidad_usada === "ambos"
                      ? "Presencial y virtual"
                      : reunion.modalidad_usada === "virtual"
                        ? "Virtual"
                        : "Presencial"}
                  </Chip>
                </View>
              ) : null}
            </View>

            {/* Cifras de la reunión */}
            <View className="mt-5 flex-row gap-2.5">
              <Dato
                valor={asistencias.length ? presentes.length : null}
                titulo={presentes.length === 1 ? "Presente" : "Presentes"}
                detalle={asistencias.length ? `de ${asistencias.length}` : "sin datos"}
              />
              <Dato
                valor={porcentaje}
                formato="porcentaje"
                titulo="Asistencia"
                detalle={porcentaje == null ? "sin datos" : "de la lista"}
              />
              <Dato
                valor={Number(reunion.ofrenda_total ?? 0)}
                formato="moneda"
                titulo="Ofrenda"
                detalle="total"
              />
            </View>

            {/* Desglose (0036); las reuniones cargadas antes solo tienen total. */}
            {reunion.ofrenda_presencial != null || reunion.ofrenda_virtual != null ? (
              <View className="mt-3 flex-row flex-wrap gap-x-5 gap-y-1 px-1">
                <View className="flex-row items-center gap-1.5">
                  <Ionicons name="business-outline" size={14} color={colors.outline} />
                  <Muted>Presencial {formatMoneda(Number(reunion.ofrenda_presencial ?? 0))}</Muted>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <Ionicons name="videocam-outline" size={14} color={colors.outline} />
                  <Muted>Virtual {formatMoneda(Number(reunion.ofrenda_virtual ?? 0))}</Muted>
                </View>
                {/* Junior (0055): la ofrenda de cada zona se suma a la reunión. */}
                {"ofrenda_zonas" in reunion && Number(reunion.ofrenda_zonas ?? 0) > 0 ? (
                  <View className="flex-row items-center gap-1.5">
                    <Ionicons name="school-outline" size={14} color={colors.outline} />
                    <Muted>Zonas {formatMoneda(Number(reunion.ofrenda_zonas))}</Muted>
                  </View>
                ) : null}
              </View>
            ) : null}

            {reunion.tema ? (
              <View className="mt-6">
                <View className="mb-2 px-1">
                  <Label>Tema o lección</Label>
                </View>
                <Card>
                  <Body className="text-ink">{reunion.tema}</Body>
                </Card>
              </View>
            ) : null}

            {/* Junior (0063): lo que ven los maestros, aparte de las notas internas. */}
            {"contenido" in reunion && reunion.contenido ? (
              <View className="mt-6">
                <View className="mb-2 px-1">
                  <Label>Contenido de la clase</Label>
                </View>
                <Card>
                  <RichTextView descripcion={reunion.contenido} />
                </Card>
              </View>
            ) : null}

            {reunion.notas ? (
              <View className="mt-6">
                <View className="mb-2 px-1">
                  <Label>{conZonas ? "Notas internas" : "Notas"}</Label>
                </View>
                <Card>
                  <RichTextView descripcion={reunion.notas} />
                </Card>
              </View>
            ) : null}

            {asistencias.length === 0 ? (
              <View className="mt-6">
                <EstadoVacio
                  icono="people-outline"
                  titulo="Sin asistencia registrada"
                  detalle={
                    editar
                      ? "Podés cargar quiénes vinieron editando la reunión."
                      : "En esta reunión no se cargó quiénes vinieron."
                  }
                  accion={editar ? { texto: "Editar reunión", ejecutar: editar } : undefined}
                />
              </View>
            ) : (
              <>
                <GrupoAsistencia titulo="Presentes" filas={presentes} mostrarModalidad={!esMinisterio} />
                <GrupoAsistencia titulo="Ausentes" filas={ausentes} mostrarModalidad={false} />
              </>
            )}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
